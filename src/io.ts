import { library, type Library, type Mode } from "./model";
import JSZip from "jszip";
export async function request(
  url: string,
  method = "GET",
  data?: unknown,
  signal?: AbortSignal,
) {
  const raw = data instanceof Blob;
  const res = await fetch("/api/" + url, {
    method,
    signal,
    headers: {
      "X-Study": "1",
      ...(data
        ? {
            "Content-Type": raw
              ? "application/octet-stream"
              : "application/json",
          }
        : {}),
    },
    body: raw ? data : data ? JSON.stringify(data) : undefined,
  });
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.error || "请求失败 " + res.status,
    );
  return res;
}
export async function upload(file: Blob): Promise<string> {
  return (await (await request("file", "POST", file)).json()).id;
}
export function imageURL(id: string) {
  return "/api/file/" + id;
}
export function consent() {
  if (!sessionStorage.aiConsent) {
    if (
      !confirm(
        "本次会话允许向 " +
          sessionStorage.endpoint +
          " 发送所选资料的相关文字和对话吗？批量整理会发送对应页全文并可能产生费用。不会发送原文件或密钥给其他站点。",
      )
    )
      throw Error("已取消");
    sessionStorage.aiConsent = "yes";
  }
}
export async function ai(mode: Mode, data: unknown, signal?: AbortSignal) {
  if (sessionStorage.ready !== "yes")
    throw Error("请先在 .env 设置 DEEPSEEK_API_KEY，然后重启并刷新。");
  consent();
  return (
    await request("ai", "POST", { mode, input: JSON.stringify(data) }, signal)
  ).json();
}
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export async function backup(lib: Library) {
  const z = new JSZip();
  z.file("library.json", JSON.stringify(lib));
  const ids = new Set<string>();
  for (const c of lib.courses) {
    for (const d of c.docs) {
      if (d.file) {
        ids.add(d.file);
        ids.add(d.hash);
      }
      for (const p of d.pages) for (const i of p.images || []) ids.add(i);
    }
    for (const m of c.marks) if (m.image) ids.add(m.image);
  }
  for (const id of ids) z.file(id, await (await request("file/" + id)).blob());
  download(await z.generateAsync({ type: "blob" }), "拾疑备份.zip");
}
export async function restore(file: File) {
  const z = await JSZip.loadAsync(file);
  const lib = library.parse(
    JSON.parse(await z.file("library.json")!.async("string")),
  );
  for (const c of lib.courses) {
    const required = c.docs
      .flatMap((d) => [
        ...(d.file ? [d.file, d.hash] : []),
        ...d.pages.flatMap((p) => p.images || []),
      ])
      .concat(c.marks.map((m) => m.image || "").filter(Boolean));
    if (
      required.some((id) => !z.file(id)) ||
      c.docs.some((d) => !d.pages.length)
    )
      throw Error("备份不完整，已取消恢复");
  }
  for (const k of Object.keys(z.files))
    if (/^[a-f0-9]{64}$/.test(k)) {
      if ((await upload(await z.file(k)!.async("blob"))) !== k)
        throw Error("备份校验失败");
    }
  return lib;
}
