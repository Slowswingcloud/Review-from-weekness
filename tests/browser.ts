import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import { once } from "node:events";
import JSZip from "jszip";
import { resolve } from "node:path";
const temp = "test-results/" + Date.now();
mkdirSync(temp, { recursive: true });
const api = createServer(async (req, res) => {
  let data = "";
  req.setEncoding("utf8");
  for await (const c of req) data += c;
  const body = JSON.parse(data),
    input = JSON.parse(body.messages[1].content);
  const text = input.targets
    ? JSON.stringify({
        tasks: input.targets.map((x: { key: string }) => ({
          prompt: "模拟练习题 " + x.key,
          answer: "模拟解析",
          targets: [x.key],
        })),
      })
    : input.pages
      ? JSON.stringify({
          pages: input.pages.map((x: { index: number }) => ({
            index: x.index,
            facts: [
              {
                chapter: "测试章节",
                topic: "测试知识点",
                method: "测试考法",
                question: "1",
              },
            ],
          })),
        })
      : input.chats
        ? JSON.stringify({
            suggestions: [
              {
                index: 0,
                chapter: "测试章节",
                topic: "测试疑问",
                note: "待确认",
              },
            ],
          })
        : "测试回答，GOTO 查询栈顶状态";
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ choices: [{ message: { content: text } }] }));
});
api.listen(0, "127.0.0.1");
await once(api, "listening");
const addr = api.address();
if (!addr || typeof addr === "string") throw Error();
const port = 35000 + Math.floor(Math.random() * 10000);
const base = "http://127.0.0.1:" + port;
const srv = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
  windowsHide: true,
  env: {
    ...process.env,
    PORT: String(port),
    REVIEW_DATA: resolve(temp),
    DEEPSEEK_API_KEY: "test",
    DEEPSEEK_BASE_URL: "http://127.0.0.1:" + addr.port,
  },
});
srv.stderr.pipe(process.stderr);
let browser;
try {
  await Promise.race([
    once(srv.stdout, "data"),
    once(srv, "exit").then(() => {
      throw Error("server stopped");
    }),
  ]);
  const invalid = await fetch(base + "/api/state", {
    method: "PUT",
    headers: { Origin: "https://invalid.test", "X-Study": "1" },
  });
  assert.equal(invalid.status, 403);
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
  });
  page.setDefaultTimeout(9000);
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    console.error("page error", e.message);
    errors.push(e.message);
  });
  page.on("dialog", (d) => {
    console.log(d.message());
    void d.accept(d.type() === "prompt" ? "临时课程" : undefined);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) console.log("response", r.status(), r.url());
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  const click = (s: string) =>
    page.getByRole("button", { name: s }).first().click();
  const wait = (s: string) => page.getByText(s).first().waitFor();
  const shot = (name: string) =>
    page.screenshot({ path: "test-results/" + name + ".png" });
  await page.goto(base);
  await wait("已保存至本机");
  await shot("reader");
  await click("记不会");
  await click("解释这里");
  await wait("测试回答");
  await wait("已保存至本机");
  await page.reload();
  await click("薄弱点回顾");
  await wait("不会 2 次");
  await click("整理问答");
  await wait("测试疑问");
  await click("全部标为已回顾");
  await wait("0 条待回顾");
  await shot("review");
  await click("考法与练习");
  await shot("practice");
  await click("生成练习");
  await wait("专项练习");
  await page.locator("textarea").first().fill("独立解答");
  await click("查看参考答案");
  await wait("模拟解析");
  await click("做错");
  await click("返回考法清单");
  await click("阅读刷题");
  const fixture = await browser.newPage();
  await fixture.setContent('<body style="font:70px Arial">ALPHA 12345</body>');
  const png = await fixture.screenshot({
    clip: { x: 0, y: 0, width: 560, height: 120 },
  });
  const pdf = await fixture.pdf();
  const imp = async (name: string, buffer: Buffer) => {
    await click("导入资料");
    await page
      .locator("dialog input[type=file]")
      .first()
      .setInputFiles({ name, buffer, mimeType: "application/octet-stream" });
    await page.locator(".docname").filter({ hasText: name }).waitFor();
  };
  await imp("example.pdf", pdf);
  await page.waitForFunction(
    () => document.querySelector("canvas")?.width! > 300,
  );
  const box = await page.locator("canvas").boundingBox();
  assert.ok(box);
  await click("框选");
  await page.mouse.move(box.x + 20, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x + 260, box.y + 90, { steps: 5 });
  await page.mouse.up();
  await page.locator(".overlay rect").waitFor();
  await click("考点");
  await click("AI 整理");
  await page.locator('input[value="测试知识点"]').waitFor();
  await imp("scan.png", png);
  await click("OCR");
  await page
    .locator(".quote")
    .filter({ hasText: /ALPHA/i })
    .waitFor({ timeout: 60000 });
  for (const ext of ["docx", "pptx"]) {
    const z = new JSZip();
    z.file(
      ext === "docx" ? "word/document.xml" : "ppt/slides/slide1.xml",
      '<root xmlns:a="test"><a:p><a:t>示例文字' + ext + "</a:t></a:p></root>",
    );
    await imp("example." + ext, await z.generateAsync({ type: "nodebuffer" }));
    await wait("示例文字" + ext);
  }
  await wait("已保存至本机");
  await click("设置与备份");
  const zip = page.waitForEvent("download");
  await click("全部备份");
  const backup = await zip;
  await backup.saveAs(temp + "/backup.zip");
  await page.locator('header button[aria-label="新建课程"]').click();
  await wait("从一份课件或试卷开始");
  await click("设置与备份");
  await page
    .locator('dialog input[accept=".zip"]')
    .setInputFiles(temp + "/backup.zip");
  await wait("已保存至本机");
  await page.locator(".job").waitFor({ state: "hidden" });
  await page.locator(".docname").filter({ hasText: "example.pptx" }).waitFor();
  await wait("已保存至本机");
  const { version, library } = await (await fetch(base + "/api/state")).json();
  assert.equal(
    (
      await fetch(base + "/api/state", {
        method: "PUT",
        headers: { "X-Study": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ version: version - 1, library }),
      })
    ).status,
    409,
  );
  assert.equal(
    (await fetch(base + "/api/file/" + library.courses[0].docs.at(-1).file))
      .status,
    200,
  );
  await page.setViewportSize({ width: 390, height: 845 });
  await shot("mobile");
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= 390));
  assert.deepEqual(errors, []);
  console.log("Browser workflows passed");
} finally {
  await browser?.close();
  srv.kill();
  api.closeAllConnections();
  api.close();
}
