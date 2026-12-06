// Web content into Markdown, in the browser. Two uses: rich text on the clipboard (a selection
// copied from a page keeps its headings, lists, quotations, emphasis and links), and saved .html
// files dropped onto the page. The result goes into the same box as pasted text, so a reader
// sees what will be imported before it is, and there is one parser (article.js) for everything.
//
// The page is parsed inert (DOMParser): nothing in it runs, loads or is inserted into this page.

const HTML_SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "IFRAME", "FORM", "BUTTON", "NAV", "FOOTER", "VIDEO", "AUDIO", "CANVAS", "TEMPLATE", "INPUT", "SELECT", "TEXTAREA", "OBJECT", "EMBED", "LINK", "META", "HEAD", "DIALOG", "MENU"]);
const HTML_BLOCK = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI", "PRE", "DT", "DD", "DIV", "SECTION", "ARTICLE", "MAIN", "UL", "OL", "DL", "TABLE", "FIGURE", "FIGCAPTION", "HEADER", "ASIDE", "HR", "ADDRESS", "DETAILS", "SUMMARY", "TBODY", "THEAD", "TFOOT", "CAPTION", "TR", "TD", "TH", "CENTER"]);
const NOISE_NAME = /(^|[\s_-])(comment|share|social|related|sidebar|footer|foot|nav|menu|promo|advert|ads?|subscribe|newsletter|breadcrumb|cookie|popup|modal|toolbar|recommend|outbrain|taboola)([\s_-]|$)/i;

const collapse = (s) => (s || "").replace(/[ \t\r\n ]+/g, " ");

/** Protects text that would start a Markdown block (a heading, a list, a quotation) from being read as one. */
function guardLineStart(s) {
  return s.replace(/^(\s*)([#>+|]|-(?=\s))/, "$1\\$2").replace(/^(\s*\d{1,3})([.)])(?=\s)/, "$1\\$2");
}

function styleOf(el) {
  return (el.getAttribute && el.getAttribute("style")) || "";
}

/** Inline content of an element as Markdown. `breaks` collects paragraph breaks made by <br>. */
function inlineMarkdown(node, marks = {}) {
  let out = "";
  for (const child of node.childNodes) {
    if (child.nodeType === 3) {
      const text = collapse(child.nodeValue);
      if (text) out += wrapMarks(mdEscape(text), marks);
      continue;
    }
    if (child.nodeType !== 1) continue;
    const tag = child.tagName.toUpperCase();
    if (HTML_SKIP.has(tag) || tag === "IMG" || tag === "PICTURE") continue;
    if (tag === "BR") {
      out += "\n";
      continue;
    }
    // Footnote markers like [3] add nothing to read.
    if (tag === "SUP" && /^\[?\d{1,3}\]?$/.test((child.textContent || "").trim())) continue;
    const style = styleOf(child);
    const next = { ...marks };
    const bold = /font-weight\s*:\s*(bold|[6-9]00)/i.test(style);
    const notBold = /font-weight\s*:\s*(normal|[1-4]00)/i.test(style);
    if ((tag === "STRONG" || tag === "B" || bold) && !notBold) next.strong = true;
    if (tag === "EM" || tag === "I" || tag === "CITE" || /font-style\s*:\s*italic/i.test(style)) next.em = true;
    if (tag === "CODE" || tag === "KBD" || tag === "SAMP" || tag === "TT") {
      const code = (child.textContent || "").replace(/\s+/g, " ").trim();
      if (code) out += "`" + code.replace(/`/g, "ˋ") + "`";
      continue;
    }
    if (tag === "A") {
      const href = safeUrl(child.getAttribute("href") || "");
      const inner = inlineMarkdown(child, next).replace(/\n+/g, " ").trim();
      if (!inner) continue;
      // A link whose text is its own address is written bare.
      out += href && inner !== mdEscape(href) ? `[${inner}](${href.replace(/\s/g, "%20")})` : inner;
      continue;
    }
    out += inlineMarkdown(child, next);
  }
  return out;
}

/** Wraps a piece of text in emphasis marks, keeping surrounding spaces outside the marks. */
function wrapMarks(text, marks) {
  if (!marks.strong && !marks.em) return text;
  const m = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!m[2]) return text;
  const mark = marks.strong && marks.em ? "***" : marks.strong ? "**" : "*";
  return `${m[1]}${mark}${m[2]}${mark}${m[3]}`;
}

/** Adjacent pieces of the same emphasis, split across spans, read as one. */
function tidyInline(s) {
  return s
    .replace(/\*\*\*\*\*\*/g, "")
    .replace(/(?<!\*)\*\*\*\*(?!\*)/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/ {2,}/g, " ");
}

function imageMarkdown(img, caption) {
  const srcset = img.getAttribute("srcset") || img.getAttribute("data-srcset") || "";
  let best = "";
  let bestSize = -1;
  // A comma only separates candidates after a descriptor: image CDNs put commas inside addresses.
  for (const m of srcset.matchAll(/(\S+)\s+([\d.]+)[wx]\s*(?:,|$)/g)) {
    const size = parseFloat(m[2]);
    if (size > bestSize) {
      bestSize = size;
      best = m[1];
    }
  }
  const raw = best || [img.getAttribute("src"), img.getAttribute("data-src"), img.getAttribute("data-original")].find((s) => s && !s.startsWith("data:"));
  const src = safeUrl(raw || "");
  if (!src) return "";
  const w = Number(img.getAttribute("width"));
  const hgt = Number(img.getAttribute("height"));
  if ((w && w < 48) || (hgt && hgt < 48)) return "";
  const alt = collapse(img.getAttribute("alt") || "").trim().replace(/[\[\]]/g, "");
  const cap = (caption || "").replace(/"/g, "”").replace(/\n+/g, " ").trim();
  return `![${alt}](${src.replace(/\s/g, "%20").replace(/\)/g, "%29")}${cap ? ` "${cap}"` : ""})`;
}

/** A table that holds data becomes a Markdown table; one that holds the page together is walked instead. */
function tableMarkdown(table) {
  const rows = [];
  let head = false;
  for (const tr of table.querySelectorAll("tr")) {
    if (tr.closest("table") !== table) continue;
    const cells = [...tr.children].filter((c) => /^T[HD]$/i.test(c.tagName));
    if (!rows.length) head = cells.length > 0 && cells.every((c) => c.tagName.toUpperCase() === "TH");
    const row = cells
      .flatMap((c) => Array(Math.min(12, Math.max(1, Number(c.getAttribute("colspan")) || 1))).fill(mdEscape(collapse(c.textContent).trim()).replace(/\|/g, "\\|")))
      .slice(0, 12);
    if (row.some(Boolean)) rows.push(row);
    if (rows.length >= 80) break;
  }
  const width = rows.reduce((most, cells) => Math.max(most, cells.length), 0);
  if (rows.length < 2 || width < 2) return "";
  // A grid whose cells hold whole paragraphs is a page layout, not a table of data.
  const all = rows.flat();
  if (all.join("").length / all.length > 220) return "";
  const asLine = (cells) => `| ${cells.concat(new Array(width - cells.length).fill("")).join(" | ")} |`;
  const rule = `| ${new Array(width).fill("---").join(" | ")} |`;
  return [asLine(rows[0]), rule, ...rows.slice(1).map(asLine)].join("\n");
}

function hasBlockChild(el) {
  for (const c of el.children) {
    const tag = c.tagName.toUpperCase();
    if (HTML_BLOCK.has(tag) && tag !== "DIV" && tag !== "SECTION") return true;
    if ((tag === "DIV" || tag === "SECTION" || tag === "SPAN") && hasBlockChild(c)) return true;
    if (tag === "DIV" || tag === "SECTION") return true;
  }
  return false;
}

/** Walks a content root and returns Markdown blocks. */
function walkBlocks(root, { strict }) {
  const out = [];
  const emit = (s) => {
    const text = (s || "").trim();
    if (text) out.push(text);
  };
  /** Inline content, where a <br> ends a paragraph. */
  const paragraphs = (el, prefix = "") => {
    for (const part of tidyInline(inlineMarkdown(el)).split(/\n+/)) {
      const text = part.trim();
      if (text) emit(prefix ? `${prefix}${text}` : guardLineStart(text));
    }
  };
  const visit = (node, ctx) => {
    let loose = "";
    const flushLoose = () => {
      const text = tidyInline(loose).trim();
      loose = "";
      for (const part of text.split(/\n+/)) if (part.trim()) emit(ctx.quote ? `> ${part.trim()}` : guardLineStart(part.trim()));
    };
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        loose += mdEscape(collapse(child.nodeValue));
        continue;
      }
      if (child.nodeType !== 1) continue;
      const tag = child.tagName.toUpperCase();
      if (HTML_SKIP.has(tag)) continue;
      if (strict && (tag === "ASIDE" || NOISE_NAME.test(`${child.className || ""} ${child.id || ""}`)) && (child.textContent || "").length < 1500) continue;
      if (child.hasAttribute("hidden") || child.getAttribute("aria-hidden") === "true" || /display\s*:\s*none/i.test(styleOf(child))) continue;

      if (!HTML_BLOCK.has(tag) && tag !== "IMG" && tag !== "PICTURE") {
        // Inline content sitting directly in a container gathers into a paragraph.
        if (tag === "BR") loose += "\n";
        else {
          const wrap = document.createElement("span");
          wrap.appendChild(child.cloneNode(true));
          loose += inlineMarkdown(wrap);
          for (const img of child.querySelectorAll("img")) {
            flushLoose();
            emit(imageMarkdown(img));
          }
        }
        continue;
      }
      flushLoose();

      if (tag === "IMG") emit(imageMarkdown(child));
      else if (tag === "PICTURE") {
        const img = child.querySelector("img");
        if (img) emit(imageMarkdown(img));
      } else if (tag === "FIGURE") {
        const img = child.querySelector("img");
        const cap = child.querySelector("figcaption");
        if (img) emit(imageMarkdown(img, cap ? collapse(cap.textContent).trim() : ""));
        else visit(child, ctx);
      } else if (tag === "HR") continue;
      else if (/^H[1-6]$/.test(tag)) {
        const text = tidyInline(inlineMarkdown(child)).replace(/\n+/g, " ").replace(/\*+/g, "").trim();
        if (text) emit(`${tag === "H1" ? "#" : tag === "H2" ? "##" : "###"} ${text}`);
      } else if (tag === "PRE") {
        const code = (child.textContent || "").replace(/\s+$/, "");
        const lang = ((child.querySelector("code") || child).className.match(/language-([\w+-]+)/) || [])[1] || "";
        if (code.trim()) emit(`\`\`\`${lang}\n${code.replace(/```/g, "ˋˋˋ")}\n\`\`\``);
      } else if (tag === "TABLE") {
        const md = tableMarkdown(child);
        if (md) emit(md);
        else visit(child, ctx);
      } else if (tag === "BLOCKQUOTE") {
        if (hasBlockChild(child)) visit(child, { ...ctx, quote: true });
        else {
          const parts = tidyInline(inlineMarkdown(child))
            .split(/\n+/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (parts.length) emit(parts.map((s) => `> ${s}`).join("\n>\n"));
        }
      } else if (tag === "LI") {
        const ordered = child.parentElement && child.parentElement.tagName.toUpperCase() === "OL";
        const own = child.cloneNode(true);
        for (const nested of own.querySelectorAll("ul, ol")) nested.remove();
        const text = tidyInline(inlineMarkdown(own)).replace(/\n+/g, " ").trim();
        if (text) emit(`${ordered ? "1." : "-"} ${text}`);
        for (const nested of child.children) if (/^(UL|OL)$/i.test(nested.tagName)) visit(nested, ctx);
      } else if (tag === "P" || tag === "DT" || tag === "DD" || tag === "FIGCAPTION" || tag === "ADDRESS" || tag === "SUMMARY") {
        paragraphs(child, ctx.quote ? "> " : "");
        for (const img of child.querySelectorAll("img")) emit(imageMarkdown(img));
      } else if (hasBlockChild(child)) visit(child, ctx);
      else {
        // A div or section that holds only inline content is a paragraph.
        paragraphs(child, ctx.quote ? "> " : "");
        for (const img of child.querySelectorAll("img")) emit(imageMarkdown(img));
      }
    }
    flushLoose();
  };
  visit(root, { quote: false });
  // Consecutive list items and quotation lines belong together; everything else stands apart.
  let md = "";
  for (let i = 0; i < out.length; i++) {
    const cur = out[i];
    const prev = out[i - 1];
    const tight = prev && ((/^(-|1\.) /.test(prev) && /^(-|1\.) /.test(cur)) || false);
    md += (i === 0 ? "" : tight ? "\n" : "\n\n") + cur;
  }
  return md;
}

/** Finds the element that holds the article in a whole page: the one whose paragraphs carry the most text. */
function pickContentRoot(doc) {
  const scores = new Map();
  const add = (el, v) => el && el !== doc.documentElement && scores.set(el, (scores.get(el) || 0) + v);
  for (const p of doc.body.querySelectorAll("p, pre, blockquote, li")) {
    const text = collapse(p.textContent).trim();
    if (text.length < 25) continue;
    if (p.closest("nav, footer, aside, form, header nav")) continue;
    const v = 1 + (text.match(/[,，、。.]/g) || []).length * 0.4 + Math.min(text.length / 100, 3);
    add(p.parentElement, v);
    add(p.parentElement?.parentElement, v / 2);
    add(p.parentElement?.parentElement?.parentElement, v / 4);
  }
  let best = doc.body;
  let top = 0;
  for (const [el, v] of scores) {
    const name = `${el.className || ""} ${el.id || ""}`;
    const score = v * (NOISE_NAME.test(name) ? 0.25 : 1) * (/article|content|post|entry|story|body|main|rich_media/i.test(name) || /^(ARTICLE|MAIN)$/.test(el.tagName) ? 1.25 : 1);
    if (score > top) {
      top = score;
      best = el;
    }
  }
  // A declared article wins when it holds most of what the scoring found.
  const declared = doc.querySelector("article, main, [role=main], [itemprop=articleBody], #js_content");
  if (declared && declared.contains(best)) return best.textContent.length > declared.textContent.length * 0.55 ? best : declared;
  if (declared && collapse(declared.textContent).length > collapse(best.textContent).length * 0.8) return declared;
  return best;
}

/**
 * HTML to Markdown. `whole`: the input is a saved page (find the article, read its title and
 * byline); otherwise it is a fragment from the clipboard and everything in it is content.
 */
function htmlToMarkdown(html, { whole = false } = {}) {
  const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
  if (!doc.body) return { markdown: "", title: "", author: "", site: "", url: "" };
  const meta = (sel) => (doc.querySelector(sel)?.getAttribute("content") || "").trim();
  let title = "";
  let author = "";
  let site = "";
  let url = "";
  let root = doc.body;
  if (whole) {
    root = pickContentRoot(doc);
    const h1 = root.querySelector("h1") || doc.querySelector("h1");
    title = meta('meta[property="og:title"]') || collapse(h1?.textContent || "").trim() || (doc.title || "").replace(/\s+[|·–—-]\s+[^|·–—-]{2,40}$/, "").trim();
    author = meta('meta[name="author"]') || meta('meta[property="article:author"]') || collapse(doc.querySelector('[rel="author"], [itemprop="author"]')?.textContent || "").trim();
    if (/^https?:/i.test(author) || author.length > 60) author = "";
    site = meta('meta[property="og:site_name"]');
    url = safeUrl(meta('meta[property="og:url"]') || doc.querySelector('link[rel="canonical"]')?.getAttribute("href") || "") || "";
    // The title is given separately; a copy of it at the top of the body would repeat it.
    if (h1 && root.contains(h1) && collapse(h1.textContent).trim() === title) h1.remove();
  }
  let markdown = walkBlocks(root, { strict: whole });
  if (whole && title) markdown = `# ${title.replace(/\n+/g, " ")}\n\n${markdown}`;
  return { markdown: markdown.trim(), title, author, site, url };
}

/** True when clipboard HTML has structure worth keeping, rather than one run of styled text. */
function htmlHasStructure(html) {
  return /<(p|h[1-6]|li|blockquote|pre|table|br|div|section|article)\b/i.test(html);
}

/**
 * Picks what to import from a paste: the HTML when it carries structure and does not lose text
 * along the way, otherwise the plain text.
 */
function clipboardToText(html, plain) {
  const text = String(plain || "");
  if (!html || !htmlHasStructure(html)) return text;
  try {
    const { markdown } = htmlToMarkdown(html);
    const kept = markdown.replace(/[\s*_`#>\-\[\]()|\\]/g, "").length;
    const want = text.replace(/[\s*_`#>\-\[\]()|\\]/g, "").length;
    // Plain text is the reference: if the walk dropped a third of it, something went wrong.
    if (!markdown || (want > 40 && kept < want * 0.66)) return text;
    return markdown;
  } catch (e) {
    console.warn("html paste fell back to plain text", e);
    return text;
  }
}
