# Marginalia · 眉批

An AI reading companion in **one HTML file**. Select any line of what you are reading and ask about it. The answer is written in the margin and points back to the paragraphs it rests on.

**[Open Marginalia](https://sensally-agent.github.io/marginalia/)** · [Download the single file](https://github.com/SensAlly-Agent/marginalia/releases/latest/download/Marginalia.html) · [中文说明](README.zh-CN.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/cover-dark.webp">
  <img src="media/cover-light.webp" alt="The Marginalia home page: a headline, a fan of printed pages under a red-rimmed reading glass, and a shelf of texts.">
</picture>

There is no server, no account and nothing to install. Texts, notes and highlights are kept in your browser. You bring your own key for DeepSeek, OpenAI or Claude (or the address of any OpenAI-compatible service), and requests go straight from the page to the service you chose.

## What it does

- **Answers in the margin.** Select a sentence and start typing, or tap a ready question: explain, define, simplify, fact-check, related passages, counterpoint. The answer streams in beside the passage, cites paragraphs as ¶ marks you can hover and jump to, and takes follow-up questions.
- **Web search when the text cannot know.** A fact-check searches the web and lists its sources under the answer. Available with DeepSeek, OpenAI and Claude. With Claude, pointing at a source's number shows the passage of the page that the statement rests on.
- **Translation as you read.** Switch it on and each passage that is not in your language gets a translation printed under it as you reach it. Passages you scroll past are not translated. Every request carries the title, the author, the section heading and the neighbouring passages with their earlier translations, so names and terms stay the same from page to page. A translated passage is stored and never paid for twice.
- **A brief before you commit.** Two sentences of gist, the claims that carry it, the cautions worth knowing, and a map of the text that becomes its outline.
- **Highlights and your own notes.** Four inks, a remark of your own beside any highlight, and a notebook that lists everything in reading order. Notes export as Markdown; the whole library exports as one backup file.
- **A shelf that files itself.** New texts are sorted into topics and tagged in the background.
- **Bring any text.** Paste it, or drop a `.txt`, `.md` or `.html` file on the window. Three public-domain essays are included to start with.
- **Chinese and English.** The interface switches between the two, and the language of answers can be set apart from it. Light and dark themes.

![A text being read. One note is open beside the first paragraph, with paragraph citations; a highlight carries the reader's own remark; a second note is folded below.](media/reader.webp)

![Translation as you read, in the dark theme: an English paragraph with its Chinese translation set underneath.](media/translate.webp)

The notes and translations in these pictures are sample text played back through the test stand-in, not output from a model service.

## Try it

1. Open [the page](https://sensally-agent.github.io/marginalia/) in Chrome, or download [Marginalia.html](https://github.com/SensAlly-Agent/marginalia/releases/latest/download/Marginalia.html) and open it from disk. They are the same file.
2. Choose **Connect a model**, pick a service and paste your key.
3. Choose **Start with a sample**, or press <kbd>⌘V</kbd> / <kbd>Ctrl V</kbd> to paste a text of your own.
4. Select some text and type your question.

| Key | In a text |
| --- | --- |
| *type* | With text selected, starts a question |
| <kbd>/</kbd> | Ask about the whole text |
| <kbd>B</kbd> | Brief |
| <kbd>N</kbd> | Notebook |
| <kbd>T</kbd> | Translation on or off |
| <kbd>[</kbd> <kbd>]</kbd> | Previous and next note |
| <kbd>?</kbd> | All shortcuts |

## Your data and your key

- Everything you make is stored by the browser, under the address you opened. The hosted page and a downloaded copy therefore keep separate libraries. To move between them, or to another computer, export a backup in settings and import it there.
- Your key is stored in the same place and is sent only to the service it belongs to. With **Remember keys** switched off it lasts until the tab is closed.
- Each question is billed to your own account with that service. Translation uses the same model as answers, so a long text read with translation on makes many small requests.

## How it is built

- **One file, no dependencies.** About 14,000 lines of plain JavaScript and CSS in 37 source files, joined into one 720 KB page by a build script of a hundred lines. No framework, no bundler, no packages.
- **Notes that stay put.** A note is tied to a block of the text and a count of characters, never to nodes of the page. Highlights and underlines are drawn on a layer behind the words, so the text is never cut up and a mark is free to move like ink when it is laid down.
- **Three services, one stream.** DeepSeek, OpenAI and Claude each speak their own protocol for streaming, web search and usage. Each is adapted to the same short list of events, and nothing above that layer knows which service is answering.
- **Cheap follow-ups by construction.** The text always goes first in a request and never changes between questions, so every question after the first reads it from the service's cache.
- **A cover drawn in WebGPU.** A fan of bent pages set with real text, lit by a studio rendered in Blender, seen through a refracting reading glass, with shadows, depth of field and bloom. Browsers without WebGPU get a still picture, and readers who ask for less motion get a single frame.
- **Checked in a real browser.** A small driver for the Chrome DevTools Protocol (no Puppeteer) opens the built file and exercises it. More than 330 checks cover the text parser, storage, the service layer, anchoring, the reading page, translation, the cover and the hosted page.

## Build and check

Node 22 or newer. Nothing to install.

```bash
node tools/build.mjs --strict
```

The checks that need no browser:

```bash
node tools/checks/article.test.mjs
```

```bash
node tools/checks/translate.test.mjs
```

The checks that drive Chrome (set `CHROME` if it is not in the usual place):

```bash
node tools/checks/reader.e2e.mjs
```

The other files in `tools/checks` run the same way. The three named `*.live.mjs` call the real services with the keys in `DEEPSEEK_API_KEY`, `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` and cost a little; the rest use a stand-in and cost nothing.

```
src/
  index.html  boot.js   the shell, and what must be settled before the first frame
  css/                  tokens, base, components, home, reader, cover
  js/                   one part of the app to a file; each begins by saying what it is for
  content/              the three sample texts
tools/
  build.mjs             joins src into dist/Marginalia.html
  cdp.mjs               drives Chrome for the checks
  checks/               the checks
  blender/              the studio that lights the cover
  make-*.mjs            sample texts, cover assets, stills, the pictures in this README
```

A push to `main` builds the file, runs the browser-free checks and publishes the page.

## Limits

Built for and tested in Chrome on macOS. It should work in any current Chromium browser; Safari and Firefox are untested. PDFs, importing by address, read-aloud and syncing between devices are deliberately left out.

Answers and translation were checked against each service with the model the app picks for it, and on Claude with Sonnet and Haiku as well. Haiku is run at medium effort, the level at which it kept every rule of translation (at low it did not, and at its highest it took minutes over each answer). After a web search it sometimes sets down a sentence of a page in the page's own language; such a sentence is kept out of the note and behind its source's number. Now and then it answers a fact-check without citing a page at all.

## Credits

The idea of asking about a line and getting a cited answer in the margin comes from [Nutlope/gloss](https://github.com/Nutlope/gloss), a Next.js app that runs on a server. Marginalia is a separate implementation, written after studying gloss, as a single file that needs no server. It keeps gloss's choice of sample essays and some of its vocabulary (a note is still called a gloss in the source); the code is its own.

The sample texts are in the public domain, from Project Gutenberg: Schopenhauer, *On Thinking for Oneself*; T. H. Huxley, *On a Piece of Chalk*; Thoreau, *Reading*, from *Walden*. The Chinese on the pages of the cover is from *Xunzi*, "An Exhortation to Learning".
