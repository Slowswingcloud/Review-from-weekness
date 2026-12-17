import { Scan } from "./scan";
import { useState } from "react";
import { Plus, Trash2, Sparkles } from "lucide-react";
import { useStudy } from "./app";
import { ai } from "./io";
import {
  blank,
  indexed,
  isExam,
  kinds,
  type Doc,
  type Kind,
  type Fact,
} from "./model";
export function directory(docs: Doc[]) {
  return [
    ...new Set(
      docs.flatMap((d) =>
        d.pages.flatMap((p) =>
          p.facts.map((f) => [f.chapter, f.topic, f.method].join(" / ")),
        ),
      ),
    ),
  ].slice(0, 120);
}
export function Indexer({ d, p }: { d: Doc; p: number }) {
  const { c, edit, run, notify } = useStudy(),
    page = d.pages[p];
  const [range, set] = useState("本页");
  const change = (fn: (v: Doc) => void) =>
    edit((t) => {
      const doc = t.docs.find((x) => x.id === d.id);
      if (doc) fn(doc);
    });
  function index() {
    const docs =
      range === "整门课"
        ? [...c.docs].sort(
            (x, y) => Number(isExam(x.kind)) - Number(isExam(y.kind)),
          )
        : [d];
    const count = docs.reduce((n, x) => n + x.pages.length, 0);
    if (
      range !== "本页" &&
      !confirm(
        "将按批发送尚未整理的页面文字，范围共 " +
          count +
          " 页。已整理页将跳过，可能产生费用。",
      )
    )
      return;
    run("整理考点", async (signal, report) => {
      const refs = directory(c.docs);
      let n = 0;
      for (const doc of docs) {
        const items = doc.pages
          .map((a, i) => ({
            index: i,
            text: a.text.slice(0, 5500),
            skip: a.indexed,
          }))
          .filter(
            (a) =>
              a.text.trim() && (range === "本页" ? a.index === p : !a.skip),
          );
        for (let i = 0; i < items.length; i += 4) {
          if (signal.aborted) return;
          const batch = items.slice(i, i + 4);
          report(doc.name + " · " + (i + 1) + " / " + items.length);
          const out = indexed.parse(
            await ai(
              "index",
              {
                name: doc.name,
                kind: doc.kind,
                directory: refs.slice(-120),
                pages: batch,
              },
              signal,
            ),
          );
          if (!batch.every((b) => out.pages.some((y) => y.index === b.index)))
            throw Error("有页未获得结果，当前批次未保存，请重试");
          edit((t) => {
            const target = t.docs.find((x) => x.id === doc.id);
            if (!target) return;
            for (const b of batch) {
              const s = target.pages[b.index],
                newFacts = out.pages.find((y) => y.index === b.index)!.facts;
              if (s.text.slice(0, 5500) !== b.text) continue;
              if (newFacts.length === 1)
                for (const m of t.marks)
                  if (
                    m.doc === doc.id &&
                    m.p === b.index &&
                    m.chapter === "未分章"
                  ) {
                    m.topic = newFacts[0].topic || m.topic;
                    m.chapter = newFacts[0].chapter || m.chapter;
                  }
              for (const f of newFacts) {
                if (
                  f.topic &&
                  !s.facts.some((a) => JSON.stringify(a) === JSON.stringify(f))
                )
                  s.facts.push(f);
                refs.push(f.chapter + " / " + f.topic + " / " + f.method);
              }
              s.indexed = true;
              n++;
              if (s.text.length > 5500 || !newFacts.length)
                s.hint = "可能有遗漏，请手动核对";
            }
          });
        }
      }
      notify("已处理 " + n + " 页，建议核对考点与小问");
    });
  }
  function update(i: number, k: keyof Fact, v: string) {
    change((a) => {
      a.pages[p].facts[i][k] = v;
    });
  }
  return (
    <div className="stack">
      <label>
        资料名称
        <input
          value={d.name}
          onChange={(e) => change((a) => (a.name = e.target.value))}
        />
      </label>
      <label>
        资料类型
        <select
          value={d.kind}
          onChange={(e) => change((a) => (a.kind = e.target.value as Kind))}
        >
          {kinds.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <h3>知识点与考法</h3>
      <div className="row">
        <select value={range} onChange={(e) => set(e.target.value)}>
          <option>本页</option>
          <option>整份资料</option>
          <option>整门课</option>
        </select>
        <button className="green" onClick={index}>
          <Sparkles />
          AI 整理
        </button>
      </div>
      <small>
        同名章节、知识点与考法会自动合并。课件只需前两项，试卷每个考法单独一项。
      </small>
      {page.facts.map((f, i) => (
        <div className="box stack" key={i}>
          {(["chapter", "topic", "method", "question"] as const)
            .slice(0, isExam(d.kind) ? 4 : 2)
            .map((k) => (
              <input
                key={k}
                placeholder={
                  {
                    chapter: "章节",
                    topic: "知识点",
                    method: "考法（必填）",
                    question: "题号 / 小问",
                  }[k]
                }
                value={f[k]}
                onChange={(e) => update(i, k, e.target.value)}
              />
            ))}
          <button onClick={() => change((a) => a.pages[p].facts.splice(i, 1))}>
            <Trash2 />
            移除本条
          </button>
        </div>
      ))}
      <button
        onClick={() => change((a) => a.pages[p].facts.push({ ...blank }))}
      >
        <Plus />
        新增考点
      </button>
      <label>
        页面文字
        <textarea
          rows={6}
          value={page.text}
          onChange={(e) =>
            change((a) => {
              a.pages[p].text = e.target.value;
              a.pages[p].indexed = false;
            })
          }
        />
      </label>
      <button
        onClick={() =>
          change((a) => {
            a.pages[p].indexed = !page.indexed || !!page.hint;
            a.pages[p].hint = undefined;
          })
        }
      >
        {page.indexed && !page.hint ? "已核对 · 重新开放" : "确认本页已整理"}
      </button>
      <Scan doc={d} />
      <button
        className="danger"
        onClick={() => {
          if (confirm("删除资料及其关联标注和对话？练习记录会保留。"))
            edit((t) => {
              t.docs = t.docs.filter((a) => a.id !== d.id);
              t.chats = t.chats.filter((a) => a.doc !== d.id);
              t.marks = t.marks.filter((a) => a.doc !== d.id);
              t.place = { doc: t.docs[0]?.id || "", p: 0 };
            });
        }}
      >
        删除这份资料
      </button>
    </div>
  );
}
