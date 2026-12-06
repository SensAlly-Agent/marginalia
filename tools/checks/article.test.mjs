import { load, check, eq, done } from "./harness.mjs";

const { run } = load(["util.js", "article.js"]);
const parse = (s, o) => run(`parseText(${JSON.stringify(s)}, ${JSON.stringify(o || {})})`);
const texts = (r) => r.blocks.map((b) => `${b.type}:${b.runs.map((x) => x.text).join("")}`);

// 1. Markdown with a title, hard-wrapped paragraphs separated by blank lines.
{
  const r = parse(`# The Bitter Lesson

The biggest lesson that can be read from 70 years of AI research is that
general methods that leverage computation are ultimately the most
effective, and by a large margin. The ultimate reason for this is Moore's
law, or rather its generalization of continued exponentially falling cost.

Most AI research has been conducted as if the computation available to
the agent were constant (in which case leveraging human knowledge would
be one of the only ways to improve performance).`);
  eq("md title", r.title, "The Bitter Lesson");
  eq("md paragraphs", r.blocks.length, 2);
  check("wrapped lines joined with spaces", texts(r)[0].includes("research is that general methods") && texts(r)[0].includes("Moore’s law"), texts(r)[0]);
  eq("script latin", r.stats.script, "latin");
}

// 2. Chinese, one paragraph per line, full-width indents, a short first line as the title.
{
  const r = parse(`论读书
　　读书足以怡情，足以傅彩，足以长才。其怡情也，最见于独处幽居之时；其傅彩也，最见于高谈阔论之中；其长才也，最见于处世判事之际。
　　练达之士虽能分别处理细事或一一判别枝节，然纵观统筹、全局策划，则舍好学深思者莫属。
　　读书费时过多易惰，文采藻饰太盛则矫，全凭条文断事乃学究故态。`);
  eq("zh title", r.title, "论读书");
  eq("zh paragraphs", r.blocks.length, 3);
  check("indent stripped", texts(r)[0].startsWith("p:读书足以怡情"), texts(r)[0]);
  eq("script cjk", r.stats.script, "cjk");
  check("cjk count", r.stats.cjk > 100 && r.stats.words === 0, r.stats);
}

// 3. Chinese hard-wrapped (rare, but e-mail does it): joined without spaces.
{
  const r = parse(`这是一段被硬换行切开的中文文字每一行差不多一样长短而且
行尾并没有句号所以它们应该被接回同一个段落里面去不留空格
这样读起来才是连贯的一整段而不是被拆成很多个碎片的样子的
最后一行可以短一些。

第二段从这里开始它也是被硬换行切开的中文文字每一行差不多
一样长短而且行尾并没有句号所以应该被接回去。`);
  eq("zh wrapped paragraphs", r.blocks.length, 2);
  check("no space inserted between Han", !/[一-鿿] [一-鿿]/.test(texts(r)[0]), texts(r)[0]);
}

// 4. Structure: list, quote, code with a blank line inside, table, image, rule.
{
  const r = parse(`Notes on a method

Three things matter:

- First, the **data**.
- Second, the *model*,
  which continues on the next line.
1. And an ordered one.

> A quotation that runs
> over two lines.

\`\`\`js
const a = 1;

const b = 2;
\`\`\`

---

| Name | Score |
| --- | --- |
| A | 89.8% |
| B | 92.3% |

![A chart](https://example.com/chart.png "Figure 1. Scores")

The end.`);
  eq("structure title", r.title, "Notes on a method");
  eq(
    "structure types",
    r.blocks.map((b) => b.type),
    ["p", "li", "li", "li", "quote", "pre", "table", "figure", "p"]
  );
  eq("li continuation", texts(r)[2], "li:Second, the model, which continues on the next line.");
  eq("ordered flag", r.blocks[3].ordered, true);
  eq("quote joined", texts(r)[4], "quote:A quotation that runs over two lines.");
  eq("code keeps blank line", r.blocks[5].runs[0].text, "const a = 1;\n\nconst b = 2;");
  eq("table rows", r.blocks[6].rows, [["Name", "Score"], ["A", "89.8%"], ["B", "92.3%"]]);
  eq("figure", [r.blocks[7].src, r.blocks[7].alt, r.blocks[7].runs[0].text], ["https://example.com/chart.png", "A chart", "Figure 1. Scores"]);
  eq("ids sequential", r.blocks.map((b) => b.id).join(","), "b1,b2,b3,b4,b5,b6,b7,b8,b9");
}

// 5. Inline marks.
{
  const runs = (s) => run(`inlineRuns(${JSON.stringify(s)})`);
  eq("strong+em nested", runs("a **bold and *both* here** z"), [{ text: "a " }, { text: "bold and ", strong: true }, { text: "both", strong: true, em: true }, { text: " here", strong: true }, { text: " z" }]);
  eq("snake_case is not emphasis", runs("call my_func_name now"), [{ text: "call my_func_name now" }]);
  eq("underscore em", runs("an _emphatic_ word"), [{ text: "an " }, { text: "emphatic", em: true }, { text: " word" }]);
  eq("code", runs("use `a*b*c` here"), [{ text: "use " }, { text: "a*b*c", code: true }, { text: " here" }]);
  eq("link with parens", runs("see [Lisp](https://en.wikipedia.org/wiki/Lisp_(programming_language)) ok"), [{ text: "see " }, { text: "Lisp", href: "https://en.wikipedia.org/wiki/Lisp_(programming_language)" }, { text: " ok" }]);
  eq("javascript: link is not a link", runs("[x](javascript:alert(1))").some((r) => r.href), false);
  eq("escapes", runs("2 \\* 3 \\* 4 and \\_x\\_"), [{ text: "2 * 3 * 4 and _x_" }]);
  eq("bare url", runs("at https://example.com/a?b=1, then"), [{ text: "at " }, { text: "https://example.com/a?b=1", href: "https://example.com/a?b=1" }, { text: ", then" }]);
  eq("cjk strong", runs("这是**重点**内容"), [{ text: "这是" }, { text: "重点", strong: true }, { text: "内容" }]);
  eq("stray asterisks", runs("5 * 3 = 15 and 2 * 2"), [{ text: "5 * 3 = 15 and 2 * 2" }]);
}

// 6. Lines of a web-copied article: one paragraph per line, no blank lines, long lines.
{
  const a = "The first paragraph of an article that was copied from a web page runs on one long line because the browser does not wrap it at all.";
  const b = "The second paragraph does the same, and so nothing here should be merged into the paragraph before it, however it ends";
  const r = parse(`A Web Article\n${a}\n${b}\n${a}`);
  eq("web copy title", r.title, "A Web Article");
  eq("web copy paragraphs", r.blocks.length, 3);
}

// 7. Shouting title is calmed; numbering skips headings and pictures.
{
  eq("tidyTitle", run(`tidyTitle("ON THE ORIGIN OF SPECIES BY MEANS OF NATURAL SELECTION")`), "On the Origin of Species by Means of Natural Selection");
  const ix = run(`(() => { const a = textToArticle("# T\\n\\n## One\\n\\npara one\\n\\n![x](https://e.com/i.png)\\n\\npara two\\n\\n- item"); const ix = indexArticle(a); return [...ix.numbers.entries()].map(([id,n]) => id+"="+n).join(" "); })()`);
  eq("numbering", ix, "b2=1 b4=2 b5=3");
}

// 8. A very long text is windowed around the reader's place.
{
  const res = run(`(() => {
    const blocks = Array.from({length: 4000}, (_, i) => ({ id: "b"+(i+1), type: "p", runs: [{ text: ("Paragraph "+(i+1)+" ").repeat(30) }] }));
    const ix = indexArticle({ title: "Long", blocks });
    const whole = docPayload(indexArticle({ title: "S", blocks: blocks.slice(0, 50) }));
    const win = docPayload(ix, "b2000");
    return { whole: [whole.partial || false, whole.paras.length], partial: win.partial, first: win.paras[0].n, last: win.paras[win.paras.length-1].n, tokens: win.tokens };
  })()`);
  eq("short text sent whole", res.whole, [false, 50]);
  check("long text windowed", res.partial === true && res.first < 2000 && res.last > 2000 && res.tokens <= 90000, res);
  check("window is centred", Math.abs(2000 - res.first - (res.last - 2000)) < 40, res);
}

// 9. Same text, same fingerprint; counts for mixed text.
{
  const r = run(`(() => { const a = textToArticle("Title here\\n\\nSome body text for the test."); const b = textToArticle("Title here\\n\\nSome   body text for the test."); return [a.fp === b.fp, a.id !== b.id, countText("AI 时代的 reading 习惯")]; })()`);
  eq("fingerprint and count", r, [true, true, { cjk: 5, words: 2 }]);
}

done("article");
