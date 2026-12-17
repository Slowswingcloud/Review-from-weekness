import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  PanelLeft,
  FileText,
  Presentation,
  Plus,
  Minus,
  Search,
  Highlighter,
  PenLine,
  Square,
  MousePointer2,
  X,
  Undo2,
  MessageCircle,
  Send,
  Bookmark,
  Sparkles,
  ScanText,
  Check,
  BookOpen,
  FolderOpen,
  Paperclip,
  Download,
} from "lucide-react";
import { useStudy, Modal, RefLink } from "./app";
import { Paper, Original, type Tool } from "./paper";
import { Indexer } from "./indexer";
import {
  blank,
  uid,
  search,
  kinds,
  type Doc,
  type Area,
  type Mark,
  type Flag,
} from "./model";
import { ai, upload, download, request, imageURL } from "./io";
import { ocr, pageCanvas } from "./documents";
import { MarkCard } from "./review";
export function Reader() {
  const { c, open, go } = useStudy(),
    [q, set] = useState(""),
    [hide, toggle] = useState(false);
  const doc = c.docs.find((d) => d.id === c.place.doc) || c.docs[0];
  const p = doc && doc.pages[c.place.p] ? c.place.p : 0;
  return (
    <div className={"workspace " + (hide ? "closed" : "")}>
      <aside className="shelf">
        <div className="row spread">
          <h3>
            我的资料 <small>{c.docs.length}</small>
          </h3>
          <button title="折叠" onClick={() => toggle(true)}>
            <ChevronsLeft />
          </button>
        </div>
        <button className="green wide" onClick={() => open("导入资料")}>
          <Plus />
          导入资料
        </button>
        <div className="search">
          <Search />
          <input
            placeholder="搜索资料或正文"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
        </div>
        {kinds.map((k) => {
          const docs = c.docs.filter(
            (d) =>
              d.kind === k &&
              (d.name.includes(q) || d.pages.some((p) => p.text.includes(q))),
          );
          return docs.length ? (
            <div key={k} className="folder">
              <small>
                {k}　{docs.length}
              </small>
              {docs.map((d) => (
                <button
                  key={d.id}
                  className={"file " + (d.id === doc?.id ? "active" : "")}
                  onClick={() =>
                    go(
                      d.id,
                      Math.max(
                        0,
                        d.pages.findIndex((a) => a.text.includes(q)),
                      ),
                    )
                  }
                >
                  {k === "课件" ? <Presentation /> : <FileText />}
                  <span>{d.name || "未命名"}</span>
                  <small>{d.pages.length}</small>
                </button>
              ))}
            </div>
          ) : null;
        })}
        <div className="hint">
          <strong>快捷操作</strong>
          <p>W 不会　X 做错　Q 提问</p>
          <p>← → 翻页　R 已回顾</p>
        </div>
      </aside>
      {!doc ? (
        <div className="empty">
          <FolderOpen size={38} />
          <h2>从一份课件或试卷开始</h2>
          <button className="green" onClick={() => open("导入资料")}>
            导入资料
          </button>
        </div>
      ) : (
        <Session
          key={doc.id + ":" + p}
          d={doc}
          p={p}
          show={() => toggle(false)}
          hidden={hide}
        />
      )}
    </div>
  );
}
function Session({
  d,
  p,
  show,
  hidden,
}: {
  d: Doc;
  p: number;
  show: () => void;
  hidden: boolean;
}) {
  const { c, edit, notify, go, focus, run, open } = useStudy(),
    page = d.pages[p];
  const marks = c.marks.filter((m) => m.doc === d.id && m.p === p),
    chats = c.chats.filter((m) => m.doc === d.id && m.p === p);
  const [tab, switchTab] = useState(focus ? "记录" : "问答"),
    [tool, choose] = useState<Tool>("选择"),
    [zoom, scale] = useState(100),
    [quote, select] = useState(""),
    [ask, type] = useState(""),
    [area, setArea] = useState<Area>(),
    [fi, setFi] = useState(() => {
      const m = c.marks.find((a) => a.id === focus);
      return Math.max(
        0,
        page.facts.findIndex((f) => f.topic === m?.topic),
      );
    }),
    [text, setText] = useState(false),
    [hide, setHide] = useState(false);
  const [peek, preview] = useState<{ doc: string; p: number }>(),
    [round, start] = useState("0"),
    [draft, setDraft] = useState(""),
    [mobile, setMobile] = useState(false);
  const side = useRef<HTMLTextAreaElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  const fact = page.facts[fi] || page.facts[0] || blank;
  const last = marks.at(-1);
  const selected = marks.find((m) => m.id === focus);
  const target = c.docs.find((a) => a.id === peek?.doc);
  const pos = "page:" + d.id + ":" + p;
  useEffect(() => {
    if (scroll.current)
      scroll.current.scrollTop = Number(sessionStorage.getItem(pos) || 0);
  }, []);
  useEffect(() => {
    if (selected) {
      select(selected.quote);
      switchTab("记录");
      if (scroll.current && selected.area) {
        const root = scroll.current;
        const obs = new ResizeObserver(
          () => (root.scrollTop = selected.area!.y * root.scrollHeight - 80),
        );
        obs.observe(root.querySelector(".paper")!);
        const timeout = setTimeout(() => obs.disconnect(), 2500);
        return () => {
          obs.disconnect();
          clearTimeout(timeout);
        };
      }
    }
  }, [focus]);
  const crop = async () => {
    if (area?.style !== "框选" || quote) return quote;
    if (d.format === "pdf" || ["png", "jpg", "jpeg", "webp"].includes(d.format))
      return ocr(await pageCanvas(d, p, area));
    const block = document.querySelector(".paper .reading>div");
    if (!block || !area) return quote;
    const range = document.createRange(),
      r = document.querySelector(".paper")!.getBoundingClientRect();
    let text = "";
    const node = block.firstChild;
    if (node?.nodeType === Node.TEXT_NODE) {
      for (let i = 0; i < Math.min(12000, node.textContent?.length || 0); i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const b = range.getBoundingClientRect(),
          x = (b.x + b.width / 2 - r.x) / r.width,
          y = (b.y + b.height / 2 - r.y) / r.height;
        if (
          x >= area.x &&
          x <= area.x + area.w &&
          y >= area.y &&
          y <= area.y + area.h
        )
          text += node.textContent![i];
      }
    }
    return text;
  };
  function save(flag: Flag, a?: Area, note = "", image?: string, msg?: string) {
    const current = page.facts[fi] || page.facts[0] || blank;
    const snippet = msg || quote || page.text.slice(0, 140);
    const topic =
      current.topic ||
      snippet.slice(0, 28) ||
      d.name + " 第 " + (p + 1) + " 页";
    const m: Mark = {
      doc: d.id,
      p,
      id: uid(),
      chapter: current.chapter || "未分章",
      topic,
      flag,
      note,
      quote: snippet,
      round: fi + "-" + round,
      time: Date.now(),
      done: 0,
      area: a,
      image,
    };
    edit((t) => t.marks.push(m));
    if (!a || flag !== "重点") notify("已记下「" + flag + "」 · " + topic);
  }
  function undo() {
    if (last) {
      edit((t) => (t.marks = t.marks.filter((m) => m.id !== last.id)));
      setArea(undefined);
      notify("已撤销最近一条记录");
    }
  }
  function draw(a: Area) {
    setArea(a);
    select("");
    save(a.style === "红叉" ? "做错" : "重点", a);
    if (tool !== "画笔") choose("选择");
  }
  function next(i: number) {
    if (i >= 0 && i < d.pages.length) go(d.id, i);
  }
  function question() {
    switchTab("问答");
    setTimeout(() => side.current?.focus(), 50);
  }
  function paste(file: File) {
    run("添加贴图", async (signal, report) => {
      const id = await upload(file);
      save("重点", undefined, "粘贴图片", id);
      switchTab("记录");
      if (!confirm("贴图已保存在本页。是否在本机识别文字并加入提问？")) return;
      report("识别截图中");
      const bit = await createImageBitmap(file),
        can = document.createElement("canvas");
      can.width = bit.width;
      can.height = bit.height;
      can.getContext("2d")!.drawImage(bit, 0, 0);
      bit.close();
      const text = await ocr(can);
      if (signal.aborted) return;
      if (!text) throw Error("未识别到文字，已保留原图");
      select((v) => (v + "\n" + text).trim());
      question();
    });
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        e.isComposing
      )
        return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === "z") {
          e.preventDefault();
          undo();
        }
        return;
      }
      if (k === "w") save("不会", area);
      if (k === "x") save("做错", area);
      if (k === "q") {
        e.preventDefault();
        question();
      }
      if (k === "r" && last)
        edit((t) => {
          const m = t.marks.find((a) => a.id === last.id)!;
          m.done = Date.now();
        });
      if (k === "arrowleft") next(p - 1);
      if (k === "arrowright") next(p + 1);
      if (k === "escape") {
        choose("选择");
        select("");
        setArea(undefined);
      }
    }
    function clip(e: ClipboardEvent) {
      const f = e.clipboardData?.files[0];
      if (f?.type.startsWith("image/")) {
        e.preventDefault();
        paste(f);
      }
    }
    window.addEventListener("keydown", key);
    window.addEventListener("paste", clip);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("paste", clip);
    };
  });
  const related = search(
    c.docs.filter(
      (x) => x.kind === "课件" || x.kind === "期末" || x.kind === "小测",
    ),
    [fact.topic, quote || page.text.slice(0, 240), ask].join(" "),
    d.id,
  ).slice(0, 4);
  function send(value: string) {
    if (!page.text.trim() && !quote.trim() && area?.style !== "框选") {
      notify("请先用 OCR 识别文字，或在考点页手动补充");
      return;
    }
    switchTab("问答");
    run("AI 正在阅读相关内容", async (signal) => {
      const selection = await crop();
      if (area?.style === "框选" && !quote) {
        if (!selection.trim())
          throw Error("选区未识别出文字，请在提问中补充内容");
        select(selection);
        if (
          !confirm(
            "即将使用以下选区文字提问，请核对识别结果。取消后可重新选择。\n\n" +
              selection.slice(0, 800),
          )
        )
          return;
      }
      const refs = related.map(({ doc, p }) => ({ doc, p }));
      const data = {
        question: value || "请解释这里",
        document: d.name,
        page: p + 1,
        selection,
        subquestion: fact,
        content: page.text.slice(0, 8500),
        previous: d.pages[p - 1]?.text.slice(-1800),
        next: d.pages[p + 1]?.text.slice(0, 1500),
        history: chats.slice(-4).map((a) => [a.ask, a.answer.slice(0, 1600)]),
        sources: refs.map((a, i) => {
          const doc = c.docs.find((x) => x.id === a.doc)!;
          return {
            number: i + 1,
            name: doc.name,
            page: a.p + 1,
            text: doc.pages[a.p].text.slice(0, 2700),
          };
        }),
      };
      const result = await ai("ask", data, signal);
      edit((t) =>
        t.chats.push({
          doc: d.id,
          id: uid(),
          p,
          quote: selection,
          ask: data.question,
          answer: result.text,
          time: Date.now(),
          refs,
        }),
      );
      type("");
    });
  }
  function recognize() {
    run("本地 OCR 识别中", async (signal) => {
      const region = area?.style === "框选" ? area : undefined;
      const value = await ocr(await pageCanvas(d, p, region));
      if (signal.aborted) return;
      if (!value) {
        notify("没有识别出文字，请尝试手动补录");
        return;
      }
      select(value);
      if (!region && (!page.text || confirm("把识别文字追加到本页原有文字？")))
        edit((t) => {
          const item = t.docs.find((x) => x.id === d.id)!.pages[p];
          item.text = (item.text + "\n" + value).trim();
          item.hint = undefined;
          item.indexed = false;
        });
      switchTab("问答");
      notify("已识别，请核对文字");
    });
  }
  return (
    <>
      <section className="desk">
        <div className="line row">
          {hidden && (
            <button title="展开" onClick={show}>
              <PanelLeft />
            </button>
          )}
          <button className="mobile" onClick={() => setMobile(true)}>
            <FolderOpen />
            资料
          </button>
          <strong className="docname">{d.name}</strong>
          {d.file && (
            <button
              title="下载原文件"
              onClick={() =>
                run("下载中", async () =>
                  download(
                    await (await request("file/" + d.hash)).blob(),
                    d.name,
                  ),
                )
              }
            >
              <Download />
            </button>
          )}
          <button disabled={!p} onClick={() => next(p - 1)}>
            <ChevronLeft />
          </button>
          <select
            aria-label="页码"
            value={p}
            onChange={(e) => next(Number(e.target.value))}
          >
            {d.pages.map((_, i) => (
              <option key={i} value={i}>
                {i + 1} / {d.pages.length}
              </option>
            ))}
          </select>
          <button
            disabled={p === d.pages.length - 1}
            onClick={() => next(p + 1)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="row tools">
          {(
            [
              ["选择", MousePointer2],
              ["框选", Square],
              ["高亮", Highlighter],
              ["画笔", PenLine],
              ["红叉", X],
            ] as const
          ).map(([s, I]) => (
            <button
              key={s}
              className={tool === s ? "active" : ""}
              title={s}
              aria-label={s}
              onClick={() => {
                choose(s);
                setHide(false);
                setText(false);
              }}
            >
              <I />
              {s === "框选" && s}
            </button>
          ))}
          <button title="撤销最近记录" onClick={undo} disabled={!last}>
            <Undo2 />
          </button>
          <button onClick={() => setHide(!hide)}>
            {hide ? "显示" : "隐藏"}批注
          </button>
          <button title="缩小" onClick={() => scale(Math.max(60, zoom - 10))}>
            <Minus />
          </button>
          <small>{zoom}%</small>
          <button title="放大" onClick={() => scale(Math.min(230, zoom + 10))}>
            <Plus />
          </button>
          {d.format === "pdf" || page.images?.length ? (
            <>
              <button
                onClick={() => {
                  setText(!text);
                  choose("选择");
                }}
              >
                {text ? "原图" : "文字"}
              </button>
              <button onClick={recognize}>
                <ScanText />
                OCR
              </button>
            </>
          ) : null}
        </div>
        <div
          className="paperScroll"
          ref={scroll}
          onScroll={(e) =>
            sessionStorage.setItem(pos, String(e.currentTarget.scrollTop))
          }
        >
          {page.hint && <div className="warn">{page.hint}</div>}
          <div className="paperWidth" style={{ width: zoom + "%" }}>
            <Paper
              doc={d}
              p={p}
              marks={hide || text ? [] : marks}
              tool={tool}
              text={text}
              focus={focus}
              select={(v) => {
                select(v);
                setArea(undefined);
              }}
              draw={draw}
            />
          </div>
        </div>
        <div className="row bar">
          <button className="orange" onClick={() => save("不会", area)}>
            记不会 <kbd>W</kbd>
          </button>
          <button className="red" onClick={() => save("做错", area)}>
            做错了 <kbd>X</kbd>
          </button>
          <button
            className="green"
            onClick={() => send("解释我选中的内容和关键步骤")}
          >
            <Sparkles />
            解释这里
          </button>
          <button
            title="同一小问再次尝试，开始新一轮计数"
            onClick={() => {
              start(uid());
              notify("已开始新一轮尝试");
            }}
          >
            重新尝试
          </button>
        </div>
      </section>
      <aside className="side">
        <div className="tabs">
          {["问答", "记录", "考点"].map((x, i) => (
            <button
              key={x}
              className={tab === x ? "active" : ""}
              onClick={() => switchTab(x)}
            >
              {i === 0 ? (
                <MessageCircle />
              ) : i === 1 ? (
                <Bookmark />
              ) : (
                <BookOpen />
              )}
              {x}
              {i === 1 ? " " + marks.length : ""}
            </button>
          ))}
        </div>
        <div className="sideBody">
          {tab === "考点" ? (
            <Indexer d={d} p={p} />
          ) : (
            <>
              {!!page.facts.length && (
                <select
                  className="wide"
                  aria-label="当前小问"
                  value={fi}
                  onChange={(e) => {
                    setFi(+e.target.value);
                    select("");
                    setArea(undefined);
                  }}
                >
                  {page.facts.map((f, i) => (
                    <option key={i} value={i}>
                      {f.question} {f.topic} {f.method && " · " + f.method}
                    </option>
                  ))}
                </select>
              )}
              {(quote || area) && (
                <div className="quote">
                  <button
                    onClick={() => {
                      select("");
                      setArea(undefined);
                    }}
                  >
                    <X />
                  </button>
                  {quote || "已标注区域。框选后提问会尝试提取局部文字。"}
                </div>
              )}
              {tab === "问答" ? (
                <>
                  <div className="stack block">
                    <h3>关联资料</h3>
                    {related.length ? (
                      related.map((a) => (
                        <button
                          className="source"
                          key={a.doc + a.p}
                          onClick={() => preview(a)}
                        >
                          <BookOpen />
                          {c.docs.find((x) => x.id === a.doc)?.name} · {a.p + 1}{" "}
                          页
                        </button>
                      ))
                    ) : (
                      <small>
                        还没有找到相关资料，可在“考点”内添加知识点。
                      </small>
                    )}
                  </div>
                  <div className="row quick">
                    {["只给提示", "课件原文", "完整答案", "换个例子"].map(
                      (x) => (
                        <button key={x} onClick={() => send(x)}>
                          {x}
                        </button>
                      ),
                    )}
                  </div>
                  <textarea
                    ref={side}
                    rows={4}
                    value={ask}
                    onChange={(e) => type(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        send(ask);
                      }
                    }}
                    placeholder="问问这一步为什么…"
                  />
                  <div className="row spread">
                    <small>
                      {sessionStorage.ready === "yes"
                        ? "DeepSeek · 携带当前页"
                        : "本地模式 · 设置中配置 AI"}
                    </small>
                    <button className="green" onClick={() => send(ask)}>
                      <Send />
                      发送
                    </button>
                  </div>
                  {[...chats].reverse().map((m) => (
                    <article key={m.id}>
                      <h3>{m.ask}</h3>
                      <div className="prose">{m.answer}</div>
                      {m.refs.map((r, i) => (
                        <div key={i}>
                          [{i + 1}] <RefLink {...r} />
                        </div>
                      ))}
                      <button
                        onClick={() =>
                          save(
                            "不会",
                            undefined,
                            m.ask + "\n" + m.answer,
                            undefined,
                            m.quote,
                          )
                        }
                      >
                        加入回顾
                      </button>
                    </article>
                  ))}
                </>
              ) : (
                <>
                  <textarea
                    rows={3}
                    placeholder="写笔记或粘贴截图"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <div className="row">
                    <button
                      onClick={() => {
                        save("重点", area, draft);
                        setDraft("");
                      }}
                    >
                      保存笔记
                    </button>
                    <label className="button">
                      <Paperclip />
                      贴图
                      <input
                        type="file"
                        hidden
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) paste(file);
                        }}
                      />
                    </label>
                  </div>
                  {[...marks].reverse().map((m) => (
                    <MarkCard key={m.id} m={m} local />
                  ))}
                </>
              )}
            </>
          )}
        </div>
      </aside>
      {mobile && (
        <Modal title="资料库" close={() => setMobile(false)}>
          <button onClick={() => open("导入资料")}>导入资料</button>
          {c.docs.map((a) => (
            <button
              key={a.id}
              className="wide"
              onClick={() => {
                go(a.id, 0);
                setMobile(false);
              }}
            >
              {a.name}
            </button>
          ))}
        </Modal>
      )}
      {peek && target && (
        <Modal
          title={target.name + " · " + (peek.p + 1) + " 页"}
          close={() => preview(undefined)}
        >
          <Original doc={target} p={peek.p} />
          <RefLink {...peek} />
        </Modal>
      )}
    </>
  );
}
