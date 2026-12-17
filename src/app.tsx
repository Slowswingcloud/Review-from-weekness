import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  BookOpen,
  Brain,
  Layers,
  Settings2,
  Plus,
  Check,
  LibraryBig,
  X,
  Upload,
  Trash2,
  Download,
  Loader2,
  ArrowUpRight,
  FolderOpen,
} from "lucide-react";
import {
  empty,
  kinds,
  type Course,
  type Library,
  type Change,
  type Kind,
  type Mark,
} from "./model";
import { request, backup, restore } from "./io";
import { demo } from "./sample";
import { Reader } from "./reader";
import { Review } from "./review";
import { Practice } from "./practice";
import { formats, parseFile } from "./documents";
type Screen = "阅读刷题" | "薄弱点回顾" | "考法与练习";
type Context = {
  c: Course;
  edit: Change;
  go: (id: string, p: number, mark?: string) => void;
  screen: (v: Screen) => void;
  notify: (s: string) => void;
  open: (v: string) => void;
  focus: string;
  run: (
    label: string,
    fn: (signal: AbortSignal, report: (s: string) => void) => Promise<void>,
  ) => void;
  busy: boolean;
};
const State = createContext<Context>(null!);
export const useStudy = () => useContext(State);
export const error = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="row spread">
        <h2>{title}</h2>
        <button aria-label="关闭" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function RefLink({
  doc,
  p,
  mark,
}: {
  doc: string;
  p: number;
  mark?: string;
}) {
  const { go, c } = useStudy(),
    d = c.docs.find((d) => d.id === doc);
  return d ? (
    <button className="link" onClick={() => go(doc, p, mark)}>
      {d.name} · {p + 1} 页 <ArrowUpRight />
    </button>
  ) : (
    <small>来源已删除</small>
  );
}
type Initial = {
  version: number;
  library: Library | null;
  configured: boolean;
  model: string;
  host: string;
};
export function App({ initial }: { initial: Initial }) {
  const [lib, setLib] = useState(() => initial.library || demo()),
    [view, screen] = useState<Screen>("阅读刷题"),
    [modal, open] = useState(""),
    [focus, setFocus] = useState(""),
    [msg, setMsg] = useState(""),
    [job, setJob] = useState(""),
    [status, setStatus] = useState(""),
    [conflict, setConflict] = useState("");
  const live = useRef(lib),
    version = useRef(initial.version),
    saving = useRef(false),
    pending = useRef(!initial.library),
    timer = useRef(0),
    toast = useRef(0),
    controller = useRef<AbortController | null>(null);
  const c = lib.courses.find((c) => c.id === lib.active) ?? lib.courses[0];
  function notify(s: string) {
    setMsg(s);
    clearTimeout(toast.current);
    toast.current = window.setTimeout(() => setMsg(""), 5500);
  }
  async function flush() {
    if (saving.current || !pending.current) return;
    saving.current = true;
    setConflict("");
    setStatus("保存中");
    try {
      while (pending.current) {
        pending.current = false;
        const result = await request("state", "PUT", {
          version: version.current,
          library: live.current,
        });
        version.current = (await result.json()).version;
      }
      setStatus("已保存至本机");
    } catch (e) {
      pending.current = true;
      setConflict(error(e));
      setStatus("保存失败");
    } finally {
      saving.current = false;
    }
  }
  function update(fn: (l: Library) => void) {
    const next = structuredClone(live.current);
    fn(next);
    live.current = next;
    setLib(next);
    pending.current = true;
    setStatus("等待保存");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 220);
  }
  const edit: Change = (fn) =>
    update((l) => {
      const target = l.courses.find((x) => x.id === c.id);
      if (target) fn(target);
    });
  useEffect(() => {
    sessionStorage.ready = initial.configured ? "yes" : "no";
    sessionStorage.endpoint = initial.host;
    if (!initial.library) void flush();
    else setStatus("已保存至本机");
    const guard = (e: BeforeUnloadEvent) => {
      if (pending.current || saving.current || controller.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);
  function go(doc: string, p: number, mark = "") {
    edit((t) => {
      t.place = { doc, p };
    });
    setFocus(mark);
    screen("阅读刷题");
    open("");
  }
  async function run(
    label: string,
    fn: (s: AbortSignal, r: (s: string) => void) => Promise<void>,
  ) {
    if (controller.current) {
      notify("请等待当前任务完成或先取消");
      return;
    }
    const ac = new AbortController();
    controller.current = ac;
    setJob(label);
    try {
      await fn(ac.signal, setJob);
    } catch (e) {
      notify(ac.signal.aborted ? "任务已取消" : error(e));
    } finally {
      controller.current = null;
      setJob("");
    }
  }
  function addCourse() {
    const n = prompt("课程名称")?.trim();
    if (!n || n.length > 100) return;
    update((l) => {
      const a = empty(n);
      l.courses.push(a);
      l.active = a.id;
    });
    screen("阅读刷题");
    open("");
  }
  const value: Context = {
    c,
    go,
    edit,
    notify,
    screen,
    open,
    focus,
    run,
    busy: !!job,
  };
  return (
    <State.Provider value={value}>
      <header>
        <div className="brand">
          <span>
            <Layers size={22} />
          </span>
          拾疑
        </div>
        <div className="row course">
          <select
            aria-label="当前课程"
            value={c.id}
            onChange={(e) => {
              update((l) => (l.active = e.target.value));
              screen("阅读刷题");
            }}
          >
            {lib.courses.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <button title="新建课程" aria-label="新建课程" onClick={addCourse}>
            <Plus />
          </button>
        </div>
        <nav>
          {(
            [
              ["阅读刷题", BookOpen],
              ["薄弱点回顾", Brain],
              ["考法与练习", LibraryBig],
            ] as const
          ).map(([v, I]) => (
            <button
              key={v}
              className={view === v ? "active" : ""}
              onClick={() => screen(v)}
            >
              <I />
              {v}
              {v === "薄弱点回顾" &&
                !!c.marks.filter((m) => !m.done).length && (
                  <b>{c.marks.filter((m) => !m.done).length}</b>
                )}
            </button>
          ))}
        </nav>
        <div className="row tail">
          <small>
            <Check />
            {status}
          </small>
          <button
            title="设置与备份"
            aria-label="设置与备份"
            onClick={() => open("设置与备份")}
          >
            <Settings2 />
          </button>
        </div>
      </header>
      {conflict && (
        <div className="warn">
          {conflict} <button onClick={flush}>重试保存</button>
        </div>
      )}
      <main key={c.id}>
        {view === "阅读刷题" ? (
          <Reader />
        ) : view === "薄弱点回顾" ? (
          <Review />
        ) : (
          <Practice />
        )}
      </main>
      {job && (
        <div className="job">
          <Loader2 className="spin" />
          {job}
          <button onClick={() => controller.current?.abort()}>取消</button>
        </div>
      )}
      {msg && (
        <div className="toast" role="status" onClick={() => setMsg("")}>
          {msg}
        </div>
      )}
      {modal === "导入资料" && <Import />}
      {modal === "设置与备份" && (
        <Modal title={modal} close={() => open("")}>
          <h3>当前课程 · {c.name}</h3>
          <div className="row">
            <button onClick={addCourse}>新建课程</button>
            <button
              onClick={() => {
                const name = prompt("课程名称", c.name)?.trim();
                if (name && name.length <= 100) edit((a) => (a.name = name));
              }}
            >
              重命名
            </button>
            <button
              className="danger"
              disabled={!!job}
              onClick={() => {
                if (confirm("删除这门课的所有记录？请先备份。")) {
                  update((l) => {
                    l.courses = l.courses.filter((t) => t.id !== c.id);
                    if (!l.courses.length) l.courses.push(empty("新课程"));
                    l.active = l.courses[0].id;
                  });
                  open("");
                  screen("阅读刷题");
                }
              }}
            >
              <Trash2 />
              删除课程
            </button>
          </div>
          <hr />
          <h3>AI 服务 · {initial.configured ? "已配置" : "未配置"}</h3>
          <p>
            {initial.host} · {initial.model}
          </p>
          <p>
            在项目根目录将 .env.example 复制为 .env，填写 DEEPSEEK_API_KEY
            并重启。调用时会发送相关文字，按服务商标准计费。
          </p>
          <button
            onClick={() => {
              delete sessionStorage.aiConsent;
              notify("下次调用时将重新确认");
            }}
          >
            撤回本次会话授权
          </button>
          <hr />
          <h3>本机资料</h3>
          <p>
            所有课程记录和原件保存在项目 data
            目录中。请定期备份，避免同时编辑多个窗口。
          </p>
          <div className="row">
            <button
              onClick={() => {
                open("");
                run("导出中", () => backup(lib));
              }}
            >
              <Download />
              全部备份
            </button>
            <label className="button">
              <Upload />
              恢复备份
              <input
                hidden
                type="file"
                accept=".zip"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && confirm("将用备份替换全部课程，确认继续？")) {
                    open("");
                    run("恢复中", async () => {
                      const next = await restore(f);
                      update((l) => Object.assign(l, next));
                      screen("阅读刷题");
                    });
                  }
                }}
              />
            </label>
            <button
              disabled={!!job || status !== "已保存至本机"}
              onClick={() => {
                if (
                  confirm(
                    "清理已删除资料留下的文件？请确保没有其他窗口正在导入。",
                  )
                ) {
                  open("");
                  run("清理中", async () =>
                    notify(
                      "已清理 " +
                        (
                          await (
                            await request("cleanup", "POST", {
                              version: version.current,
                            })
                          ).json()
                        ).n +
                        " 个文件",
                    ),
                  );
                }
              }}
            >
              清理未引用文件
            </button>
          </div>
        </Modal>
      )}
    </State.Provider>
  );
}
function Import() {
  const { edit, c, run, open, notify } = useStudy();
  const [kind, set] = useState<Kind | "自动识别">("自动识别"),
    [layout, setLayout] = useState(false);
  function load(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files).filter((f) =>
      formats.split(",").some((s) => f.name.toLowerCase().endsWith(s)),
    );
    if (!list.length) {
      alert("未找到支持的文件");
      return;
    }
    open("");
    run("准备导入", async (signal, report) => {
      const known = c.docs.map((d) => d.hash);
      const failures: string[] = [];
      let n = 0;
      for (const [i, file] of list.entries()) {
        if (signal.aborted) break;
        report("导入 " + (i + 1) + " / " + list.length + " · " + file.name);
        const path = file.webkitRelativePath || file.name;
        const type =
          kind !== "自动识别"
            ? kind
            : /答案|解析/.test(file.name)
              ? "答案"
              : /小测|quiz/i.test(path)
                ? "小测"
                : /期末|试卷|真题|exam/i.test(path)
                  ? "期末"
                  : "课件";
        try {
          const { d, marks } = await parseFile(
            file,
            type,
            layout,
            known,
            report,
          );
          if (signal.aborted) break;
          known.push(d.hash);
          edit((t) => {
            t.docs.push(d);
            t.marks.push(...marks);
            if (!n) t.place = { doc: d.id, p: 0 };
          });
          n++;
        } catch (e) {
          failures.push(file.name + " · " + error(e));
        }
      }
      notify("已导入 " + n + " 份资料");
      if (failures.length) alert("未导入以下资料\n" + failures.join("\n"));
    });
  }
  return (
    <Modal title="导入资料" close={() => open("")}>
      <p>导入到 {c.name}。默认仅在本机处理，每份最多 100 MB。</p>
      <label>
        资料类型{" "}
        <select value={kind} onChange={(e) => set(e.target.value as Kind)}>
          {["自动识别", ...kinds].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          load(e.dataTransfer.files);
        }}
      >
        <Upload size={30} />
        <strong>点击选择或拖放多个文件</strong>
        <small>PDF · PPT(X) · DOC(X) · 图片 · TXT · MD</small>
        <input
          hidden
          type="file"
          multiple
          accept={formats}
          onChange={(e) => load(e.target.files)}
        />
      </label>
      <label className="button">
        <FolderOpen />
        选择整个文件夹
        <input
          hidden
          multiple
          type="file"
          {...{ webkitdirectory: "" }}
          onChange={(e) => load(e.target.files)}
        />
      </label>
      <p>
        <label>
          <input
            type="checkbox"
            checked={layout}
            onChange={(e) => setLayout(e.target.checked)}
          />{" "}
          Office 文件按原版式转 PDF
        </label>
      </p>
      <small>
        默认提取 PPTX、DOCX 的文字和常见图片。旧版 PPT、DOC 和原版式转换需要本机
        LibreOffice。请只打开可信文件。扫描页可在阅读器中执行 OCR。
      </small>
    </Modal>
  );
}
