// Runs in <head> before the first paint, so the page never flashes the wrong theme, language or
// type size. Kept tiny and dependency-free; settings.js applies the same values again once loaded.
try {
  var s = JSON.parse(localStorage.getItem("marginalia:settings") || "{}");
  var e = document.documentElement;
  var theme = s.theme || "auto";
  if (theme === "auto") theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  e.dataset.theme = theme;
  var lang = s.lang || ((navigator.language || "en").toLowerCase().indexOf("zh") === 0 ? "zh" : "en");
  e.dataset.lang = lang;
  e.lang = lang === "zh" ? "zh-CN" : "en";
  e.dataset.size = String(s.size == null ? 1 : s.size);
} catch (x) {}
