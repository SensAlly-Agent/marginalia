# 眉批 Marginalia

一个伴读工具，整个产品是**一个 HTML 文件**。读文章时选中任意一句话直接提问，回答写在页边，并指回它所依据的段落。

**[打开眉批](https://sensally-agent.github.io/marginalia/)** · [下载这个文件](https://github.com/SensAlly-Agent/marginalia/releases/latest/download/Marginalia.html) · [English](README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/cover-dark.webp">
  <img src="media/cover-light.webp" alt="眉批首页：标题、放大镜下展开的书页，以及书架。">
</picture>

不需要服务器、账号或安装。文章、批注和高亮都存在你自己的浏览器里。模型用你自己的密钥：DeepSeek、OpenAI、Claude，或任何兼容 OpenAI 接口的地址。请求从页面直接发往你选的那家服务，不经过任何中转。

## 能做什么

- **回答写在页边。** 选中一句话直接打字，或点一个现成的问题：解释、释义、说简单点、核查、文内关联、反方。回答在段落旁边逐字写出，用 ¶ 标记指回原文段落，悬停可预览、点击可跳转，还可以接着追问。
- **需要时联网搜索。** 核查会搜索网页，并在回答下方列出来源。DeepSeek、OpenAI、Claude 三家都可用。
- **边读边译。** 开启后，不是你所选语言的段落，读到哪里，译文就出现在哪一段的下方；快速滚过的不译。每次请求都带上书名、作者、所在章节、前后段落和已有的译文，让人名和术语前后一致。译过的段落存在本机，不会再花第二次钱。
- **先看要点。** 两句话的要旨、支撑它的核心论点、需要留意的地方，以及一张章节地图。
- **高亮和自己的笔记。** 四种颜色，高亮旁可以写自己的话；笔记本按阅读顺序列出全部内容。笔记可导出为 Markdown，整个书库可导出为一个备份文件。
- **自动归类的书架。** 新文章会在后台自动分到主题并打上标签。
- **任何文本都能读。** 直接粘贴，或把 `.txt`、`.md`、`.html` 文件拖进窗口。内置三篇公有领域的文章供试读。
- **中文和英文界面**，回答语言可以单独设置。支持浅色和深色。

![阅读页：第一段旁边展开着一条带段落引用的批注，一处高亮旁有读者自己的笔记，下面是一条收起的批注。](media/reader.webp)

![深色主题下的边读边译：英文段落下方是中文译文。](media/translate.webp)

截图里的批注和译文是通过测试用的模拟服务回放的示例文字，不是真实模型的输出。

## 怎么用

1. 用 Chrome 打开[这个页面](https://sensally-agent.github.io/marginalia/)，或者下载 [Marginalia.html](https://github.com/SensAlly-Agent/marginalia/releases/latest/download/Marginalia.html) 后双击打开。两者是同一个文件。
2. 点右上角「连接模型」，选一家服务，填入自己的密钥。
3. 点「先读一篇示例」，或按 <kbd>⌘V</kbd> / <kbd>Ctrl V</kbd> 粘贴一篇自己的文章。
4. 选中文字，直接打字提问。

| 按键 | 阅读页里的作用 |
| --- | --- |
| *直接打字* | 选中文字后开始提问 |
| <kbd>/</kbd> | 就全文提问 |
| <kbd>B</kbd> | 全文简报 |
| <kbd>N</kbd> | 笔记本 |
| <kbd>T</kbd> | 开关边读边译 |
| <kbd>[</kbd> <kbd>]</kbd> | 上一条、下一条批注 |
| <kbd>?</kbd> | 全部快捷键 |

## 数据和密钥

- 你的内容由浏览器保存，并且跟着打开的地址走。所以在线页面和下载到本地的文件各有一份书库。要在两者之间、或换一台电脑时迁移，先在设置里导出备份，再到另一边导入。清除浏览器数据会一并清掉这里的内容。
- 密钥保存在同一个地方，只会发给它所属的那家服务。关掉「记住密钥」后，它只保留到这个标签页关闭为止。
- 每次提问的费用记在你自己的服务账户上。边读边译和问答用的是同一个模型，长文开着翻译读下来请求次数不少，介意费用可以选便宜的模型。

## 怎么做的

- **一个文件，没有依赖。** 约 1.4 万行原生 JavaScript 和 CSS，分在 37 个源文件里，由一个一百行的构建脚本拼成一个 720 KB 的页面。没有框架、打包器或第三方包。
- **批注不会错位。** 批注记的是"哪一段的第几个字"，而不是页面上的节点。高亮和下划线画在文字后面的一层上，正文本身从不被切开。
- **三家服务，一种事件流。** DeepSeek、OpenAI、Claude 的流式输出、联网搜索和用量各有各的协议，这里统一成同一组事件，上层不需要知道是哪一家在回答。
- **追问天然便宜。** 请求里文章永远放在最前面且不变，所以第一次提问之后，每次提问都从服务端缓存读取文章。
- **WebGPU 绘制的封面。** 印着真实文字的弯曲书页、Blender 渲染的摄影棚灯光、带折射的放大镜，以及阴影、景深和辉光。不支持 WebGPU 的浏览器显示一张静态图，系统开启「减少动态效果」时只画一帧。
- **在真实浏览器里检查。** 一个很小的 Chrome DevTools 协议驱动（不依赖 Puppeteer）打开构建好的文件并操作它。330 多项检查覆盖文本解析、存储、模型服务层、选区定位、阅读页、翻译、封面和在线页面。

## 构建和检查

需要 Node 22 或更新版本，没有其他依赖。

```bash
node tools/build.mjs --strict
```

不需要浏览器的检查：

```bash
node tools/checks/article.test.mjs
```

```bash
node tools/checks/translate.test.mjs
```

需要本机装有 Chrome 的检查（Chrome 不在默认位置时设置环境变量 `CHROME`）：

```bash
node tools/checks/reader.e2e.mjs
```

`tools/checks` 里的其他文件用法相同。名字以 `.live.mjs` 结尾的三个会用环境变量 `DEEPSEEK_API_KEY`、`OPENAI_API_KEY`、`ANTHROPIC_API_KEY` 里的密钥请求真实服务，**会产生少量费用**；其余的都用模拟服务，不花钱。

```
src/
  index.html  boot.js   页面骨架；首帧之前先定好主题、语言、字号
  css/                  设计变量、基础样式、组件、首页、阅读页、封面
  js/                   每个文件一块功能，文件头有说明
  content/              三篇内置示例
tools/
  build.mjs             把 src 拼成 dist/Marginalia.html
  cdp.mjs               驱动 Chrome 做检查
  checks/               检查脚本
  blender/              给封面打光的摄影棚
  make-*.mjs            生成示例、封面素材、静态图和本页的截图
```

推送到 `main` 后会自动构建、运行不需要浏览器的检查，并发布在线页面。

## 改名

产品名出现在三处：`src/js/util.js` 里的 `APP`、`src/js/app.js` 里的 `app.name`、`src/index.html` 的 `<title>`。

## 已知限制

在 macOS 的 Chrome 上开发和测试。其他基于 Chromium 的浏览器应当可用，Safari 和 Firefox 没有测试过。PDF、按网址导入、朗读和多设备同步是有意不做的。

问答和翻译都用各家服务在应用里的默认模型实测过，Claude 另外测了 Sonnet 和 Haiku。Haiku 固定使用中等思考力度（medium）：实测这一档能守住翻译的全部细则，低档守不住，最高档则每次回答要等几分钟。它还剩一个毛病：联网搜索之后，偶尔会把网页里的外文原句直接贴进批注。

## 来源

"选中一句话提问、回答写在页边并附引用"这个思路来自 [Nutlope/gloss](https://github.com/Nutlope/gloss)（一个需要服务器的 Next.js 应用）。眉批是在研究过 gloss 之后另行实现的，做成了不需要服务器的单个文件。它沿用了 gloss 选的三篇示例文章和一部分用词（源码里批注仍叫 gloss）；代码是自己的。

三篇示例是公有领域文本，取自 Project Gutenberg：叔本华《论独立思考》、赫胥黎《论一支粉笔》、梭罗《瓦尔登湖·阅读》。封面书页上的中文出自《荀子·劝学》。
