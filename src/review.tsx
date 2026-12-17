import { useState } from "react";
import {
  Check,
  Trash2,
  Pencil,
  ArrowUpRight,
  Undo2,
  Sparkles,
} from "lucide-react";
import { analysis, frequency, flags, uid, type Mark } from "./model";
import { useStudy, RefLink, Modal } from "./app";
import { ai, imageURL } from "./io";
import { directory } from "./indexer";
export function MarkCard({ m, local = false }: { m: Mark; local?: boolean }) {
  const { edit, focus } = useStudy(),
    [editing, set] = useState(false);
  const change = (fn: (a: Mark) => void) =>
    edit((t) => {
      const v = t.marks.find((a) => a.id === m.id);
      if (v) fn(v);
    });
  return (
    <article className={focus === m.id ? "lit" : ""}>
      <div className="row spread">
        <span className={"tag " + (m.done ? "good" : "")}>
          {m.flag} · {m.done ? "已回顾" : "未回顾"}
        </span>
        <small>{new Date(m.time).toLocaleDateString()}</small>
      </div>
      {local && <strong>{m.topic}</strong>}
      {m.quote && <div className="quote">{m.quote}</div>}
      {m.note && <div className="prose">{m.note}</div>}
      {m.image && (
        <img className="attachment" src={imageURL(m.image)} alt="笔记贴图" />
      )}
      {!local && <RefLink doc={m.doc} p={m.p} mark={m.id} />}
      <div className="row">
        <button
          onClick={() => change((a) => (a.done = a.done ? 0 : Date.now()))}
        >
          {m.done ? <Undo2 /> : <Check />}
          {m.done ? "撤销回顾" : "已回顾"}
        </button>
        <button onClick={() => set(true)}>
          <Pencil />
          编辑
        </button>
        {m.flag === "待确认" && (
          <button
            className="orange"
            onClick={() => change((a) => (a.flag = "不会"))}
          >
            确认不会
          </button>
        )}
        <button
          aria-label="删除记录"
          onClick={() => {
            if (confirm("删除此记录和对应标注？"))
              edit((t) => (t.marks = t.marks.filter((x) => x.id !== m.id)));
          }}
        >
          <Trash2 />
        </button>
      </div>
      {editing && (
        <Modal title="编辑记录" close={() => set(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              change((a) => Object.assign(a, Object.fromEntries(f)));
              set(false);
            }}
          >
            <label>
              分类
              <select name="flag" defaultValue={m.flag}>
                {flags.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              章节
              <input required name="chapter" defaultValue={m.chapter} />
            </label>
            <label>
              知识点 · 同章同名自动合并
              <input required name="topic" defaultValue={m.topic} />
            </label>
            <label>
              原文
              <textarea name="quote" rows={3} defaultValue={m.quote} />
            </label>
            <label>
              笔记与错因
              <textarea name="note" rows={5} defaultValue={m.note} />
            </label>
            <button className="green">保存</button>
          </form>
        </Modal>
      )}
    </article>
  );
}
export function Review() {
  const { c, edit, run, notify, screen } = useStudy();
  const [chapter, setCh] = useState(""),
    [source, setSource] = useState(""),
    [state, setState] = useState(""),
    [flag, setFlag] = useState(""),
    [min, setMin] = useState(0),
    [query, set] = useState(""),
    [undo, setUndo] = useState<string[]>([]);
  const groups = new Map<string, Mark[]>();
  for (const m of [...c.marks].reverse()) {
    if ((chapter && chapter !== m.chapter) || (source && source !== m.doc))
      continue;
    const k = JSON.stringify([m.chapter, m.topic.trim()]);
    groups.set(k, [...(groups.get(k) || []), m]);
  }
  const data = [...groups.entries()]
    .map(([key, items]) => ({
      key,
      n: frequency(items),
      items: items.filter(
        (m) =>
          (!flag || m.flag === flag) &&
          (!state || !!m.done === (state === "已回顾")) &&
          [m.topic, m.quote, m.note].join("").includes(query),
      ),
    }))
    .filter((d) => d.n >= min && d.items.length)
    .sort((a, b) => b.n - a.n);
  const visible = data.flatMap((a) => a.items),
    pending = visible.filter((m) => !m.done),
    candidates = visible.filter((a) => a.flag === "待确认");
  function review(ms: Mark[]) {
    const ids = ms.filter((m) => !m.done).map((m) => m.id);
    setUndo(ids);
    edit((t) =>
      t.marks.forEach((m) => {
        if (ids.includes(m.id)) m.done = Date.now();
      }),
    );
  }
  function analyze() {
    const unseen = c.chats.filter((x) => !c.marks.some((m) => m.id === x.id));
    if (!unseen.length) {
      notify("没有新的问答可整理");
      return;
    }
    run("分析问答", async (signal, report) => {
      let count = 0;
      for (let i = 0; i < unseen.length; i += 10) {
        report("整理问答 " + (i + 1) + " / " + unseen.length);
        const list = unseen.slice(i, i + 10);
        const out = analysis.parse(
          await ai(
            "analyze",
            {
              directory: directory(c.docs),
              chats: list.map((a, index) => ({
                index,
                ask: a.ask.slice(0, 800),
                answer: a.answer.slice(0, 1200),
                quote: a.quote.slice(0, 500),
              })),
            },
            signal,
          ),
        );
        edit((t) => {
          for (const x of out.suggestions) {
            const m = list[x.index];
            if (!m || t.marks.some((a) => a.id === m.id)) continue;
            t.marks.push({
              id: m.id,
              doc: m.doc,
              p: m.p,
              time: m.time,
              quote: m.ask,
              topic: x.topic,
              chapter: x.chapter,
              note: x.note,
              round: "0-0",
              done: 0,
              flag: "待确认",
            });
            count++;
          }
        });
      }
      notify("提取 " + count + " 条待确认记录");
    });
  }
  return (
    <div className="content">
      <div className="row spread">
        <div>
          <small>复习清单　/　{c.name}</small>
          <h1>薄弱点回顾</h1>
        </div>
        <button className="green" onClick={analyze}>
          <Sparkles />
          整理问答 · {c.chats.length}
        </button>
      </div>
      <div className="filters">
        <input
          value={query}
          onChange={(e) => set(e.target.value)}
          placeholder="搜索疑问或笔记"
        />
        <select
          aria-label="章节"
          value={chapter}
          onChange={(e) => setCh(e.target.value)}
        >
          <option value="">全部章节</option>
          {[...new Set(c.marks.map((m) => m.chapter))].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select
          aria-label="资料"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        >
          <option value="">全部资料</option>
          {c.docs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          aria-label="回顾状态"
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="">全部状态</option>
          <option>已回顾</option>
          <option>未回顾</option>
        </select>
        <select
          aria-label="记录类型"
          value={flag}
          onChange={(e) => setFlag(e.target.value)}
        >
          <option value="">全部类型</option>
          {flags.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label="频次"
          value={min}
          onChange={(e) => setMin(+e.target.value)}
        >
          {[0, 1, 2, 3, 5, 10].map((n) => (
            <option value={n} key={n}>
              {n ? "不会 ≥ " + n + " 次" : "全部频次"}
            </option>
          ))}
        </select>
      </div>
      <div className="row spread summary">
        <strong>
          {data.length} 个知识点 · {pending.length} 条待回顾
        </strong>
        <div className="row">
          {!!candidates.length && (
            <button
              onClick={() => {
                if (confirm("将筛选到的全部待确认项记为不会？"))
                  edit((t) =>
                    t.marks.forEach((m) => {
                      if (candidates.some((a) => a.id === m.id))
                        m.flag = "不会";
                    }),
                  );
              }}
            >
              确认 {candidates.length} 条不会
            </button>
          )}
          {!!undo.length && (
            <button
              onClick={() => {
                edit((t) =>
                  t.marks.forEach((m) => {
                    if (undo.includes(m.id)) m.done = 0;
                  }),
                );
                setUndo([]);
              }}
            >
              撤销批量回顾
            </button>
          )}
          <button disabled={!pending.length} onClick={() => review(pending)}>
            全部标为已回顾
          </button>
        </div>
      </div>
      {data.map(({ key, items, n }) => (
        <section className="blockCard" key={key}>
          <div className="row spread">
            <div>
              <small>{items[0].chapter}</small>
              <h2>{items[0].topic}</h2>
            </div>
            <span className="tag emph">不会 {n} 次</span>
          </div>
          <details open={data.length < 5}>
            <summary>
              {items.length} 条记录 · {items.filter((m) => !m.done).length}{" "}
              条未回顾
            </summary>
            {items.map((m) => (
              <MarkCard m={m} key={m.id} />
            ))}
          </details>
          {items.some((m) => !m.done) && (
            <button className="soft" onClick={() => review(items)}>
              回顾本组 {items.filter((m) => !m.done).length} 条
            </button>
          )}
        </section>
      ))}
      {!data.length && (
        <div className="empty">
          没有符合条件的记录
          <button onClick={() => screen("阅读刷题")}>
            去阅读 <ArrowUpRight />
          </button>
        </div>
      )}
    </div>
  );
}
