import { useState } from "react";
import { Download, Sparkles, ArrowLeft, Check } from "lucide-react";
import {
  catalog,
  generated,
  isExam,
  uid,
  verifyTasks,
  type Practice as Item,
  type Source,
} from "./model";
import { useStudy, RefLink } from "./app";
import { ai, download } from "./io";
const grades = ["未尝试", "已尝试", "做错", "提示后做对", "独立做对"];
function Sheet({ items, back }: { items: Item[]; back: () => void }) {
  const { edit, c } = useStudy();
  function update(id: string, fn: (a: Item) => void) {
    edit((t) => fn(t.drills.find((x) => x.id === id)!));
  }
  function grade(a: Item, v: string) {
    edit((t) => {
      const b = t.drills.find((x) => x.id === a.id)!;
      b.result = v;
      for (const [i, k] of b.targets.entries()) {
        const source = b.refs[i];
        t.progress[k] = v;
        if (
          v === "做错" &&
          source &&
          !t.marks.some((m) => m.round === b.id && m.note.startsWith(k))
        ) {
          const [chapter, topic] = k.split(" / ");
          t.marks.push({
            ...source,
            id: uid(),
            chapter,
            topic,
            round: b.id,
            time: Date.now(),
            done: 0,
            flag: "做错",
            note: k + "\n" + b.draft,
            quote: b.prompt,
          });
        }
      }
    });
  }
  function save(answer: boolean) {
    const out = items
      .map(
        (a, i) =>
          "## 第 " +
          (i + 1) +
          " 题\n\n" +
          a.prompt +
          "\n\n" +
          (answer
            ? "**参考解析**\n\n" + a.answer + "\n\n覆盖 " + a.targets.join("、")
            : "答：\n\n\n\n"),
      )
      .join("\n---\n");
    download(
      new Blob(["# " + c.name + "\n\n" + out], {
        type: "text/markdown;charset=utf-8",
      }),
      c.name + (answer ? "答案卷" : "空白卷") + ".md",
    );
  }
  return (
    <div className="content">
      <div className="row spread">
        <button onClick={back}>
          <ArrowLeft />
          返回考法清单
        </button>
        <div className="row">
          <button onClick={() => save(false)}>
            <Download />
            空白卷
          </button>
          <button onClick={() => save(true)}>
            <Download />
            答案卷
          </button>
        </div>
      </div>
      <h1>专项练习 · {items.length} 题</h1>
      <p>AI 生成的答案请对照来源核实。每题自评将更新这道题包含的考法。</p>
      {items.map((a, i) => (
        <section className="blockCard stack" key={a.id}>
          <h3>
            第 {i + 1} 题　{a.result}
          </h3>
          <div className="prose">{a.prompt}</div>
          <textarea
            rows={5}
            placeholder="写下你的解题过程，或在纸上完成后自评"
            value={a.draft}
            onChange={(e) => update(a.id, (b) => (b.draft = e.target.value))}
          />
          <button
            onClick={() => update(a.id, (b) => (b.revealed = !a.revealed))}
          >
            {a.revealed ? "收起解析" : "查看参考答案"}
          </button>
          {a.revealed && <div className="prose explanation">{a.answer}</div>}
          <div className="row">
            {grades.slice(2).map((g) => (
              <button
                key={g}
                className={a.result === g ? "active" : ""}
                onClick={() => grade(a, g)}
              >
                {g}
              </button>
            ))}
          </div>
          {a.targets.map((k, i) => (
            <small key={k}>
              {k} {a.refs[i] && <RefLink {...a.refs[i]} />}
            </small>
          ))}
        </section>
      ))}
    </div>
  );
}
export function Practice() {
  const { c, edit, notify, run, screen } = useStudy();
  const [instruction, write] = useState("");
  const [scope, setScope] = useState(""),
    [chapter, setChap] = useState(""),
    [mode, setMode] = useState("全部考法"),
    [selected, set] = useState<string[]>([]),
    [sheet, show] = useState("");
  const { gaps, methods, incomplete, exams } = catalog(c.docs, scope);
  const gap = mode === "卷中未见",
    source = gap ? gaps : methods,
    uncertain = gap && (!exams || incomplete > 0);
  const list = [...source.entries()]
    .filter(([k, refs]) => {
      const f = refs[0].f;
      if (chapter && chapter !== f.chapter) return false;
      if (mode === "未做考法")
        return !c.progress[k] || c.progress[k] === grades[0];
      if (mode === "高频考法") return refs.length > 1;
      if (mode === "薄弱变式")
        return (
          c.progress[k] === "做错" ||
          c.marks.some(
            (m) =>
              m.topic === f.topic &&
              m.chapter === f.chapter &&
              ["不会", "做错"].includes(m.flag),
          )
        );
      return true;
    })
    .sort((a, b) => b[1].length - a[1].length);
  const targets = list.filter(
    ([k]) => !selected.length || selected.includes(k),
  );
  const groups = [...new Set(c.drills.map((d) => d.group))];
  const docs = c.docs.filter((d) => isExam(d.kind));
  const missing = c.docs
    .filter((d) => d.kind === "课件")
    .reduce(
      (n, d) => n + d.pages.filter((p) => !p.indexed || p.hint).length,
      0,
    );
  function generate() {
    if (!targets.length) return;
    run("规划练习", async (signal, report) => {
      const suite: Item[] = [];
      const group = uid();
      for (let n = 0; n < targets.length; n += 4) {
        const batch = targets.slice(n, n + 4);
        report(
          "生成并核对考法 " +
            (n + 1) +
            " – " +
            (n + batch.length) +
            " / " +
            targets.length,
        );
        const data = batch.map(([key, refs]) => {
          const r = refs[0],
            doc = c.docs.find((x) => x.id === r.doc)!;
          return {
            key,
            topic: r.f.topic,
            method: r.f.method,
            source: doc.pages[r.p].text.slice(0, 4500),
            question: r.f.question,
          };
        });
        const result = generated.parse(
          await ai(
            "generate",
            { mode, requirements: instruction, targets: data },
            signal,
          ),
        );
        if (
          !verifyTasks(
            result.tasks,
            batch.map(([k]) => k),
          )
        )
          throw Error(
            "生成结果缺失或包含未知考点，未保存不完整的试卷。请缩小范围重试。",
          );
        for (const task of result.tasks) {
          suite.push({
            ...task,
            id: uid(),
            group,
            result: "",
            draft: "",
            revealed: false,
            refs: task.targets.map((k) => {
              const { doc, p } = source.get(k)![0];
              return { doc, p };
            }),
          });
        }
      }
      if (signal.aborted) return;
      edit((t) => t.drills.unshift(...suite));
      show(group);
      notify("已核对 " + targets.length + " 个目标的编号，请检查题意与答案");
    });
  }
  const rows = c.drills.filter((a) => a.group === sheet);
  if (rows.length) return <Sheet items={rows} back={() => show("")} />;
  return (
    <div className="content">
      <div className="row spread">
        <div>
          <small>练习工作台　/　{c.name}</small>
          <h1>考法与练习</h1>
        </div>
        {!!groups.length && (
          <select
            value=""
            aria-label="历史练习"
            onChange={(e) => show(e.target.value)}
          >
            <option value="">历史练习 · {groups.length} 套</option>
            {groups.map((g, i) => (
              <option key={g} value={g}>
                第 {groups.length - i} 套 ·{" "}
                {c.drills.find((x) => x.group === g)?.prompt.slice(0, 20)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="metric">
        <div>
          <strong>{exams}</strong> 份试卷
        </div>
        <div>
          <strong>{methods.size}</strong> 种考法
        </div>
        <div>
          <strong>
            {
              [...methods.keys()].filter((k) => c.progress[k] === grades[4])
                .length
            }
          </strong>{" "}
          独立做对
        </div>
        <div>
          <strong>{gaps.size}</strong> 个课件考点待比对
        </div>
      </div>
      <div className="filters">
        <select
          aria-label="考试范围"
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            set([]);
          }}
        >
          <option value="">期末与小测</option>
          <option>期末</option>
          <option>小测</option>
          {docs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          aria-label="练习章节"
          value={chapter}
          onChange={(e) => {
            setChap(e.target.value);
            set([]);
          }}
        >
          <option value="">所有章节</option>
          {[
            ...new Set(
              c.docs.flatMap((d) =>
                d.pages.flatMap((p) => p.facts.map((f) => f.chapter)),
              ),
            ),
          ].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <div className="row modes">
        {["全部考法", "未做考法", "高频考法", "薄弱变式", "卷中未见"].map(
          (k) => (
            <button
              key={k}
              className={k === mode ? "active" : ""}
              onClick={() => {
                setMode(k);
                set([]);
              }}
            >
              {k}
            </button>
          ),
        )}
      </div>
      {(!exams || incomplete > 0 || missing > 0) && (
        <div className="warn">
          {!exams ? "没有试卷。" : incomplete + " 处试卷内容未完整整理。"}还有{" "}
          {missing} 页课件待整理。未匹配项仅供核对，请到阅读页的“考点”完成整理。
        </div>
      )}
      {gap && (
        <p>仅比对已整理的同名章节和知识点。生成的练习不会计入往年题频。</p>
      )}
      <input
        className="wide"
        value={instruction}
        maxLength={500}
        onChange={(e) => write(e.target.value)}
        placeholder="可选组卷要求，例如合并为综合题、难度适中、给出完整填写的分析表"
      />
      <div className="row spread summary">
        <span>
          当前 {list.length} 项 ·{" "}
          {selected.length
            ? "已选 " + selected.length + " 项"
            : "默认覆盖全部筛选结果"}
        </span>
        <button
          className="green"
          disabled={!targets.length || uncertain}
          onClick={generate}
        >
          <Sparkles />
          生成练习 · {targets.length} 项
        </button>
      </div>
      {list.map(([k, refs]) => {
        const f = refs[0].f;
        return (
          <section className="blockCard" key={k}>
            <div className="row spread">
              <label className="row">
                <input
                  type="checkbox"
                  checked={selected.includes(k)}
                  onChange={() =>
                    set(
                      selected.includes(k)
                        ? selected.filter((a) => a !== k)
                        : [...selected, k],
                    )
                  }
                />
                <div>
                  <small>
                    {f.chapter} · {f.topic}
                  </small>
                  <h3>{gap ? f.topic : f.method}</h3>
                </div>
              </label>
              <select
                aria-label={k}
                value={c.progress[k] || grades[0]}
                onChange={(e) => edit((t) => (t.progress[k] = e.target.value))}
              >
                {grades.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </div>
            <div className="row">
              <span className="tag">
                {gap
                  ? uncertain
                    ? "待核对"
                    : "所选卷中未见"
                  : new Set(refs.map((r) => r.doc)).size +
                    " 卷 / " +
                    refs.length +
                    " 项"}
              </span>
              {refs.map((r, i) => (
                <div key={i}>
                  <RefLink {...r} />
                  <small>{r.f.question}</small>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {!list.length && (
        <div className="empty">
          暂无匹配条目。可以在阅读页的“考点”中手动或用 AI 整理。
          <button onClick={() => screen("阅读刷题")}>打开资料</button>
        </div>
      )}
    </div>
  );
}
