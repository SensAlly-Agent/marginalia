// Asking: starts an answer, streams it into the note it belongs to, and keeps the note saved.
// Also the two things asked of a whole text: the brief, and filing it on the shelf.

L({
  "err.no-key": ["还没有连接模型服务。", "No model service is connected yet."],
  "err.no-endpoint": ["自定义服务还没有填写地址。", "The custom service has no address yet."],
  "err.no-model": ["还没有选择模型。", "No model has been chosen."],
  "err.auth": ["{provider} 没有接受这个密钥，请检查后再试。", "{provider} did not accept this key. Check it and try again."],
  "err.balance": ["{provider} 账户余额不足。", "The {provider} account is out of credit."],
  "err.rate": ["请求太频繁，被 {provider} 限流了，稍等片刻再试。", "{provider} is turning requests away for now: too many came at once. Try again in a moment."],
  "err.model": ["{provider} 没有“{model}”这个模型，请在设置里换一个。", "{provider} has no model called “{model}”. Choose another in settings."],
  "err.too-long": ["这篇文章超出了该模型一次能读的长度。", "This text is longer than this model can read at once."],
  "err.server": ["{provider} 暂时出了问题，稍后再试。", "{provider} is having trouble right now. Try again shortly."],
  "err.network": ["连不上 {provider}，请检查网络。", "Could not reach {provider}. Check your connection."],
  "err.network.custom": ["连不上这个地址。请确认服务已启动，并且允许网页直接访问（跨域）。", "Could not reach that address. Check the service is running and allows requests from a web page (CORS)."],
  "err.empty": ["模型没有给出回答，请再试一次。", "The model returned nothing. Try again."],
  "err.only-thinking": ["模型只思考了，没有写出回答，请再试一次。", "The model only reasoned and wrote no answer. Try again."],
  "err.refused": ["模型拒绝回答这个请求。", "The model declined this request."],
  "err.not-json": ["模型返回的内容格式不对，请再试一次。", "The model returned something malformed. Try again."],
  "err.stopped": ["已停止。", "Stopped."],
  "err.bad": ["请求没有成功。", "The request did not go through."],
});

/** A stored error ({ code, detail, provider, model }) as a sentence in the current language. */
function errorText(err) {
  if (!err) return "";
  if (typeof err === "string") return err;
  const provider = PROVIDERS[err.provider]?.name || PROVIDERS[SETTINGS.provider].name;
  const key = err.code === "network" && err.provider === "custom" ? "err.network.custom" : `err.${err.code}`;
  const base = STRINGS[LANG][key] ? t(key, { provider, model: err.model || "" }) : t("err.bad");
  // What the service itself said is shown when nothing more specific is known.
  return err.code === "bad" && err.detail ? `${base} ${err.detail}` : base;
}
/** Errors that are fixed in settings rather than by trying again. */
const errorNeedsSetup = (err) => !!err && ["no-key", "no-endpoint", "no-model", "auth", "balance", "model"].includes(err.code);

const Ask = (() => {
  // At most one request per note. Asking again of the same note stops the one still under way.
  const inFlight = new Map();

  /** A copy of a note in which its newest answer has been put through `change`. */
  function withLastAnswer(g, change) {
    const newest = g.turns.findLastIndex((turn) => turn.role === "assistant");
    return { ...g, turns: g.turns.map((turn, i) => (i === newest ? change(turn) : turn)) };
  }

  /**
   * The conversation so far, after the opening question: every earlier answer and follow-up,
   * oldest first, ending with the newest question. Failed answers are left out.
   */
  function historyOf(g) {
    const out = [];
    for (const turn of g.turns.slice(0, -1)) {
      if (turn.role === "user") out.push({ role: "user", content: turn.content });
      else if (turn.content && !turn.error) out.push({ role: "assistant", content: turn.content });
    }
    return out;
  }

  /** What a note is about, put the way the prompt needs it: paragraph numbers in place of block ids. */
  function threadOf(ix, g) {
    const numbered = (blockId) => (blockId ? ix.numbers.get(blockId) ?? nearestNumber(ix, blockId) : undefined);
    const { start, end } = g.anchor || {};
    return { action: g.action, quote: g.anchor?.quote, from: numbered(start?.b), to: numbered(end?.b), at: numbered(g.at), question: g.question };
  }

  const freshAnswer = () => ({ role: "assistant", content: "", streaming: true, provider: SETTINGS.provider, model: modelFor() });

  /**
   * Gathers the words of an answer as they arrive and hands them on once a frame: they come
   * faster than a page is worth redrawing. `length` is how much has come in all.
   */
  function framePen(write) {
    let waiting = "";
    let handedOn = 0;
    let frame = 0;
    const unschedule = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const pen = {
      add(words) {
        waiting += words;
        frame ||= requestAnimationFrame(pen.flush);
      },
      flush() {
        unschedule();
        if (!waiting) return;
        const batch = waiting;
        waiting = "";
        handedOn += batch.length;
        write(batch);
      },
      /** Drops whatever is waiting and counts on from `length`. */
      reset(length = 0) {
        unschedule();
        waiting = "";
        handedOn = length;
      },
      get length() {
        return handedOn + waiting.length;
      },
    };
    return pen;
  }

  async function run(ix, glossId) {
    const g = Marks.gloss(glossId);
    if (!g) return;
    inFlight.get(glossId)?.abort();
    const stopper = new AbortController();
    inFlight.set(glossId, stopper);

    /** Changes the answer that is being written. */
    const revise = (change, opts) => Marks.updateGloss(glossId, (note) => withLastAnswer(note, change), opts);
    const pen = framePen((batch) => revise((turn) => ({ ...turn, content: turn.content + batch, searching: false })));
    let sourcesIn = false;

    // What each kind of event from the service does to the answer.
    const on = {
      text: (ev) => pen.add(ev.text),
      search(ev) {
        // A model often writes a line before it searches ("I'll check that"). While that is all
        // there is, it is dropped, and the answer proper takes its place.
        const opener = !sourcesIn && pen.length < 200;
        if (opener) pen.reset();
        revise((turn) => ({ ...turn, ...(opener ? { content: "" } : {}), searching: true, queries: ev.queries.length ? ev.queries : turn.queries }));
      },
      sources(ev) {
        sourcesIn = true;
        pen.flush();
        revise((turn) => ({ ...turn, sources: ev.sources }));
      },
      // The whole answer once more, its web citations now numbered: it replaces what was streamed.
      final(ev) {
        pen.reset(ev.text.length);
        revise((turn) => ({ ...turn, content: ev.text, searching: false }));
      },
      usage: (ev) => revise((turn) => ({ ...turn, usage: ev.usage })),
      done(ev) {
        pen.flush();
        if (ev.truncated) revise((turn) => ({ ...turn, truncated: true }));
      },
      error(ev) {
        pen.flush();
        revise((turn) => ({ ...turn, error: { code: ev.code, detail: ev.detail, status: ev.status, provider: ev.provider, model: turn.model } }));
      },
      aborted() {
        pen.flush();
        revise((turn) => (turn.content ? { ...turn, stopped: true } : { ...turn, error: { code: "stopped" } }));
      },
    };

    const about = docPayload(ix, g.anchor ? g.anchor.start.b : g.at);
    const request = buildRequest(about, threadOf(ix, g), historyOf(g), { length: SETTINGS.length, lang: answerLanguage(), search: SETTINGS.search && searchAvailable() });
    try {
      for await (const ev of streamChat({ ...request, signal: stopper.signal })) on[ev.type]?.(ev);
    } catch (e) {
      console.error(e);
      pen.flush();
      revise((turn) => ({ ...turn, error: { code: "bad", detail: String(e?.message || e) } }));
    } finally {
      pen.flush();
      if (inFlight.get(glossId) === stopper) inFlight.delete(glossId);
      revise((turn) => ({ ...turn, streaming: false, searching: false }), { now: true });
      bus.emit("gloss:settled", glossId);
    }
  }

  /** A new note: about a selection (anchor) or about the whole text from where the reader is (at). */
  function start(ix, { anchor, at, action, question }) {
    const g = {
      id: uid("g"),
      articleId: ix.article.id,
      ...(anchor ? { anchor } : {}),
      ...(at ? { at } : {}),
      action: isAction(action) ? action : "ask",
      ...(question ? { question: question.trim() } : {}),
      createdAt: Date.now(),
      turns: [freshAnswer()],
    };
    Marks.addGloss(g);
    run(ix, g.id);
    return g.id;
  }

  function followUp(ix, glossId, question) {
    const q = String(question || "").trim();
    if (!q || !Marks.gloss(glossId)) return;
    Marks.updateGloss(glossId, (g) => ({ ...g, turns: [...g.turns.map((x) => (x.streaming ? { ...x, streaming: false } : x)), { role: "user", content: q }, freshAnswer()] }), { now: true });
    run(ix, glossId);
  }

  /** Writes the latest answer again, with whatever service and settings are current. */
  function retry(ix, glossId) {
    if (!Marks.gloss(glossId)) return;
    Marks.updateGloss(glossId, (g) => withLastAnswer(g, () => freshAnswer()), { now: true });
    run(ix, glossId);
  }

  function stop(glossId) {
    inFlight.get(glossId)?.abort();
  }
  function stopAll() {
    for (const stopper of inFlight.values()) stopper.abort();
    briefCtrl?.abort();
  }
  const isBusy = (glossId) => inFlight.has(glossId);

  /* ── the brief ── */

  let briefCtrl = null;
  async function brief(ix) {
    briefCtrl?.abort();
    const ctrl = (briefCtrl = new AbortController());
    const articleId = ix.article.id;
    const lang = answerLanguage();
    // A brief already written stays if the new one is cancelled.
    const kept = Marks.brief?.status === "ready" ? Marks.brief : null;
    Marks.setBrief({ status: "loading" });
    const doc = docPayload(ix);
    const r = await completeJSON({ ...buildBriefRequest(doc, { lang }), signal: ctrl.signal });
    if (briefCtrl === ctrl) briefCtrl = null;
    // The reader may have left this text while it was being written.
    if (Marks.articleId !== articleId) return;
    if (r.aborted) return Marks.setBrief(kept);
    if (!r.ok) return Marks.setBrief({ status: "error", error: { ...r.error, model: modelFor() } });
    const data = cleanBrief(r.data, doc);
    if (!data.gist && !data.claims.length) return Marks.setBrief({ status: "error", error: { code: "not-json" } });
    Marks.setBrief({ status: "ready", data, usage: r.usage, at: Date.now(), lang, provider: SETTINGS.provider, model: modelFor(), ...(doc.partial ? { partial: true } : {}) });
  }
  function stopBrief() {
    briefCtrl?.abort();
  }

  return { start, followUp, retry, stop, stopAll, isBusy, brief, stopBrief, historyOf };
})();

/* ── filing texts on the shelf ── */

// Each new text is filed once, in the background: the model reads its title and opening and
// picks a topic and a few tags. A text a reader has filed by hand is never moved.
const Shelver = (() => {
  const inflight = new Set();
  /** The key is missing or refused: stop asking until that changes. */
  let resting = false;
  let backfilling = false;

  async function file(id) {
    if (resting || inflight.has(id) || !providerReady() || SETTINGS.autoFile === false) return;
    const item = Lib.get(id);
    if (!item || item.topic || item.origin === "sample") return;
    inflight.add(id);
    try {
      const article = await Lib.text(id);
      if (!article) return;
      const input = { title: item.title, author: item.author, source: item.source, dek: pickLang(item.dek), excerpt: excerptOf(article.blocks), needTitle: !item.title };
      const r = await completeJSON({ ...buildShelveRequest(input, { lang: LANG }) });
      if (!r.ok) {
        const code = r.error?.code;
        if (["no-key", "no-endpoint", "no-model", "auth", "balance", "model"].includes(code)) resting = true;
        else if (code === "rate") await sleep(15000);
        return;
      }
      const s = cleanShelving(r.data, input);
      const cur = Lib.get(id);
      if (!cur || cur.topic) return;
      const patch = { topic: s.topic, ...(s.tags.length ? { tags: s.tags } : {}) };
      if (s.title && !cur.title) {
        patch.title = s.title;
        DB.put("texts", { ...article, title: s.title }).catch(() => {});
      }
      await Lib.patch(id, patch);
      bus.emit("filed", { id, ...patch });
    } catch (e) {
      console.warn("filing failed", e);
    } finally {
      inflight.delete(id);
    }
  }

  /** Files what is still unfiled: two at a time, a couple of dozen a visit. */
  async function backfill(limit = 24) {
    if (backfilling || resting || !providerReady() || SETTINGS.autoFile === false) return;
    const queue = [];
    for (const item of Lib.items) {
      if (queue.length === limit) break;
      if (!item.topic && item.origin !== "sample") queue.push(item.id);
    }
    if (!queue.length) return;
    backfilling = true;
    // Two hands work through the queue side by side, each pausing a moment between texts.
    const take = async () => {
      while (queue.length && !resting) {
        await file(queue.shift());
        await sleep(400);
      }
    };
    try {
      await Promise.all([take(), take()]);
    } finally {
      backfilling = false;
    }
  }

  bus.on("keys", () => {
    resting = false;
  });
  bus.on("settings", ({ patch }) => {
    if ("provider" in patch || "models" in patch || "customUrl" in patch) resting = false;
  });

  return { file, backfill, isFiling: (id) => inflight.has(id) };
})();
