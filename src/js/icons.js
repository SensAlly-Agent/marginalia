// One icon family, drawn for this app: 24-unit grid, 1.6 stroke, round joins. Static markup
// only (nothing here ever comes from a reader, a page or a model).

const ICONS = {
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.6l4.4 4.4L19 7.4"/>',
  "chev-right": '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  "chev-down": '<path d="M5.5 9.5 12 16l6.5-6.5"/>',
  sliders: '<path d="M4 7.5h9.2M17.8 7.5H20M4 16.5h2.2M10.8 16.5H20"/><circle cx="15.5" cy="7.5" r="2.3"/><circle cx="8.5" cy="16.5" r="2.3"/>',
  notebook: '<path d="M7 3.8h10a1.7 1.7 0 0 1 1.7 1.7v13a1.7 1.7 0 0 1-1.7 1.7H7z"/><path d="M7 3.8v16.4M4.8 7.6h2.2M4.8 12h2.2M4.8 16.4h2.2M11 8.6h4.2M11 12h4.2"/>',
  brief: '<path d="M9.5 7h10M9.5 12h10M9.5 17h6"/><circle cx="5" cy="7" r="1.1" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="5" cy="17" r="1.1" fill="currentColor" stroke="none"/>',
  translate: '<path d="M3.6 6.800h8.800M8 4.300v2.500M10.600 6.800c-.7 3.300-2.900 5.900-6.600 7.400M5.600 9.600c1.200 2.100 3 3.800 5.400 4.800"/><path d="M12.700 20l4.100-9.300 4.100 9.300M14.100 17h5.400"/>',
  globe: '<circle cx="12" cy="12" r="8.4"/><path d="M3.6 12h16.8M12 3.6c2.5 2.3 3.8 5.1 3.8 8.4s-1.3 6.1-3.8 8.4c-2.5-2.3-3.8-5.1-3.8-8.4S9.5 5.900 12 3.600z"/>',
  copy: '<rect x="8.8" y="8.800" width="11" height="11" rx="2.200"/><path d="M15.2 8.800V6.400a2.200 2.200 0 0 0-2.200-2.200H6.400a2.200 2.200 0 0 0-2.200 2.200V13a2.200 2.200 0 0 0 2.200 2.200h2.400"/>',
  trash: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.9 11.400a1.800 1.800 0 0 0 1.800 1.600h5.600a1.800 1.800 0 0 0 1.800-1.600L17.500 7M10.200 11v5.500M13.800 11v5.500"/>',
  search: '<circle cx="11" cy="11" r="6.300"/><path d="M15.700 15.700 20 20"/>',
  sun: '<circle cx="12" cy="12" r="3.800"/><path d="M12 3.200v2.200M12 18.600v2.200M3.200 12h2.200M18.600 12h2.200M5.800 5.800l1.500 1.500M16.700 16.700l1.500 1.500M5.800 18.200l1.500-1.500M16.700 7.300l1.500-1.500"/>',
  moon: '<path d="M19.800 14.300A8.200 8.200 0 0 1 9.700 4.200a8 8 0 1 0 10.100 10.100z"/>',
  key: '<circle cx="8.200" cy="15.800" r="3.900"/><path d="M11 13 19.800 4.200M16.200 7.800l2.600 2.600M13.600 10.400l1.900 1.900"/>',
  download: '<path d="M12 4.200v10.600M7.300 10.300 12 15l4.700-4.700M5 19.800h14"/>',
  upload: '<path d="M12 15.800V5.200M7.300 9.700 12 5l4.700 4.700M5 19.800h14"/>',
  external: '<path d="M14 5h5v5M19 5l-8.200 8.200M10.500 6.200H7.200A2.200 2.200 0 0 0 5 8.400v8.400A2.200 2.200 0 0 0 7.200 19h8.400a2.200 2.200 0 0 0 2.200-2.200v-3.300"/>',
  more: '<circle cx="5.500" cy="12" r="1.500" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.500" fill="currentColor" stroke="none"/><circle cx="18.500" cy="12" r="1.500" fill="currentColor" stroke="none"/>',
  send: '<path d="M12 19V5.500M6.200 11.200 12 5.400l5.800 5.800"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2.200" fill="currentColor" stroke="none"/>',
  retry: '<path d="M19.500 12a7.500 7.500 0 1 1-2.400-5.500"/><path d="M19.800 4.200v4.300h-4.300"/>',
  marker: '<path d="M14.800 4.300l4.900 4.900L10.300 18.600H5.400v-4.900z"/><path d="M12.200 6.900l4.900 4.900M4.500 21h15"/>',
  quote: '<path d="M9.800 7.500C7.300 8.400 6 10.200 6 12.600V16.500h4.500v-4.300H8.300c0-1.300.6-2.100 1.900-2.600zM17.800 7.500c-2.500.9-3.800 2.700-3.800 5.100V16.500h4.500v-4.300h-2.200c0-1.300.6-2.100 1.900-2.600z"/>',
  spark: '<path d="M11 4l1.900 5.100L18 11l-5.100 1.900L11 18l-1.900-5.100L4 11l5.100-1.900z"/><path d="M18.500 15.500l.7 1.800 1.800.7-1.800.7-.7 1.800-.7-1.800-1.800-.7 1.800-.7z" fill="currentColor" stroke="none"/>',
  book: '<path d="M5 5.700A1.700 1.700 0 0 1 6.700 4H19v14.200H6.900A1.900 1.900 0 0 0 5 20.100z"/><path d="M5 20.100A1.900 1.900 0 0 0 6.900 22H19M9 8.300h6.500M9 11.700h4.500"/>',
  tag: '<path d="M4.200 4.200h7.300l8.300 8.300-7.300 7.300-8.300-8.300z"/><circle cx="8.200" cy="8.200" r="1.200" fill="currentColor" stroke="none"/>',
  file: '<path d="M7 3.800h6.800L18.500 8.500v11.700H7z"/><path d="M13.800 3.800V8.500h4.700M9.800 12.500h5.400M9.800 16h5.400"/>',
  paste: '<path d="M9 5H7.200A2.200 2.200 0 0 0 5 7.200v10.600A2.200 2.200 0 0 0 7.200 20h9.600a2.200 2.200 0 0 0 2.200-2.200V7.200A2.200 2.200 0 0 0 16.800 5H15"/><rect x="9" y="3.500" width="6" height="3.400" rx="1.200"/><path d="M9 11.500h6M9 15h4"/>',
  info: '<circle cx="12" cy="12" r="8.400"/><path d="M12 11v5.500"/><circle cx="12" cy="7.900" r="1.050" fill="currentColor" stroke="none"/>',
  alert: '<path d="M12 4.200 21 19.500H3z"/><path d="M12 10v4.500"/><circle cx="12" cy="17" r="1.050" fill="currentColor" stroke="none"/>',
  eye: '<path d="M2.800 12S6.200 5.800 12 5.800 21.200 12 21.200 12 17.800 18.200 12 18.200 2.800 12 2.800 12z"/><circle cx="12" cy="12" r="2.800"/>',
  "eye-off": '<path d="M4 4l16 16M9.900 6.100A8.500 8.500 0 0 1 12 5.800c5.800 0 9.200 6.200 9.200 6.200a15 15 0 0 1-2.900 3.600M14.100 14.200A2.800 2.800 0 0 1 9.800 9.900M6.200 7.700A15.300 15.300 0 0 0 2.800 12s3.400 6.200 9.200 6.200c1.200 0 2.300-.3 3.300-.7"/>',
  "arrow-ur": '<path d="M7.500 16.500 16.500 7.500M9 7.500h7.500V15"/>',
  link: '<path d="M10.300 13.700a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1.100 1.100M13.700 10.300a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1.100-1.100"/>',
  margin: '<rect x="3.800" y="4.800" width="16.400" height="14.400" rx="2.200"/><path d="M14.200 4.800v14.400M16.600 9h1.400M16.600 12h1.400"/>',
  list: '<path d="M4.500 7h15M4.500 12h15M4.500 17h15"/>',
  filter: '<path d="M4 6.500h16M7 12h10M10 17.500h4"/>',
  star: '<path d="M12 4.200l2.400 4.900 5.400.8-3.900 3.800.9 5.400-4.800-2.500-4.800 2.500.9-5.400-3.900-3.800 5.400-.8z"/>',
  undo: '<path d="M8.500 6 4.500 10l4 4"/><path d="M4.500 10H14a5.500 5.500 0 0 1 0 11h-3"/>',
  inbox: '<path d="M4 13.500 6.500 5.500h11L20 13.500v4.300A1.700 1.700 0 0 1 18.300 19.500H5.700A1.700 1.700 0 0 1 4 17.800z"/><path d="M4 13.500h4.500l1 2.500h5l1-2.500H20"/>',
  cpu: '<rect x="6.500" y="6.500" width="11" height="11" rx="2"/><path d="M10 3.500v3M14 3.500v3M10 17.500v3M14 17.500v3M3.500 10h3M3.500 14h3M17.500 10h3M17.500 14h3"/><rect x="10" y="10" width="4" height="4" rx=".8"/>',
  type: '<path d="M4 18.500 8.200 7h1.600L14 18.500M5.500 14.800h7"/><path d="M15.500 18.500 18 11.500h1l2.500 7M16.400 16.200h4.200"/>',
  pin: '<path d="M12 21s6.500-5.600 6.500-10.500a6.500 6.500 0 1 0-13 0C5.500 15.400 12 21 12 21z"/><circle cx="12" cy="10.500" r="2.300"/>',
  shield: '<path d="M12 3.500 19 6v6c0 4.200-2.900 7.200-7 8.500-4.100-1.300-7-4.300-7-8.500V6z"/><path d="M9 12l2.200 2.200L15.200 10"/>',
  scale: '<path d="M12 4v16M7 20h10M5 7.500h14M5 7.500 2.800 13a2.600 2.600 0 0 0 4.400 0zM19 7.500 16.800 13a2.600 2.600 0 0 0 4.400 0z"/>',
  swap: '<path d="M7 4.500 3.500 8 7 11.500M3.500 8h13M17 12.500l3.500 3.500-3.500 3.500M20.500 16h-13"/>',
  define: '<path d="M5 5.500h14M5 5.500v13h14v-13M8.500 9.500h7M8.500 13h4"/>',
  feather: '<path d="M19.500 4.500c-6 0-11 4-11.500 10.500l-3.500 4.500"/><path d="M19.500 4.500c.500 5-2 9.500-7.500 10.500H8M12 10.500 8 15"/>',
};

const SVG_NS = "http://www.w3.org/2000/svg";
const iconCache = new Map();

function icon(name, size = 18, props) {
  let tpl = iconCache.get(name);
  if (!tpl) {
    const src = ICONS[name];
    if (!src) throw new Error(`no icon: ${name}`);
    const doc = new DOMParser().parseFromString(`<svg xmlns="${SVG_NS}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${src}</svg>`, "image/svg+xml");
    tpl = doc.documentElement;
    iconCache.set(name, tpl);
  }
  const el = document.importNode(tpl, true);
  el.setAttribute("width", size);
  el.setAttribute("height", size);
  el.classList.add("icon", `icon-${name}`);
  if (props?.class) el.classList.add(...props.class.split(" "));
  return el;
}

/** The mark: a seal. A red square, a column of text, and one note in its margin. */
function brandMark(size = 28) {
  const doc = new DOMParser().parseFromString(
    `<svg xmlns="${SVG_NS}" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true" class="mark">
      <rect class="mark-seal" x="2" y="2" width="28" height="28" rx="7.500"/>
      <g class="mark-lines" fill="none" stroke-width="2.200" stroke-linecap="round"><path d="M8 10.500h9M8 15.500h9M8 20.500h6"/></g>
      <path class="mark-rule" d="M22.500 9v14" fill="none" stroke-width="2.200" stroke-linecap="round"/>
      <circle class="mark-note" cx="22.500" cy="15.500" r="2.600"/>
    </svg>`,
    "image/svg+xml"
  );
  return document.importNode(doc.documentElement, true);
}
