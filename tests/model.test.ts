import { detectRed } from "../src/red";
import test from "node:test";
import assert from "node:assert/strict";
import { demo } from "../src/sample";
import { catalog, frequency, library, search, verifyTasks } from "../src/model";
test("示例库可保存并通过结构检查", () => {
  const s = demo();
  assert.deepEqual(library.parse(s), s);
});
test("同轮多标记和已回顾不重复计数，重做计入", () => {
  const m = demo().courses[0].marks[0];
  assert.equal(
    frequency([
      m,
      { ...m, flag: "做错", done: 1 },
      { ...m, round: "2" },
      { ...m, round: "3", flag: "待确认" },
    ]),
    2,
  );
});
test("同考点不同考法按题型拆分，期末与小测可筛选", () => {
  const docs = demo().courses[0].docs;
  const all = catalog(docs, "");
  assert.equal(all.methods.size, 4);
  assert.equal(all.exams, 2);
  assert.equal(all.gaps.size, 1);
  assert.equal(catalog(docs, "小测").methods.size, 1);
  docs[0].pages[0].indexed = false;
  assert.equal(catalog(docs, "").incomplete, 1);
});
test("组卷拒绝漏项、伪造考法与空解析", () => {
  const a = { prompt: "题目", answer: "答案", targets: ["a", "b"] };
  assert.ok(verifyTasks([a], a.targets));
  assert.ok(!verifyTasks([a], ["a"]));
  assert.ok(!verifyTasks([a], ["a", "b", "c"]));
  assert.ok(!verifyTasks([{ ...a, answer: "" }], a.targets));
});
test("红色连通笔迹提取并保留归一化区域", () => {
  const a = new Uint8ClampedArray(40000);
  for (let i = 10; i < 50; i++)
    for (const j of [i, 60 - i]) a.set([250, 0, 0, 255], (i * 100 + j) * 4);
  assert.equal(detectRed(a, 100, 100).length, 1);
  assert.equal(detectRed(new Uint8ClampedArray(40000), 100, 100).length, 0);
});
test("原题可反查课件", () => {
  const docs = demo().courses[0].docs;
  assert.equal(search(docs, "归约 栈顶 GOTO", docs[0].id)[0].doc, docs[1].id);
});
