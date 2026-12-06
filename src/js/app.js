// Boot and routing. Two places: the shelf (#/) and a text (#/read/<id>). The hash is the route
// so Back works even though the whole app is one local file.

L({
  "app.name": ["眉批", "Marginalia"],
  "app.tagline": ["读到哪里，问到哪里。", "Ask the page."],
});

const App = {
  view: null,
  /** The route on screen, and the one last asked for (they differ while a page is being built). */
  route: { name: "home" },
  target: null,
};

function parseRoute() {
  const m = location.hash.match(/^#\/read\/([^/?#]+)/);
  if (m) return { name: "read", id: decodeURIComponent(m[1]) };
  return { name: "home" };
}

function navigate(route, { replace: rep = false } = {}) {
  const hash = route.name === "read" ? `#/read/${encodeURIComponent(route.id)}` : "#/";
  if (rep) history.replaceState(null, "", hash);
  else if (location.hash !== hash) history.pushState(null, "", hash);
  return showRoute(parseRoute());
}

const sameRoute = (a, b) => !!a && !!b && a.name === b.name && a.id === b.id;
let routeQueue = Promise.resolve();

/**
 * Shows a route. Changes are taken one at a time and in order: opening a text waits on the
 * database, and two pages being built at once would both end up on screen. The browser also
 * reports one change of address twice (popstate, then hashchange); the second is not news.
 */
function showRoute(route, { animate: anim = true } = {}) {
  if (sameRoute(route, App.target)) return routeQueue;
  App.target = route;
  const root = $("#app");
  const mount = async () => {
    App.view?.dispose?.();
    App.view = null;
    clear(root);
    App.route = route;
    document.documentElement.dataset.route = route.name;
    if (route.name === "read" && typeof openReader === "function") App.view = await openReader(root, route.id);
    else if (typeof openHome === "function") App.view = await openHome(root);
    else root.appendChild(h("main.boot", brandMark(56), h("p.serif", t("app.name"))));
    window.scrollTo(0, App.view?.scrollTop ?? 0);
  };
  const run = routeQueue.then(() => {
    // Overtaken while it waited its turn: the reader has already gone somewhere else.
    if (App.target !== route) return;
    // Done when the page is built; the next change need not wait for the animation to finish.
    return new Promise((resolve, reject) => {
      const change = () => {
        const built = mount();
        built.then(resolve, reject);
        return built;
      };
      if (anim) transition("route", change);
      else change();
    });
  });
  routeQueue = run.catch(() => {});
  return run;
}

window.addEventListener("popstate", () => showRoute(parseRoute()));
window.addEventListener("hashchange", () => showRoute(parseRoute()));

async function boot() {
  setLang(SETTINGS.lang);
  await DB.open();
  await Lib.load();
  await showRoute(parseRoute(), { animate: false });
  document.documentElement.dataset.ready = "1";
}

boot().catch((e) => {
  console.error(e);
  const root = $("#app");
  clear(root).appendChild(h("main.boot", h("p", String(e?.message || e))));
});
