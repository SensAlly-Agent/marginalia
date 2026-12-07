// Settings: which service answers, how it answers, how the page looks, and what happens to
// the reader's data. One sheet, plain rows, nothing that needs explaining twice.

L({
  "set.title": ["设置", "Settings"],
  "set.service": ["模型服务", "Model service"],
  "set.service.lead": ["提问由你选的服务回答。密钥只保存在这个浏览器里，直接发给该服务，不经过任何中转。", "Questions are answered by the service you choose. Your key stays in this browser and goes straight to that service, through no one else."],
  "set.custom": ["自定义", "Custom"],
  "set.key": ["密钥", "API key"],
  "set.key.get": ["获取密钥", "Get a key"],
  "set.key.show": ["显示", "Show"],
  "set.key.hide": ["隐藏", "Hide"],
  "set.key.optional": ["密钥（没有可留空）", "API key (leave empty if none)"],
  "set.url": ["服务地址", "Endpoint"],
  "set.url.ph": ["例如 http://localhost:11434/v1", "e.g. http://localhost:11434/v1"],
  "set.url.hint": ["任何兼容 OpenAI 接口的服务，包括本机运行的模型。该服务需要允许网页直接访问。", "Any OpenAI-compatible service, including a model running on this machine. It must allow requests from a web page."],
  "set.model": ["模型", "Model"],
  "set.model.ph": ["模型名称", "Model name"],
  "set.model.default": ["默认", "default"],
  "set.st.none": ["尚未连接", "Not connected"],
  "set.st.checking": ["正在验证…", "Checking…"],
  "set.st.ok": ["已连接 · {n} 个模型可用", "Connected · {n} models available"],
  "set.st.ok0": ["已连接", "Connected"],
  "set.st.saved": ["已保存，但暂时无法验证", "Saved, but it could not be checked just now"],
  "set.search.yes": ["支持联网搜索", "Can search the web"],
  "set.search.no": ["不支持联网搜索，其余功能照常", "Cannot search the web; everything else works"],
  "set.remember": ["记住密钥", "Remember keys"],
  "set.remember.hint": ["关闭后，密钥只保留到这个标签页关闭为止。", "When off, keys last only until this tab is closed."],
  "set.local": ["提示：Chrome 里从本地打开的网页共用同一份存储。请不要在这个浏览器里打开来历不明的本地网页。", "Note: pages opened from disk in Chrome share one storage. Do not open local web pages you do not trust in this browser."],
  "set.hosted": ["提示：密钥保存在这个浏览器里，只有这个网址所在的站点读得到，请求直接发往你选的服务。在公用电脑上请关掉「记住密钥」。", "Note: keys are kept in this browser, where only the site at this address can read them, and requests go straight to the service you chose. On a shared computer, turn off “Remember keys”."],
  "set.answers": ["回答", "Answers"],
  "set.alang": ["回答语言", "Answer language"],
  "set.alang.hint": ["边读边译的译文也用这个语言。", "Translations made as you read use this language too."],
  "set.alang.ui": ["跟随界面", "Same as interface"],
  "set.length": ["回答长度", "Answer length"],
  "set.length.short": ["简短", "Brief"],
  "set.length.normal": ["适中", "Concise"],
  "set.length.long": ["详尽", "Fuller"],
  "set.search": ["联网搜索", "Web search"],
  "set.search.hint": ["由模型决定何时搜索；“核查”总会搜索。搜索会多用一些 Tokens。", "The model decides when to search; Fact-check always does. Searching uses more tokens."],
  "set.search.na": ["当前服务不支持。", "Not available with this service."],
  "set.file": ["自动归类", "File new texts"],
  "set.file.hint": ["导入时把标题和开头一段发给模型，用来选主题和标签。", "On import, the title and opening go to the model to choose a topic and tags."],
  "set.look": ["外观", "Appearance"],
  "set.lang": ["界面语言", "Interface language"],
  "set.theme": ["主题", "Theme"],
  "set.size": ["正文字号", "Reading size"],
  "set.data": ["数据", "Your data"],
  "set.data.lead": ["文章、批注和划线都保存在这台设备的这个浏览器里。换设备或清除浏览器数据前，请先导出备份。", "Texts, notes and highlights live in this browser on this device. Export a backup before changing device or clearing browser data."],
  "set.backup": ["导出备份", "Export a backup"],
  "set.backup.hint": ["一个文件，包含全部文章和笔记，不含密钥。", "One file with every text and note. Keys are not included."],
  "set.restore": ["从备份恢复", "Restore from a backup"],
  "set.notes": ["导出全部笔记", "Export all notes"],
  "set.notes.hint": ["合成一个 Markdown 文件，可以放进任何笔记软件。", "One Markdown file, ready for any notes app."],
  "set.notes.none": ["还没有可导出的笔记。", "There are no notes to export yet."],
  "set.notes.done": ["已导出 {n} 篇文章的笔记", "Exported notes from {n} texts"],
  "set.samples": ["恢复示例文章", "Bring back the sample texts"],
  "set.samples.done": ["示例文章已回到书架", "The sample texts are back on the shelf"],
  "set.erase": ["清空全部数据", "Erase everything"],
  "set.erase.title": ["清空全部文章和笔记？", "Erase every text and note?"],
  "set.erase.body": ["书架上的所有文章、批注、划线和简报都会被删除，无法撤销。设置和密钥会保留。", "Every text, note, highlight and brief will be removed. This cannot be undone. Settings and keys are kept."],
  "set.erase.ok": ["全部清空", "Erase"],
  "set.erase.done": ["已清空", "Erased"],
  "set.used": ["已用 {n}", "{n} used"],
  "set.do": ["导出", "Export"],
  "set.choose": ["选择文件", "Choose file"],
  "set.restore.do": ["恢复", "Restore"],
  "set.about": ["眉批 Marginalia {v}。只是一个文件：没有服务器，没有账号，没有统计。", "Marginalia {v}. Just one file: no server, no account, no analytics."],
  "set.keys": ["快捷键", "Keyboard"],
});

let settingsSheet = null;
/** Models fetched for each service this session, so reopening settings does not ask again. */
const modelCache = new Map();

function openSettings(section) {
  if (settingsSheet) return;
  // A service this version does not know (from an older backup, say) falls back to the first.
  if (!PROVIDER_KEYS.includes(SETTINGS.provider)) setSettings({ provider: PROVIDER_KEYS[0] });
  const sc = scope();
  const row = (labelKey, control, hintKey) => h("div.set-row", h("div.set-text", tx("span.set-label", labelKey), hintKey ? tx("span.set-hint", hintKey) : null), control);

  /* ── service ── */
  const svc = h("div.svc");
  let checkSeq = 0;

  function servicePanel() {
    const p = SETTINGS.provider;
    const def = PROVIDERS[p];
    const custom = p === "custom";
    const status = h("p.svc-status");
    const setStatus = (kind, text) => {
      status.dataset.kind = kind;
      replace(status, h("i.svc-dot"), h("span", text));
    };

    const key = txAttr(h("input.field.svc-key", { type: "password", autocomplete: "off", spellcheck: false, value: getKey(p) }), { "aria-label": "set.key" });
    key.placeholder = def.keyHint || "";
    const eye = iconButton("eye", "set.key.show", { size: 16, class: "svc-eye" });
    eye.addEventListener("click", () => {
      const show = key.type === "password";
      key.type = show ? "text" : "password";
      replace(eye, icon(show ? "eye-off" : "eye", 16));
      txAttr(eye, { "data-tip": show ? "set.key.hide" : "set.key.show", "aria-label": show ? "set.key.hide" : "set.key.show" });
    });

    const url = custom ? txAttr(h("input.field", { type: "url", autocomplete: "off", spellcheck: false, value: SETTINGS.customUrl || "" }), { placeholder: "set.url.ph", "aria-label": "set.url" }) : null;

    const modelSlot = h("div.svc-model");
    const fillModels = (models) => {
      const current = modelFor(p);
      if (models?.length) {
        const select = txAttr(h("select.field"), { "aria-label": "set.model" });
        const ids = models.map((m) => m.id);
        const list = current && !ids.includes(current) ? [{ id: current, label: current }, ...models] : models;
        for (const m of list) select.appendChild(h("option", { value: m.id, selected: m.id === current }, m.id === def.defaultModel ? `${m.label} · ${t("set.model.default")}` : m.label));
        select.addEventListener("change", () => setSettings({ models: { [p]: select.value } }));
        replace(modelSlot, select);
      } else {
        const input = txAttr(h("input.field", { type: "text", autocomplete: "off", spellcheck: false, value: SETTINGS.models[p] || "" }), { "aria-label": "set.model" });
        input.placeholder = def.defaultModel || t("set.model.ph");
        input.addEventListener("input", debounce(() => setSettings({ models: { [p]: input.value.trim() } }), 300));
        replace(modelSlot, input);
      }
    };

    async function check({ quiet = false } = {}) {
      const seq = ++checkSeq;
      const k = key.value.trim();
      if (!custom && !k) {
        modelCache.delete(p);
        fillModels(null);
        return setStatus("none", t("set.st.none"));
      }
      if (custom && !customBase()) {
        fillModels(null);
        return setStatus("none", t("set.st.none"));
      }
      const cached = modelCache.get(p);
      if (cached && cached.key === k && cached.url === (custom ? customBase() : "")) {
        fillModels(cached.models);
        return setStatus("ok", cached.models.length ? t("set.st.ok", { n: cached.models.length }) : t("set.st.ok0"));
      }
      if (!quiet) setStatus("checking", t("set.st.checking"));
      try {
        const models = await listModels(p, { key: k });
        if (seq !== checkSeq) return;
        modelCache.set(p, { key: k, url: custom ? customBase() : "", models });
        fillModels(models);
        setStatus("ok", models.length ? t("set.st.ok", { n: models.length }) : t("set.st.ok0"));
        // Nothing chosen yet: take the default if this key can use it, otherwise the newest.
        if (!SETTINGS.models[p] && models.length && !models.some((m) => m.id === def.defaultModel)) setSettings({ models: { [p]: models[0].id } });
      } catch (e) {
        if (seq !== checkSeq) return;
        fillModels(null);
        if (e.code === "auth") setStatus("bad", errorText({ code: "auth", provider: p }));
        else if (e.code === "network" && !custom) setStatus("warn", t("set.st.saved"));
        else setStatus("bad", errorText({ code: e.code || "bad", provider: p, detail: e.detail }));
      }
    }

    const save = debounce(() => {
      setKey(p, key.value);
      check();
    }, 650);
    key.addEventListener("input", save);
    key.addEventListener("keydown", (e) => e.key === "Enter" && save.flush());
    key.addEventListener("paste", () => setTimeout(() => save.flush(), 0));
    url?.addEventListener(
      "input",
      debounce(() => {
        setSettings({ customUrl: url.value.trim() });
        check();
      }, 650)
    );

    replace(
      svc,
      custom ? h("label.svc-field", tx("span.set-label", "set.url"), url, tx("span.set-hint", "set.url.hint")) : null,
      h(
        "label.svc-field",
        h("span.svc-field-top", tx("span.set-label", custom ? "set.key.optional" : "set.key"), def.keysUrl ? h("a.svc-get", { href: def.keysUrl, target: "_blank", rel: "noopener noreferrer" }, tx("span", "set.key.get"), icon("arrow-ur", 12)) : null),
        h("span.svc-keywrap", key, eye)
      ),
      status,
      h("label.svc-field", tx("span.set-label", "set.model"), modelSlot),
      h("p.svc-search", { dataset: { can: String(def.search) } }, icon(def.search ? "globe" : "info", 14), tx("span", def.search ? "set.search.yes" : "set.search.no"))
    );
    fillModels(modelCache.get(p)?.models || null);
    check({ quiet: true });
  }

  const providerSeg = segmented(
    PROVIDER_KEYS.map((k) => (k === "custom" ? { value: k, key: "set.custom" } : { value: k, label: PROVIDERS[k].name })),
    PROVIDER_KEYS.includes(SETTINGS.provider) ? SETTINGS.provider : "deepseek",
    (v) => {
      setSettings({ provider: v });
      servicePanel();
      fillAnswers();
    },
    { label: "set.service" }
  );
  const remember = toggle(SETTINGS.rememberKeys, (v) => setRememberKeys(v), "set.remember");

  /* ── answers ── */
  const searchSwitch = toggle(SETTINGS.search, (v) => setSettings({ search: v }), "set.search");
  const searchRow = row("set.search", searchSwitch, "set.search.hint");
  const fillAnswers = () => {
    const can = searchAvailable();
    searchSwitch.disabled = !can;
    searchRow.classList.toggle("is-off", !can);
    const hint = searchRow.querySelector(".set-hint");
    hint.dataset.i18n = can ? "set.search.hint" : "set.search.na";
    hint.textContent = t(hint.dataset.i18n);
  };

  /* ── data ── */
  const used = h("span.set-used.num");
  navigator.storage?.estimate?.().then((e) => {
    if (!e?.usage) return;
    const mb = e.usage / 1048576;
    used.textContent = t("set.used", { n: mb < 1 ? `${Math.max(1, Math.round(e.usage / 1024))} KB` : `${mb.toFixed(1)} MB` });
  });
  const picker = h("input", { type: "file", accept: ".json,application/json", hidden: true });
  picker.addEventListener("change", async () => {
    if (picker.files?.[0]) await restoreBackupFile(picker.files[0]);
    picker.value = "";
  });

  const sizeLabel = h("span.tpop-size.num");
  const smaller = iconButton("type", "type.smaller", { size: 14, class: "tpop-step" });
  const larger = iconButton("type", "type.larger", { size: 19, class: "tpop-step" });
  const fillSize = () => {
    sizeLabel.textContent = `${SETTINGS.size + 1} / 4`;
    smaller.disabled = SETTINGS.size <= 0;
    larger.disabled = SETTINGS.size >= 3;
  };
  smaller.addEventListener("click", () => (setSettings({ size: SETTINGS.size - 1 }), fillSize()));
  larger.addEventListener("click", () => (setSettings({ size: SETTINGS.size + 1 }), fillSize()));
  fillSize();

  const sections = {
    service: h(
      "section.set-sec",
      { dataset: { sec: "service" } },
      tx("h3.set-h.caps", "set.service"),
      tx("p.set-lead", "set.service.lead"),
      providerSeg,
      svc,
      row("set.remember", remember, "set.remember.hint"),
      // What shares the storage differs: every page opened from disk, or only the site it is served from.
      tx("p.set-note", location.protocol === "file:" ? "set.local" : "set.hosted")
    ),
    answers: h(
      "section.set-sec",
      { dataset: { sec: "answers" } },
      tx("h3.set-h.caps", "set.answers"),
      row(
        "set.alang",
        segmented(
          [
            { value: "ui", key: "set.alang.ui" },
            { value: "zh", label: "中文" },
            { value: "en", label: "English" },
          ],
          SETTINGS.answerLang,
          (v) => setSettings({ answerLang: v })
        ),
        "set.alang.hint"
      ),
      row(
        "set.length",
        segmented(
          [
            { value: "short", key: "set.length.short" },
            { value: "normal", key: "set.length.normal" },
            { value: "long", key: "set.length.long" },
          ],
          SETTINGS.length,
          (v) => setSettings({ length: v })
        )
      ),
      searchRow,
      row("set.file", toggle(SETTINGS.autoFile !== false, (v) => setSettings({ autoFile: v }), "set.file"), "set.file.hint")
    ),
    look: h(
      "section.set-sec",
      { dataset: { sec: "look" } },
      tx("h3.set-h.caps", "set.look"),
      row(
        "set.lang",
        segmented(
          [
            { value: "zh", label: "中文" },
            { value: "en", label: "English" },
          ],
          SETTINGS.lang,
          (v) => setSettings({ lang: v })
        )
      ),
      row(
        "set.theme",
        segmented(
          [
            { value: "light", key: "theme.light", icon: "sun" },
            { value: "dark", key: "theme.dark", icon: "moon" },
            { value: "auto", key: "theme.auto" },
          ],
          SETTINGS.theme,
          (v, el) => setTheme(v, el)
        )
      ),
      row("set.size", h("div.tpop-stepper", smaller, sizeLabel, larger))
    ),
    data: h(
      "section.set-sec",
      { dataset: { sec: "data" } },
      h("div.set-h-row", tx("h3.set-h.caps", "set.data"), used),
      tx("p.set-lead", "set.data.lead"),
      row("set.backup", button("set.do", { variant: "ghost", size: "sm", icon: "download", onclick: () => downloadBackup() }), "set.backup.hint"),
      row("set.restore", h("span", button("set.choose", { variant: "ghost", size: "sm", icon: "upload", onclick: () => picker.click() }), picker)),
      row(
        "set.notes",
        button("set.do", {
          variant: "ghost",
          size: "sm",
          icon: "download",
          onclick: async () => {
            const n = await exportAllNotes();
            toast(n ? t("set.notes.done", { n }) : t("set.notes.none"));
          },
        }),
        "set.notes.hint"
      ),
      row(
        "set.samples",
        button("set.restore.do", {
          variant: "ghost",
          size: "sm",
          icon: "undo",
          onclick: async () => {
            await Lib.restoreSamples();
            toast(t("set.samples.done"));
          },
        })
      ),
      row(
        "set.erase",
        button("set.erase.ok", {
          variant: "outline",
          size: "sm",
          class: "set-danger",
          onclick: async () => {
            if (!(await confirmDialog({ title: t("set.erase.title"), body: t("set.erase.body"), confirm: t("set.erase.ok"), danger: true }))) return;
            await eraseAll();
            toast(t("set.erase.done"));
            sheet.close();
            if (App.route.name !== "home") navigate({ name: "home" });
          },
        })
      )
    ),
  };

  const about = h("footer.set-about", brandMark(22), h("p", { dataset: { i18n: "set.about" } }, t("set.about", { v: APP.version })), button("set.keys", { variant: "quiet", size: "sm", onclick: () => openShortcuts() }));
  // The version is part of the sentence, so it is filled in again when the language changes.
  sc.on("lang", () => {
    about.querySelector("p").textContent = t("set.about", { v: APP.version });
    servicePanel();
    fillAnswers();
  });

  const body = h("div.sheet-body.set-body", sections.service, sections.answers, sections.look, sections.data, about);
  const sheet = openSheet({
    className: "sheet-wide set",
    label: t("set.title"),
    content: [sheetHead("set.title", () => sheet.close()), body],
    onClose: () => {
      sc.dispose();
      settingsSheet = null;
    },
  });
  settingsSheet = sheet;
  servicePanel();
  fillAnswers();
  if (section && sections[section]) {
    requestAnimationFrame(() => {
      sections[section].scrollIntoView({ block: "start" });
      sections[section].classList.add("is-called");
      if (section === "service") setTimeout(() => svc.querySelector(".svc-key")?.focus({ preventScroll: true }), 320);
    });
  }
  return sheet;
}
