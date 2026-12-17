import { ScanLine } from "lucide-react";
import { useStudy } from "./app";
import type { Doc } from "./model";
import { uid } from "./model";
import { pageCanvas, ocr } from "./documents";
import { detectRed } from "./red";
export function Scan({ doc }: { doc: Doc }) {
  const { run, edit, notify } = useStudy();
  if (
    doc.format !== "pdf" &&
    !["png", "jpg", "jpeg", "webp"].includes(doc.format)
  )
    return null;
  function scan(red: boolean) {
    run("准备本地识别", async (signal, report) => {
      let added = 0;
      for (const [p, page] of doc.pages.entries()) {
        if (signal.aborted) return;
        if (!red && page.text.trim()) continue;
        report(
          (red ? "检测红色标记" : "本地文字识别") +
            " · " +
            (p + 1) +
            " / " +
            doc.pages.length,
        );
        const can = await pageCanvas(doc, p);
        if (red) {
          const marks = detectRed(
            can.getContext("2d")!.getImageData(0, 0, can.width, can.height)
              .data,
            can.width,
            can.height,
          );
          if (!marks.length) continue;
          edit((c) => {
            for (const area of marks) {
              if (
                c.marks.some(
                  (m) =>
                    m.doc === doc.id &&
                    m.p === p &&
                    m.area &&
                    Math.abs(m.area.x - area.x) < 0.015 &&
                    Math.abs(m.area.y - area.y) < 0.015,
                )
              )
                continue;
              c.marks.push({
                doc: doc.id,
                p,
                id: uid(),
                area,
                flag: "待确认",
                quote: page.text.slice(0, 90),
                note: "检测到红色笔迹，可能包含印刷内容。请返回原处核实。",
                topic:
                  page.facts[0]?.topic || "红色标记 · 第 " + (p + 1) + " 页",
                chapter: page.facts[0]?.chapter || "未分章",
                time: Date.now(),
                done: 0,
                round: "history",
              });
              added++;
            }
          });
        } else {
          const text = await ocr(can);
          if (signal.aborted) return;
          if (text)
            edit((c) => {
              const a = c.docs.find((d) => d.id === doc.id)?.pages[p];
              if (a && !a.text.trim()) {
                a.text = text;
                a.hint = undefined;
                a.indexed = false;
                added++;
              }
            });
        }
      }
      notify(
        red
          ? "已添加 " + added + " 条待确认标记"
          : "已补录 " + added + " 页文字",
      );
    });
  }
  return (
    <div className="box stack">
      <h3>整份资料 · 本机识别</h3>
      <button onClick={() => scan(true)}>
        <ScanLine />
        查找红叉与红框
      </button>
      <button onClick={() => scan(false)}>OCR 补录无文字页</button>
      <small>
        红色笔迹按颜色检测，结果在回顾页待确认。文字识别后请核对公式、数字和图表。
      </small>
    </div>
  );
}
