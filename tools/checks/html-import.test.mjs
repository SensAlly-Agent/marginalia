// Web content into Markdown into blocks, in real Chrome (it needs DOMParser).
import { openApp } from "./page.mjs";
import { check, eq, done } from "./harness.mjs";

const p = await openApp();
const toBlocks = async (html, opts = {}) =>
  p.app(`(() => { const r = htmlToMarkdown(${JSON.stringify(html)}, ${JSON.stringify(opts)}); const a = parseText(r.markdown); return { md: r.markdown, meta: [r.title, r.author, r.site], title: a.title, blocks: a.blocks.map(b => ({ t: b.type, s: b.runs.map(x => x.text).join(""), runs: b.runs, src: b.src, rows: b.rows, ordered: b.ordered })) }; })()`);

// 1. A selection copied from a page in Chrome: styled spans, a heading, a list, a quotation.
{
  const r = await toBlocks(`<meta charset='utf-8'><h2 style="margin:0">Why read slowly</h2>
    <p style="color:#222">Reading is <b>not</b> a race. As <a href="https://example.com/thoreau?x=1">Thoreau</a> wrote, books must be read <i>deliberately</i>.</p>
    <ul><li>First point, with <code>code_here</code></li><li>Second <strong>point</strong><ul><li>Nested item</li></ul></li></ul>
    <ol><li>Step one</li><li>Step two</li></ol>
    <blockquote><p>To read well is a noble exercise.</p><p>It requires a training.</p></blockquote>
    <p>Prices: 3 * 4 = 12 and snake_case_name stay literal. A line<br>broken in two.</p>`);
  eq(
    "types",
    r.blocks.map((b) => b.t),
    ["h2", "p", "li", "li", "li", "li", "li", "quote", "quote", "p", "p"]
  );
  eq("marks", r.blocks[1].runs, [{ text: "Reading is " }, { text: "not", strong: true }, { text: " a race. As " }, { text: "Thoreau", href: "https://example.com/thoreau?x=1" }, { text: " wrote, books must be read " }, { text: "deliberately", em: true }, { text: "." }]);
  eq("code in list", r.blocks[2].runs, [{ text: "First point, with " }, { text: "code_here", code: true }]);
  eq("nested list flattened", r.blocks[4].s, "Nested item");
  eq("ordered", [r.blocks[5].ordered, r.blocks[6].s], [true, "Step two"]);
  eq("quote paragraphs", [r.blocks[7].s, r.blocks[8].s], ["To read well is a noble exercise.", "It requires a training."]);
  eq("literal symbols survive", r.blocks[9].s, "Prices: 3 * 4 = 12 and snake_case_name stay literal. A line");
  eq("br ends a paragraph", r.blocks[10].s, "broken in two.");
}

// 2. Google Docs wraps everything in <b style="font-weight:normal">; that is not bold.
{
  const r = await toBlocks(`<b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:400">Plain text here, </span><span style="font-weight:700">truly bold</span><span style="font-weight:400;font-style:italic"> and italic.</span></p></b>`);
  // The space between the two spans stays outside the emphasis, where it belongs.
  eq("docs marks", r.blocks[0].runs, [{ text: "Plain text here, " }, { text: "truly bold", strong: true }, { text: " " }, { text: "and italic.", em: true }]);
}

// 3. Chinese: sections and spans the way a public-account article is built, with a picture.
{
  const r = await toBlocks(`<section><section><p><span style="font-size:15px">读书足以怡情，足以傅彩，足以长才。</span></p><p><span>其怡情也，最见于独处幽居之时；</span><strong>其傅彩也</strong><span>，最见于高谈阔论之中。</span></p>
    <p><img data-src="https://mmbiz.example.com/pic.jpg" width="600" alt="书桌"></p><section><span>没有段落标签的一行文字，也应当成为一段。</span></section></section></section>`);
  eq(
    "zh types",
    r.blocks.map((b) => b.t),
    ["p", "p", "figure", "p"]
  );
  eq("zh strong", r.blocks[1].runs, [{ text: "其怡情也，最见于独处幽居之时；" }, { text: "其傅彩也", strong: true }, { text: "，最见于高谈阔论之中。" }]);
  eq("zh figure", r.blocks[2].src, "https://mmbiz.example.com/pic.jpg");
}

// 4. A data table, a code block, and things that must never come through.
{
  const r = await toBlocks(`<table><tr><th>Model</th><th>Score</th></tr><tr><td>A*</td><td>89.8%</td></tr><tr><td>B</td><td>92.3%</td></tr></table>
    <pre><code class="language-js">const a = 1;\n\nif (a &lt; 2) { run(); }</code></pre>
    <script>alert(1)</script><p onclick="alert(2)">Safe <a href="javascript:alert(3)">link text</a> stays as text.</p><img src="x" onerror="alert(4)">`);
  eq("table", r.blocks[0].rows, [["Model", "Score"], ["A*", "89.8%"], ["B", "92.3%"]]);
  eq("code", [r.blocks[1].t, r.blocks[1].s], ["pre", "const a = 1;\n\nif (a < 2) { run(); }"]);
  eq("no script, no js link", [r.blocks.length, r.blocks[2].s, r.blocks[2].runs.some((x) => x.href)], [3, "Safe link text stays as text.", false]);
}

// 5. A whole saved page: the article is found, the chrome around it is left behind.
{
  const page = `<!doctype html><html><head><title>How Ink Works | The Daily Paper</title><meta property="og:title" content="How Ink Works"><meta name="author" content="A. Writer"><meta property="og:site_name" content="The Daily Paper"></head>
    <body><nav><a href="/">Home</a><a href="/news">News</a></nav><header><div class="site-menu"><p>Subscribe to our newsletter for more stories like this one every single week.</p></div></header>
    <div class="layout"><aside class="sidebar"><p>Related: another story that you might also like to read after this one.</p></aside>
    <div class="post-content"><h1>How Ink Works</h1><p>Ink is a liquid that carries pigment, and for most of history it was made from soot, water and glue.</p><p>The oldest inks we know of, from China and Egypt, are more than four thousand years old, and many are still black today.</p><h2>Carbon and iron</h2><p>Carbon inks sit on the surface of the page; iron gall inks bite into it, which is why old letters sometimes fall apart.</p></div></div>
    <footer><p>Copyright 2026 The Daily Paper. All rights reserved, and so on and so forth.</p></footer></body></html>`;
  const r = await toBlocks(page, { whole: true });
  eq("page meta", r.meta, ["How Ink Works", "A. Writer", "The Daily Paper"]);
  eq("page title taken once", [r.title, r.blocks.map((b) => b.t)], ["How Ink Works", ["p", "p", "h2", "p"]]);
  check("chrome left out", !/Subscribe|Related|Copyright|Home/.test(r.md), r.md);
}

// 6. clipboardToText prefers structure, falls back to plain text when HTML is just styling.
{
  const a = await p.app(`clipboardToText('<span style="color:red">just one styled run</span>', 'just one styled run')`);
  eq("no structure → plain", a, "just one styled run");
  const b = await p.app(`clipboardToText('<h1>Title</h1><p>Body text of the piece.</p>', 'Title\\nBody text of the piece.')`);
  eq("structure → markdown", b, "# Title\n\nBody text of the piece.");
}

check("no script errors", p.errors.length === 0, p.errors);
await p.close();
done("html import");
