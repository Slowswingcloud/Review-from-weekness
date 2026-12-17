import { empty, uid, type Doc, type Fact, type Library } from "./model";
export function demo(): Library {
  const c = empty("编译原理 · 示例");
  const docs: Doc[] = [];
  const f = (
    topic: string,
    method = "",
    question = "",
    chapter = "第 4 章 语法分析",
  ): Fact => ({ topic, method, chapter, question });
  const add = (name: string, kind: Doc["kind"], pages: [string, Fact[]][]) => {
    const d = {
      id: uid(),
      file: "",
      hash: uid(),
      name,
      kind,
      format: "示例",
      pages: pages.map(([text, facts]) => ({ text, facts, indexed: true })),
    };
    docs.push(d);
    return d.id;
  };
  const t = "SLR 归约",
    n = "有限自动机",
    l = "第 2 章 词法分析";
  const a = add("期末卷甲 · 语法分析", "期末", [
    [
      "四、SLR 分析过程     （12 分）\n\n已知 T → e，其中 e 为终结符。分析表给出 GOTO(5, T) = 6。读入 e 后，当前状态栈为 # 0 2 5 3，符号栈为 # l i e。\n\n（1）按 T → e 归约，填写第 5 步。\n\n步骤       状态栈                  符号栈\n  4          # 0 2 5 3                # l i e\n  5          __________           ________\n\n（2）若改用 R → ε 归约，说明两个栈分别弹出多少项。",
      [f(t, "填写分析栈", "（1）"), f(t, "空产生式归约", "（2）")],
    ],
    [
      "五、正规语言     （10 分）\n\n已知正则表达式 (01)*1*0(0|1)。\n\n（1）构造与之等价的右线性文法。\n\n（2）构造接受同一语言的 DFA。",
      [
        f(n, "正则式转右线性文法", "（1）", l),
        f(n, "正则式转 DFA", "（2）", l),
      ],
    ],
  ]);
  const b = add("第 4 章 · 语法分析", "课件", [
    [
      "LR 分析器的归约操作\n\n当 ACTION[s, a] = r 时，按对应的产生式 A → β 归约。\n\n① 状态栈和符号栈各弹出 |β| 项。\n\n② 读取新的栈顶状态 s′，无须移动输入指针。\n\n③ 符号栈压入 A，状态栈压入 GOTO[s′, A]。\n\n特别地，β = ε 时，两个栈都不弹出元素。",
      [f(t)],
    ],
    [
      "SLR 冲突判断\n\n归约项目 A → α · 只在 FOLLOW(A) 中的符号上填写归约动作。若同一表格单元仍含多个动作，则存在冲突。",
      [f("SLR 冲突判断")],
    ],
  ]);
  add("第 2 章 · 词法分析", "课件", [
    [
      "有限自动机\n\n确定化时，从初态的 ε 闭包开始。对当前子集中的状态，先合并读入同一符号后可达的状态，再求 ε 闭包。\n\n正则式、正则文法和有限自动机可以描述同一类语言。",
      [f(n, "", "", l)],
    ],
  ]);
  add("小测乙 · 词法分析", "小测", [
    [
      "一、有限自动机\n\n构造识别含有子串 01 的二进制串的 DFA。",
      [f(n, "正则式转 DFA", "一", l)],
    ],
  ]);
  c.docs = docs;
  c.place = { doc: a, p: 0 };
  c.marks = [
    {
      id: uid(),
      doc: b,
      p: 0,
      topic: t,
      chapter: f(t).chapter,
      note: "归约后应该用哪个栈顶查 GOTO？",
      quote: "读取新的栈顶状态",
      flag: "不会",
      time: Date.now(),
      done: 0,
      round: "sample",
    },
  ];
  return { active: c.id, courses: [c] };
}
