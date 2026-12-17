import { z } from "zod";
export const uid = () => crypto.randomUUID();
export const kinds = ["课件", "期末", "小测", "笔记", "答案"] as const;
export type Kind = (typeof kinds)[number];
export const isExam = (k: Kind) => k === "期末" || k === "小测";
export const fact = z.object({
  chapter: z.string(),
  topic: z.string(),
  method: z.string(),
  question: z.string(),
});
export type Fact = z.infer<typeof fact>;
export const blank: Fact = {
  chapter: "未分章",
  topic: "",
  method: "",
  question: "",
};
const page = z.object({
  text: z.string(),
  images: z.array(z.string()).optional(),
  facts: z.array(fact),
  indexed: z.boolean(),
  hint: z.string().optional(),
});
export type Page = z.infer<typeof page>;
const doc = z.object({
  id: z.string(),
  file: z.string(),
  hash: z.string(),
  name: z.string(),
  kind: z.enum(kinds),
  format: z.string(),
  pages: z.array(page),
});
export type Doc = z.infer<typeof doc>;
export const flags = ["不会", "做错", "重点", "待确认"] as const;
export type Flag = (typeof flags)[number];
export const area = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  path: z.string().optional(),
  style: z.enum(["框选", "画笔", "高亮", "红叉"]),
});
export type Area = z.infer<typeof area>;
const mark = z.object({
  id: z.string(),
  doc: z.string(),
  p: z.number(),
  chapter: z.string(),
  topic: z.string(),
  note: z.string(),
  quote: z.string(),
  flag: z.enum(flags),
  round: z.string(),
  time: z.number(),
  done: z.number(),
  area: area.optional(),
  image: z.string().optional(),
});
export type Mark = z.infer<typeof mark>;
const chat = z.object({
  id: z.string(),
  doc: z.string(),
  p: z.number(),
  ask: z.string(),
  answer: z.string(),
  quote: z.string(),
  refs: z.array(z.object({ doc: z.string(), p: z.number() })),
  time: z.number(),
});
export type Chat = z.infer<typeof chat>;
export const task = z.object({
  prompt: z.string(),
  answer: z.string(),
  targets: z.array(z.string()),
});
const practice = task.extend({
  id: z.string(),
  group: z.string(),
  draft: z.string(),
  revealed: z.boolean(),
  result: z.string(),
  refs: z.array(z.object({ doc: z.string(), p: z.number() })),
});
export type Practice = z.infer<typeof practice>;
export const course = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(100),
  docs: z.array(doc),
  marks: z.array(mark),
  chats: z.array(chat),
  drills: z.array(practice),
  progress: z.record(z.string(), z.string()),
  place: z.object({ doc: z.string(), p: z.number() }),
});
export type Course = z.infer<typeof course>;
export type Library = { courses: Course[]; active: string };
export const library = z.object({
  active: z.string(),
  courses: z.array(course).min(1),
});
export const empty = (name: string): Course => ({
  id: uid(),
  name,
  docs: [],
  marks: [],
  chats: [],
  drills: [],
  progress: {},
  place: { doc: "", p: 0 },
});
export type Change = (fn: (c: Course) => void) => void;
export function frequency(items: Mark[]) {
  return new Set(
    items
      .filter((m) => m.flag === "不会" || m.flag === "做错")
      .map((m) =>
        JSON.stringify([m.doc, m.p, m.round, m.topic.trim(), m.chapter]),
      ),
  ).size;
}
export const keyOf = (f: Fact) =>
  [f.chapter.trim(), f.topic.trim(), f.method.trim()].join(" / ");
export type Source = { doc: string; p: number; f: Fact };
export function catalog(docs: Doc[], scope: string) {
  const topics = new Map<string, Source[]>(),
    methods = new Map<string, Source[]>(),
    tested = new Set<string>();
  let incomplete = 0,
    exams = 0;
  for (const d of docs) {
    const exam =
      isExam(d.kind) && (!scope || d.id === scope || d.kind === scope);
    if (!exam && d.kind !== "课件") continue;
    if (exam) exams++;
    d.pages.forEach((page, p) => {
      if (exam && (!page.indexed || page.hint)) incomplete++;
      for (const f of page.facts) {
        if (!f.topic.trim()) continue;
        const topic = keyOf({ ...f, method: "" }),
          src = { doc: d.id, p, f };
        if (exam) {
          if (!f.method.trim()) {
            incomplete++;
            continue;
          }
          tested.add(topic);
          const k = keyOf(f);
          methods.set(k, [...(methods.get(k) || []), src]);
        } else topics.set(topic, [...(topics.get(topic) || []), src]);
      }
    });
  }
  return {
    methods,
    gaps: new Map([...topics].filter(([k]) => !tested.has(k))),
    exams,
    incomplete,
  };
}
export function search(docs: Doc[], q: string, omit?: string) {
  const terms = (t: string) =>
    t.toLowerCase().match(/[a-z0-9]+|[\u4e00-\u9fa5]/g) || [];
  const a = terms(q),
    tokens = new Set([
      ...a.filter((s) => /[a-z]/.test(s)),
      ...a.slice(1).map((s, i) => a[i] + s),
    ]);
  return docs
    .flatMap((d) =>
      d.pages.map((page, p) => {
        const text = terms(
          page.facts.map((f) => f.topic + f.method).join(" ") + page.text,
        ).join("");
        const score = [...tokens].reduce(
          (s, t) => s + Number(text.includes(t)),
          0,
        );
        return { doc: d.id, p, score };
      }),
    )
    .filter((r) => r.score > 0 && r.doc !== omit)
    .sort((x, y) => y.score - x.score);
}
export const aiRequest = z.object({
  mode: z.enum(["ask", "index", "generate", "analyze"]),
  input: z.string().min(1).max(48000),
  count: z.number().int().min(1).max(30).optional(),
});
export type Mode = z.infer<typeof aiRequest>["mode"];
export const analysis = z.object({
  suggestions: z.array(
    z.object({
      index: z.number().int(),
      topic: z.string(),
      chapter: z.string(),
      note: z.string(),
    }),
  ),
});
export const generated = z.object({ tasks: z.array(task) });
export const indexed = z.object({
  pages: z.array(z.object({ index: z.number().int(), facts: z.array(fact) })),
});
export function verifyTasks(tasks: z.infer<typeof task>[], allowed: string[]) {
  const got = new Set(tasks.flatMap((t) => t.targets));
  return (
    tasks.length > 0 &&
    tasks.every(
      (t) => t.prompt.trim() && t.answer.trim() && t.targets.length,
    ) &&
    allowed.every((k) => got.has(k)) &&
    [...got].every((k) => allowed.includes(k))
  );
}
