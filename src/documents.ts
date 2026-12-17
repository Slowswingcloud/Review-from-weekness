import JSZip from "jszip";
import {
  uid,
  blank,
  type Page,
  type Doc,
  type Kind,
  type Mark,
  type Area,
} from "./model";
import { request, upload } from "./io";
import type { PDFDocumentProxy } from "pdfjs-dist";
const newPage = (text: string, images?: string[]): Page => ({
  text,
  images,
  indexed: false,
  facts: [],
});
let cached: Promise<PDFDocumentProxy> | undefined,
  cacheId = "";
export function pdf(id: string) {
  if (id === cacheId && cached) return cached;
  cacheId = id;
  return (cached = (async () => {
    const lib = await import("pdfjs-dist");
    lib.GlobalWorkerOptions.workerSrc = (
      await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
    ).default;
    return await lib.getDocument({
      url: "/api/file/" + id,
      cMapUrl: "/ocr/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/ocr/fonts/",
      wasmUrl: "/ocr/wasm/",
    }).promise;
  })());
}
export async function drawPdf(
  file: string,
  p: number,
  canvas: HTMLCanvasElement,
) {
  const pg = await (await pdf(file)).getPage(p + 1);
  const raw = pg.getViewport({ scale: 1 }),
    viewport = pg.getViewport({
      scale: Math.min(2.5, 1950 / Math.max(raw.width, raw.height)),
    });
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await pg.render({ canvas, viewport }).promise;
}
export async function ocr(canvas: HTMLCanvasElement) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["chi_sim", "eng"], 1, {
    workerPath: location.origin + "/ocr/worker/worker.min.js",
    langPath: location.origin + "/ocr/data",
    corePath: location.origin + "/ocr/core",
  });
  try {
    return (await worker.recognize(canvas)).data.text.trim();
  } finally {
    await worker.terminate();
  }
}
export const formats =
  ".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.md";
const xml = async (z: JSZip, k: string) =>
  new DOMParser().parseFromString(
    await z.file(k)!.async("string"),
    "application/xml",
  );
function all(e: Document | Element, tag: string) {
  return Array.from(e.getElementsByTagNameNS("*", tag));
}
async function office(z: JSZip, ppt: boolean) {
  const pages: Page[] = [];
  const keys = ppt
    ? Object.keys(z.files)
        .filter((k) => /^ppt\/slides\/slide\d+.xml$/.test(k))
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    : ["word/document.xml"];
  for (const k of keys) {
    const doc = await xml(z, k);
    const path = k.replace(/([^/]+)$/, "_rels/$1.rels");
    const rel = z.file(path) ? all(await xml(z, path), "Relationship") : [];
    let page = newPage("", []);
    const end = () => {
      if (page.text.trim() || page.images?.length || ppt) pages.push(page);
      page = newPage("", []);
    };
    for (const p of all(doc, "p")) {
      const txt = all(p, "t")
        .map((t) => t.textContent)
        .join("");
      if (!ppt && page.text.length > 1500) end();
      if (txt) page.text += txt + "\n";
      for (const b of all(p, "blip")) {
        const target = rel
          .find((r) => r.getAttribute("Id") === b.getAttribute("r:embed"))
          ?.getAttribute("Target");
        if (target && /\.(jpe?g|png|gif|webp)$/i.test(target)) {
          const item = z.file(
            new URL(target, "https://local/" + k).pathname.slice(1),
          );
          if (item) page.images!.push(await upload(await item.async("blob")));
        }
      }
      if (!ppt && all(p, "br").some((t) => t.getAttribute("w:type") === "page"))
        end();
    }
    if (ppt) {
      for (const b of all(doc, "blip")) {
        const target = rel
          .find((r) => r.getAttribute("Id") === b.getAttribute("r:embed"))
          ?.getAttribute("Target");
        if (target && /\.(jpe?g|png|gif|webp)$/i.test(target)) {
          const item = z.file(
            new URL(target, "https://local/" + k).pathname.slice(1),
          );
          if (item) {
            const id = await upload(await item.async("blob"));
            if (!page.images!.includes(id)) page.images!.push(id);
          }
        }
      }
    }
    end();
  }
  return pages;
}
export async function parseFile(
  file: File,
  kind: Kind,
  layout: boolean,
  known: string[],
  report: (s: string) => void,
) {
  if (file.size > 100 * 1024 * 1024) throw Error("单文件限制 100 MB");
  const ext = file.name.split(".").pop()!.toLowerCase();
  if (!formats.split(",").includes("." + ext)) throw Error("格式不支持");
  const hash = await upload(file);
  if (known.includes(hash)) throw Error("文件已存在");
  const d: Doc = {
    name: file.name,
    format: ext,
    file: hash,
    kind,
    id: uid(),
    hash,
    pages: [],
  };
  const marks: Mark[] = [];
  if (
    ["doc", "ppt"].includes(ext) ||
    (layout && ["docx", "pptx"].includes(ext))
  ) {
    d.file = await upload(
      await (await request("office/" + ext, "POST", file)).blob(),
    );
    d.format = "pdf";
  }
  if (d.format === "pdf") {
    const pdfDoc = await pdf(d.file);
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      report("提取第 " + i + " / " + pdfDoc.numPages + " 页");
      const pg = await pdfDoc.getPage(i);
      const txt = (await pg.getTextContent()).items
        .map((t) => ("str" in t ? t.str + (t.hasEOL ? "\n" : " ") : ""))
        .join("");
      const page = newPage(txt);
      d.pages.push(page);
      for (const a of await pg.getAnnotations()) {
        if (
          ![
            "Text",
            "FreeText",
            "Ink",
            "Square",
            "Circle",
            "Highlight",
            "Underline",
            "StrikeOut",
            "Stamp",
          ].includes(a.subtype)
        )
          continue;
        const v = pg.getViewport({ scale: 1 });
        const [x, y, r, b] = v.convertToViewportRectangle(a.rect);
        const area: Area = {
          x: Math.min(x, r) / v.width,
          y: Math.min(y, b) / v.height,
          w: Math.abs(x - r) / v.width,
          h: Math.abs(y - b) / v.height,
          style: "框选",
        };
        marks.push({
          id: uid(),
          doc: d.id,
          p: i - 1,
          chapter: blank.chapter,
          topic: "旧批注 · 第 " + i + " 页",
          flag: "待确认",
          time: Date.now(),
          done: 0,
          note: a.contentsObj?.str || "PDF 批注 " + a.subtype,
          round: "history",
          area,
          quote: txt.slice(0, 100),
        });
      }
    }
  } else if (["docx", "pptx"].includes(ext))
    d.pages = await office(await JSZip.loadAsync(file), ext === "pptx");
  else if (["txt", "md"].includes(ext))
    d.pages = (await file.text()).split(/\f|\n---\n/).map((t) => newPage(t));
  else d.pages = [newPage("", [hash])];
  if (!d.pages.length) throw Error("未能读取内容，请转成 PDF 后导入");
  for (const page of d.pages)
    if (!page.text.trim()) page.hint = "本页缺少文字，请先 OCR 或手动补录";
  return { d, marks };
}
export async function pageCanvas(d: Doc, p: number, area?: Area) {
  const can = document.createElement("canvas");
  if (d.format === "pdf") await drawPdf(d.file, p, can);
  else {
    const images = d.pages[p].images || [];
    if (!images.length) throw Error("本页没有可识别的图片");
    const bits = await Promise.all(
      images.map(async (id) =>
        createImageBitmap(await (await request("file/" + id)).blob()),
      ),
    );
    can.width = Math.max(...bits.map((b) => b.width));
    can.height = bits.reduce((h, b) => h + b.height, 0);
    let top = 0;
    for (const b of bits) {
      can.getContext("2d")!.drawImage(b, 0, top);
      top += b.height;
      b.close();
    }
  }
  if (!area) return can;
  const out = document.createElement("canvas");
  out.width = Math.max(1, can.width * area.w);
  out.height = Math.max(1, can.height * area.h);
  out
    .getContext("2d")!
    .drawImage(can, -area.x * can.width, -area.y * can.height);
  return out;
}
