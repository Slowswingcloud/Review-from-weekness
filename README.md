# 拾疑 · Review from Weekness

面向个人的中文复习工作台。读课件时圈住没懂的一步，做题时追问，考前从记录跳回原题，再按考法查漏补缺。

技术栈为 TypeScript、React、Vite、Express、PDF.js、Tesseract.js 和 OpenAI SDK。默认只在本机运行。工程结构、数据流与统计口径见 [架构说明](docs/architecture.md)。

## 快速开始

建议使用 Node.js 24 LTS，最低版本 22.13。安装时需要访问 npm，安装后本地阅读和笔记无需模型密钥。

~~~bash
git clone https://github.com/Slowswingcloud/Review-from-weekness.git
cd Review-from-weekness
npm ci
npm start
~~~

打开 [http://127.0.0.1:3210](http://127.0.0.1:3210)。保持终端运行，按 Ctrl+C 停止。首次进入提供独立的编译原理演示课程，题目和数字仅用于演示。点击课程旁的加号创建自己的课程。

### 接入 DeepSeek

在项目根目录复制 .env.example 为 .env。Windows PowerShell 可运行以下命令。

~~~powershell
Copy-Item .env.example .env
notepad .env
~~~

在 .env 中填写本人的 DEEPSEEK_API_KEY，按需更改 DEEPSEEK_MODEL、DEEPSEEK_BASE_URL 与 PORT。保存后重启服务并刷新页面。请勿提交密钥或将接口地址指向不受信任的主机。

默认通过 OpenAI SDK 的 Chat Completions 访问 DeepSeek。参考 [官方接入指引](https://api-docs.deepseek.com/zh-cn/) 和 [JSON 输出](https://api-docs.deepseek.com/zh-cn/guides/json_mode)。符合相同请求与结构化输出格式的服务可用环境变量替换。

## 用一份课件和一份试卷体验

1. 在「阅读刷题」导入资料，文件选择支持多选和文件夹。自动识别基于名称，在「考点」可更正类型。试卷应归类为期末或小测。
2. 在「考点」里先整理课件，再整理试卷。可直接手动填，也可使用「AI 整理 → 整门课」。标明章节、知识点，试卷还要填考法和小问。AI 批量模式跳过已整理页，本页模式允许补充。请核对章节同义词、题号、跨页题。
3. 看不懂时选中文字或画框，按 W。用 X 标错，Q 提问，R 回顾本页最后一条记录。方向键翻页，Ctrl+Z 删除本页最新记录。快捷键在输入框内停用。画框、高亮、画笔先记重点，红叉直接记做错。
4. 在「问答」选小问，提问可使用“这一步为什么”“只给提示”“条件改成……”。相关资料按钮预览原页。PDF 可切换文字视图。粘贴截图会先保存到记录，也可本机 OCR 后加入提问。贴图显示在记录中。
5. 「薄弱点回顾」可以整理问答、编辑或确认记录。对同章同名知识点进行分组，改名可合并或拆分。回顾只影响选中范围，同一页重复做题可按「重新尝试」独立计数。
6. 「考法与练习」选择试卷范围、章节与模式，勾选目标或直接覆盖全部筛选结果。支持额外组卷要求、作答、自评和导出 Markdown 空白卷及答案卷。题目与解析保存在历史练习中。

## 资料格式与限制

| 资料 | 处理方式 |
| --- | --- |
| PDF | PDF.js 原页、文本、部分原生批注。扫描页可运行本地中英文 OCR |
| PPTX、DOCX | 默认读取常见 OOXML 文字和嵌入图片。演示文稿按幻灯片编号，Word 按段落与显式分页分段。复杂公式、表格、母版及排版可能缺失 |
| PPT、DOC | 需要安装 LibreOffice，通过独立进程转换 PDF |
| PNG、JPG、WEBP | 单页浏览，OCR 和红色笔迹检测 |
| TXT、MD | 按纯文本阅读，可用单独一行的三条短横线分隔页面 |

需要保留 Office 版式时，可选「按原版式转 PDF」。安装 LibreOffice 并让 soffice 在 PATH 中可用，或在 .env 中设置 SOFFICE_PATH 为 soffice.exe 的完整路径。也可自行用原软件另存为 PDF。只导入可信文档。

**识别边界**　已压平的红色笔迹可在「考点」中扫描，颜色连通区域仅生成候选。OCR 对公式、手写和箭头可能失真。AI 当前使用文本上下文，重要图形应补充文字说明。提取结果以原文为准。系统不承诺未上传试卷的考点覆盖、答案正确性或自动识别所有个人困惑。

## 保存与隐私

- 本机文件保存在 data/files，课程快照为 data/library.json。不要把 data 目录提交到 Git。单文件上限 100 MB，整库 JSON 请求上限 64 MB，适合单用户中小型课程。
- 等待顶栏显示已保存，再关闭页面。设置支持完整 ZIP 备份与恢复。恢复会替换全部课程，请先备份。删除资料后可在设置中清理无引用的文件。
- 密钥只在服务端使用。AI 调用需要会话确认，按任务发送选区、当前页、邻页、相关资料片段、近期问答或批量整理的文字。注意第三方处理及费用。关闭 AI 不影响本地阅读、搜索、人工标记和统计。
- 只监听本机地址，不提供公网认证、多用户隔离或云同步。请勿通过反向代理开放到外网。

## 开发和测试

~~~bash
npm run dev
npm run build
npm test
npm run test:e2e
~~~

开发与生产默认使用相同端口，不能同时启动。浏览器测试要求先构建，默认使用本机 Microsoft Edge，可通过 BROWSER_CHANNEL 选择已安装的 Chrome。测试使用独立端口、模拟模型与 test-results 下的隔离数据，不消耗真实 API 额度。

npm start 会先执行类型检查和构建，开发时请安装 devDependencies。Windows 如限制 npm.ps1，可将命令中的 npm 换成 npm.cmd。
