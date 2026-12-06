// The cover: a wheel of pages, turning slowly on the page as if it stood on it.
//
// The form comes from the 转轮藏, the revolving bookcase of Chinese temples: turn it once and
// you have read everything on it. Here it is sixty sheets of paper hinged on one spine. Each
// carries real type and, in its margin, notes in cinnabar. A glass lens hangs in front; where it
// passes, the notes light up. Select, and the margin answers.
//
// Drawn with WebGPU in real time. Nothing here is a picture of paper: the sheets are bent as
// paper bends (along one direction, never stretched), lit by a studio rendered in Blender, they
// let light through, they shade one another, and their shadows fall on the web page itself.
// Where WebGPU is not available a still takes its place.

const HERO_KEY_DIR = HERO_ASSETS.keyDir;

/* ── a little linear algebra, column-major like WebGPU ── */

const M4 = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  /** Right-handed, depth 0 to 1. `shift` moves the picture sideways without turning the camera. */
  perspective(fovy, aspect, near, far, shiftX = 0, shiftY = 0) {
    const f = 1 / Math.tan(fovy / 2);
    const o = new Float32Array(16);
    o[0] = f / aspect;
    o[5] = f;
    o[8] = -shiftX;
    o[9] = -shiftY;
    o[10] = far / (near - far);
    o[11] = -1;
    o[14] = (near * far) / (near - far);
    return o;
  },
  ortho(l, r, b, t, n, f) {
    const o = new Float32Array(16);
    o[0] = 2 / (r - l);
    o[5] = 2 / (t - b);
    o[10] = 1 / (n - f);
    o[12] = -(r + l) / (r - l);
    o[13] = -(t + b) / (t - b);
    o[14] = n / (n - f);
    o[15] = 1;
    return o;
  },
  lookAt(eye, at, up) {
    const z = V3.norm(V3.sub(eye, at));
    const x = V3.norm(V3.cross(up, z));
    const y = V3.cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V3.dot(x, eye), -V3.dot(y, eye), -V3.dot(z, eye), 1]);
  },
  rotX(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
  },
  rotY(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  },
  rotZ(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  },
  translate(x, y, z) {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  },
};
const V3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm(a) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
};
/** A small deterministic generator, so the cover looks the same every time. */
function heroRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── the pages' type: eight leaves set with real text, drawn once into one texture ── */

// Channels: red is black ink, green is cinnabar (the notes), blue is the grain of the paper.
const HERO_LEAF = { w: 512, h: 732, cols: 4, rows: 2 };
// 《荀子·劝学》: "I once spent a whole day in thought; it was not worth a moment of study."
const HERO_XUNZI = "君子曰学不可以已青取之于蓝而青于蓝冰水为之而寒于水木直中绳輮以为轮其曲中规虽有槁暴不复挺者輮使之然也故木受绳则直金就砺则利君子博学而日参省乎己则知明而行无过矣吾尝终日而思矣不如须臾之所学也吾尝跂而望矣不如登高之博见也登高而招臂非加长也而见者远顺风而呼声非加疾也而闻者彰假舆马者非利足也而致千里假舟楫者非能水也而绝江河君子生非异也善假于物也";

function heroAtlas() {
  const { w: CW, h: CH, cols, rows } = HERO_LEAF;
  const cv = document.createElement("canvas");
  cv.width = CW * cols;
  cv.height = CH * rows;
  const g = cv.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, cv.width, cv.height);
  g.globalCompositeOperation = "lighter";
  const rnd = heroRandom(20261206);
  const INK = "#ff0000";
  const ZHU = "#00ff00";
  const serif = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Songti SC", serif';
  const song = '"Songti SC", "Source Han Serif SC", "Noto Serif CJK SC", STSong, serif';
  const paras = SAMPLES.flatMap((s) => s.blocks.filter((b) => b.type === "p").map((b) => blockText(b))).filter((x) => x.length > 260);
  const notesEn = ["cf. ¶12", "why?", "N.B.", "see ¶3", "the crux", "evidence?", "→ ¶27", "contra"];
  const notesZh = ["此喻最切", "学贵有恒", "不如学也", "善假于物", "此句最要"];

  /** A hand-drawn line: nearly straight, never quite. */
  const stroke = (x0, y0, x1, y1, wobble = 1.2, width = 1.6) => {
    g.strokeStyle = ZHU;
    g.lineWidth = width;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x0, y0);
    const n = 6;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      g.lineTo(x0 + (x1 - x0) * u + (rnd() - 0.5) * wobble, y0 + (y1 - y0) * u + (rnd() - 0.5) * wobble);
    }
    g.stroke();
  };

  const latinLeaf = (index) => {
    const left = 46;
    const right = CW - 108;
    const top = 64;
    const bottom = CH - 74;
    const size = 12.6;
    const lead = 18.6;
    g.fillStyle = INK;
    let y = top;
    if (index === 0) {
      g.font = `600 25px ${serif}`;
      g.fillText("On Thinking", left, y + 14);
      g.fillText("for Oneself", left, y + 44);
      y += 86;
    }
    g.font = `${size}px ${serif}`;
    const space = g.measureText(" ").width;
    const lines = [];
    let p = Math.floor(rnd() * paras.length);
    while (y < bottom) {
      const words = paras[p++ % paras.length].split(/\s+/);
      let line = [];
      let lw = 0;
      let first = true;
      const flush = (justify) => {
        if (!line.length || y >= bottom) return;
        const indent = first ? 16 : 0;
        const avail = right - left - indent;
        const gap = justify && line.length > 1 ? (avail - lw + space * (line.length - 1)) / (line.length - 1) : space;
        let x = left + indent;
        for (const [word, ww] of line) {
          g.fillText(word, x, y);
          x += ww + gap;
        }
        lines.push({ y, x0: left + indent, x1: justify ? right : x - gap });
        y += lead;
        first = false;
        line = [];
        lw = 0;
      };
      for (const word of words) {
        const ww = g.measureText(word).width;
        if (lw + ww > right - left - (first ? 16 : 0) && line.length) flush(true);
        line.push([word, ww]);
        lw += ww + space;
      }
      flush(false);
      y += 5;
    }
    g.font = `10.5px ${serif}`;
    g.textAlign = "center";
    g.fillText(String(12 + index * 7), (left + right) / 2, CH - 40);
    g.textAlign = "left";

    // The reader's hand: an underline, a rule down the margin, a word or two beside it.
    const marks = 2 + Math.floor(rnd() * 3);
    for (let m = 0; m < marks && lines.length > 6; m++) {
      const li = 2 + Math.floor(rnd() * (lines.length - 5));
      const ln = lines[li];
      const a = ln.x0 + (ln.x1 - ln.x0) * rnd() * 0.4;
      const b = a + (ln.x1 - a) * (0.45 + rnd() * 0.55);
      stroke(a, ln.y + 3.4, b, ln.y + 3.4, 0.9, 1.7);
      if (rnd() > 0.35) stroke(a, lines[li + 1].y + 3.4, a + (b - a) * (0.3 + rnd() * 0.5), lines[li + 1].y + 3.4, 0.9, 1.7);
      const span = 2 + Math.floor(rnd() * 4);
      stroke(right + 14, ln.y - 9, right + 14, lines[Math.min(lines.length - 1, li + span)].y + 2, 1.4, 1.5);
      g.fillStyle = ZHU;
      g.font = `italic 12.5px ${serif}`;
      g.fillText(notesEn[Math.floor(rnd() * notesEn.length)], right + 24, ln.y + 3);
      if (rnd() > 0.5) {
        g.beginPath();
        g.arc(right + 28, ln.y + 20, 2.6, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = INK;
      g.font = `${size}px ${serif}`;
    }
  };

  // Set as such a book would be: columns read downward, right to left, with room at the head of
  // the page for notes. That room is the 眉, the "eyebrow"; a note written there is a 眉批.
  const verticalLeaf = (index) => {
    const size = 19;
    const pitch = 33;
    const top = 132;
    const bottom = CH - 58;
    const perCol = Math.floor((bottom - top) / (size + 3));
    const colsN = Math.floor((CW - 80) / pitch);
    let at = (index * 37) % 60;
    g.textAlign = "center";
    for (let c = 0; c < colsN; c++) {
      const x = CW - 54 - c * pitch;
      g.fillStyle = INK;
      g.font = `${size}px ${song}`;
      const dots = rnd() > 0.55 ? { from: Math.floor(rnd() * (perCol - 8)), n: 4 + Math.floor(rnd() * 5) } : null;
      for (let r = 0; r < perCol; r++) {
        const ch = HERO_XUNZI[at++ % HERO_XUNZI.length];
        const y = top + r * (size + 3) + size;
        g.fillText(ch, x, y);
        // 圈点: small red rings beside the characters worth marking.
        if (dots && r >= dots.from && r < dots.from + dots.n) {
          g.strokeStyle = ZHU;
          g.lineWidth = 1.3;
          g.beginPath();
          g.arc(x + 14.5, y - 7, 3.1, 0, Math.PI * 2);
          g.stroke();
        }
      }
      if (dots && rnd() > 0.4) {
        g.fillStyle = ZHU;
        g.font = `600 15px ${song}`;
        const note = notesZh[Math.floor(rnd() * notesZh.length)];
        [...note].forEach((ch, k) => g.fillText(ch, x, 46 + k * 17));
      }
    }
    // The rule that separates the notes at the head from the text below.
    g.fillStyle = INK;
    g.fillRect(40, top - 16, CW - 80, 1.2);
    g.fillRect(40, top - 12, CW - 80, 0.6);
    g.textAlign = "left";
  };

  for (let i = 0; i < cols * rows; i++) {
    g.save();
    g.translate((i % cols) * CW, Math.floor(i / cols) * CH);
    g.beginPath();
    g.rect(0, 0, CW, CH);
    g.clip();
    if (i === 2 || i === 5) verticalLeaf(i);
    else latinLeaf(i);
    g.restore();
  }

  // Grain, in blue: fine noise with the faint laid lines of handmade paper.
  const grain = document.createElement("canvas");
  grain.width = grain.height = 256;
  const gg = grain.getContext("2d");
  const id = gg.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const row = Math.floor(i / 256);
    id.data[i * 4 + 2] = 96 + rnd() * 110 + (row % 7 === 0 ? 18 : 0);
    id.data[i * 4 + 3] = 255;
  }
  gg.putImageData(id, 0, 0);
  g.fillStyle = g.createPattern(grain, "repeat");
  g.fillRect(0, 0, cv.width, cv.height);
  return cv;
}

/* ── shaders ── */

const HERO_WGSL_COMMON = /* wgsl */ `
struct Globals {
  viewProj: mat4x4f,
  view: mat4x4f,
  light: mat4x4f,
  camPos: vec4f,    // w: time
  keyDir: vec4f,    // towards the key light; w: its strength
  keyColor: vec4f,  // w: shadow softness, in texels
  ambient: vec4f,   // rgb: strength of the studio's soft light; w: exposure
  paper: vec4f,     // rgb: paper; w: how much light it lets through
  ink: vec4f,       // rgb: ink; w: how strongly the notes glow
  zhu: vec4f,       // rgb: cinnabar; w: ground (0 paper, 1 ink)
  lens: vec4f,      // xy: centre on screen; z: radius; w: strength
  dof: vec4f,       // x: focus distance; y: aperture; z: near; w: far
  misc: vec4f,      // x: floor height; y: bloom threshold; z: bloom strength; w: pixel scale
  res: vec4f,       // width, height, 1/width, 1/height
  ground: vec4f,    // xz: centre; z: radius; w: strength of what falls on the floor
  sh: array<vec4f, 9>,
}
@group(0) @binding(0) var<uniform> G: Globals;

struct Page {
  model: mat4x4f,
  bend: vec4f,   // curvature, width, height, twist
  rect: vec4f,   // where its leaf is in the type texture
  misc: vec4f,   // seed, glow, presence (0 to 1), unused
}
@group(0) @binding(1) var<storage, read> pages: array<Page>;

/** Interleaved gradient noise: a different value for every pixel, well spread. */
fn ign(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

struct Bent { pos: vec3f, nrm: vec3f }
/**
 * Paper does not stretch, so a sheet can only roll along one direction, like part of a cylinder.
 * q: where on the sheet (x from spine to fore-edge, y from foot to head), each 0 to 1.
 */
fn bendPage(pg: Page, q: vec2f) -> Bent {
  let k = pg.bend.x * (1.0 + pg.bend.w * (q.y - 0.5));
  let s = q.x * pg.bend.y;
  let a = k * s;
  var x = s;
  var z = 0.0;
  if (abs(k) > 0.0001) {
    x = sin(a) / k;
    z = (1.0 - cos(a)) / k;
  }
  var b: Bent;
  b.pos = vec3f(x, (q.y - 0.5) * pg.bend.z, z);
  b.nrm = vec3f(-sin(a), 0.0, cos(a));
  return b;
}
`;

const HERO_WGSL_SHADOW = /* wgsl */ `
${HERO_WGSL_COMMON}
@vertex fn vs(@location(0) q: vec2f, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
  let pg = pages[i];
  let b = bendPage(pg, q);
  // A sheet that has not arrived yet casts no shadow.
  let gone = step(pg.misc.z, 0.02);
  return G.light * pg.model * vec4f(b.pos, 1.0) + vec4f(0.0, 0.0, gone * 4.0, 0.0);
}
`;

const HERO_WGSL_SCENE = /* wgsl */ `
${HERO_WGSL_COMMON}
@group(1) @binding(0) var atlasT: texture_2d<f32>;
@group(1) @binding(1) var atlasS: sampler;
@group(1) @binding(2) var shadowT: texture_depth_2d;
@group(1) @binding(3) var shadowS: sampler_comparison;
@group(1) @binding(4) var envT: texture_2d<f32>;
@group(1) @binding(5) var envS: sampler;

/** The studio's soft light arriving at a surface facing n (nine spherical harmonics, from Blender). */
fn softLight(n: vec3f) -> vec3f {
  return G.sh[0].rgb * 0.282095
    + G.sh[1].rgb * (0.488603 * n.y) + G.sh[2].rgb * (0.488603 * n.z) + G.sh[3].rgb * (0.488603 * n.x)
    + G.sh[4].rgb * (1.092548 * n.x * n.y) + G.sh[5].rgb * (1.092548 * n.y * n.z)
    + G.sh[6].rgb * (0.315392 * (3.0 * n.z * n.z - 1.0)) + G.sh[7].rgb * (1.092548 * n.x * n.z)
    + G.sh[8].rgb * (0.546274 * (n.x * n.x - n.y * n.y));
}

/** How much of the key light reaches a point: 1 lit, 0 in shadow, soft in between. */
fn keyLight(world: vec3f, frag: vec2f) -> f32 {
  let p = G.light * vec4f(world + G.keyDir.xyz * 0.035, 1.0);
  let uv = p.xy * vec2f(0.5, -0.5) + 0.5;
  if (uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0) { return 1.0; }
  let turn = ign(frag) * 6.2831853;
  let texel = G.keyColor.w / f32(textureDimensions(shadowT).x);
  var sum = 0.0;
  for (var i = 0; i < 14; i++) {
    let fi = f32(i) + 0.5;
    let r = sqrt(fi / 14.0) * texel;
    let a = fi * 2.39996323 + turn;
    sum += textureSampleCompareLevel(shadowT, shadowS, uv + vec2f(cos(a), sin(a)) * r, p.z - 0.0012);
  }
  return sum / 14.0;
}

struct PV {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) local: vec2f,
  @location(3) @interpolate(flat) inst: u32,
}

@vertex fn pageVS(@location(0) q: vec2f, @builtin(instance_index) i: u32) -> PV {
  let pg = pages[i];
  let b = bendPage(pg, q);
  let world = pg.model * vec4f(b.pos, 1.0);
  var o: PV;
  o.pos = G.viewProj * world;
  o.world = world.xyz;
  o.normal = (pg.model * vec4f(b.nrm, 0.0)).xyz;
  o.local = q;
  o.inst = i;
  return o;
}

@fragment fn pageFS(in: PV) -> @location(0) vec4f {
  let pg = pages[in.inst];
  var n = normalize(in.normal);
  let v = normalize(G.camPos.xyz - in.world);
  var q = in.local;
  // Printed on both sides: seen from behind, the type still reads the right way round.
  let front = dot(n, v) >= 0.0;
  if (!front) {
    n = -n;
    q.x = 1.0 - q.x;
  }
  let uv = pg.rect.xy + vec2f(q.x, 1.0 - q.y) * pg.rect.zw;
  let t = textureSample(atlasT, atlasS, uv);
  let present = pg.misc.z;
  if (present < 0.999 && present <= ign(in.pos.xy + 17.0)) { discard; }

  let l = G.keyDir.xyz;
  let ndl = dot(n, l);
  let lit = keyLight(in.world, in.pos.xy);
  let grain = 0.93 + 0.14 * t.b;
  var albedo = mix(G.paper.rgb * grain, G.ink.rgb, clamp(t.r * 1.15, 0.0, 1.0));
  albedo = mix(albedo, G.zhu.rgb * 0.82, clamp(t.g * 1.2, 0.0, 1.0));

  // Sheets crowd together at the spine and shade one another there.
  let reach = in.local.x;
  let nook = mix(0.2, 1.0, smoothstep(0.0, 0.62, reach)) * mix(0.82, 1.0, smoothstep(0.0, 0.12, in.local.y));

  let direct = max(ndl, 0.0) * lit;
  // Paper is thin: lit from behind it glows, warmer than the light that entered it.
  let through = max(-ndl, 0.0) * lit * G.paper.w;
  var color = albedo * (softLight(n) * G.ambient.rgb * nook
    + G.keyColor.rgb * G.keyDir.w * (direct + through * vec3f(1.0, 0.86, 0.68)));

  // A faint sheen where the light glances off.
  let hv = normalize(l + v);
  color += G.keyColor.rgb * pow(max(dot(n, hv), 0.0), 26.0) * 0.07 * lit * G.keyDir.w * (1.0 - t.r);

  // The far side of the wheel steps back: dimmer on ink, paler on paper.
  let away = smoothstep(G.dof.x + 0.9, G.dof.x + 4.4, distance(G.camPos.xyz, in.world));
  color = mix(color, mix(color * 0.5 + vec3f(0.47, 0.465, 0.45), color * 0.4, G.zhu.w), away * mix(0.62, 0.88, G.zhu.w));

  // The notes glow; more where the lens is over them.
  let screen = in.pos.xy * G.res.zw;
  let d = (screen - G.lens.xy) * vec2f(G.res.x * G.res.w, 1.0);
  let under = 1.0 - smoothstep(G.lens.z * 0.82, G.lens.z * 1.02, length(d));
  color += G.zhu.rgb * t.g * (G.ink.w * pg.misc.y + under * G.lens.w);

  return vec4f(color, 1.0);
}

struct GV {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
}
@vertex fn floorVS(@builtin(vertex_index) i: u32) -> GV {
  var corner = array<vec2f, 4>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(1.0, 1.0));
  let p = corner[i] * G.ground.z;
  var o: GV;
  o.world = vec3f(G.ground.x + p.x, G.misc.x, G.ground.y + p.y);
  o.pos = G.viewProj * vec4f(o.world, 1.0);
  return o;
}
// The floor is the web page. Nothing is drawn of it but what falls on it: on paper, shadow;
// on ink, a pool of light.
@fragment fn floorFS(in: GV) -> @location(0) vec4f {
  let lit = keyLight(in.world, in.pos.xy);
  let d = length(in.world.xz - G.ground.xy);
  let edge = 1.0 - smoothstep(G.ground.z * 0.5, G.ground.z * 0.98, d);
  let contact = 1.0 - smoothstep(0.25, 2.3, d);
  let shade = clamp(((1.0 - lit) * 0.62 + contact * 0.3) * edge * G.ground.w, 0.0, 0.9);
  let pool = G.keyColor.rgb * lit * edge * edge * (0.02 + contact * 0.05) * G.ground.w;
  let dark = G.zhu.w;
  return mix(vec4f(vec3f(0.07, 0.055, 0.04) * shade, shade), vec4f(pool, shade * 0.6), dark);
}

/* ── the lens: a disc of glass in a cinnabar ring ── */

struct LensU {
  model: mat4x4f,
  opt: vec4f,   // magnification at the centre, at the edge, colour spread, presence
}
@group(2) @binding(0) var<uniform> U: LensU;
@group(2) @binding(1) var behindT: texture_2d<f32>;
@group(2) @binding(2) var behindS: sampler;

/** The studio, in the direction d: the panorama rendered in Blender (RGBM on a square-root curve). */
fn studio(d: vec3f) -> vec3f {
  let u = atan2(d.x, -d.z) / 6.2831853 + 0.5;
  let v = 0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.14159265;
  let t = textureSampleLevel(envT, envS, vec2f(u, v), 0.0);
  return t.rgb * t.rgb * t.a * 16.0;
}

struct LV {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
}
@vertex fn lensVS(@location(0) p: vec3f, @location(1) n: vec3f) -> LV {
  let world = U.model * vec4f(p, 1.0);
  var o: LV;
  o.pos = G.viewProj * world;
  o.world = world.xyz;
  o.normal = (U.model * vec4f(n, 0.0)).xyz;
  return o;
}
@vertex fn lensShadowVS(@location(0) p: vec3f, @location(1) n: vec3f) -> @builtin(position) vec4f {
  return G.light * U.model * vec4f(p, 1.0);
}

// Glass, seen from the front. What is behind it was drawn already; here it is looked up again,
// larger and bent, with its colours parting slightly at the edge. Over that, the studio's lights
// reflect off its two surfaces.
@fragment fn glassFS(in: LV) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let v = normalize(G.camPos.xyz - in.world);
  let axis = normalize(U.model[2].xyz);
  let nv = (G.view * vec4f(n, 0.0)).xyz;
  let screen = in.pos.xy * G.res.zw;
  let rel = screen - G.lens.xy;
  let aspect = G.res.x * G.res.w;
  let edge = clamp(length(rel * vec2f(aspect, 1.0)) / max(G.lens.z, 0.0001), 0.0, 1.0);
  let mag = mix(U.opt.x, U.opt.y, edge * edge);
  let base = G.lens.xy + rel / mag + nv.xy * vec2f(-1.0 / aspect, 1.0) * 0.012 * edge;
  let part = rel * U.opt.z * edge * edge;
  let r = textureSampleLevel(behindT, behindS, base - part, 0.0);
  let g = textureSampleLevel(behindT, behindS, base, 0.0);
  let b = textureSampleLevel(behindT, behindS, base + part, 0.0);
  // Colours part only where all three found something to look at; at an outline against the
  // bare page they would otherwise leave a coloured line.
  let whole = min(r.a, min(g.a, b.a));
  var color = mix(g.rgb, vec3f(r.r, g.g, b.b), whole) * vec3f(0.972, 0.985, 0.98);
  var alpha = g.a;

  // The front surface bulges towards the viewer and shows the studio the right way up. The back
  // one, seen from inside, is hollow: its picture is fainter, cooler, and on the opposite side.
  let ndv = max(dot(n, v), 0.0);
  let fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  let hollow = normalize(2.0 * dot(n, axis) * axis - n);
  let rf = reflect(-v, n);
  let rb = reflect(-v, hollow);
  var front = vec3f(0.0);
  var back = vec3f(0.0);
  for (var i = 0; i < 6; i++) {
    let fi = f32(i);
    let o = vec3f(cos(fi * 2.399), sin(fi * 2.399), cos(fi * 1.7 + 1.0)) * sqrt((fi + 0.5) / 6.0) * 0.045;
    front += studio(normalize(rf + o));
    back += studio(normalize(rb + o));
  }
  let mirror = front / 6.0 * fres + back / 6.0 * vec3f(0.014, 0.018, 0.021);
  // Glass is never quite invisible: it greys what is behind it a little, more towards its edge.
  let body = 0.03 + 0.28 * pow(edge, 6.0);
  color = color * (1.0 - body * 0.6) + vec3f(0.5, 0.56, 0.55) * body * 0.5 * (1.0 - G.zhu.w * 0.7) + mirror;
  alpha = clamp(alpha + body + dot(mirror, vec3f(0.3, 0.5, 0.2)) * 0.8, 0.0, 1.0);
  return vec4f(color, alpha);
}

// The ring: anodised metal the colour of cinnabar. The dye sits in the metal's skin, so it keeps
// its colour in any light; its satin finish spreads the studio into long soft bands.
@fragment fn rimFS(in: LV) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let v = normalize(G.camPos.xyz - in.world);
  let rdir = reflect(-v, n);
  let side = normalize(cross(rdir, vec3f(0.0, 1.0, 0.0)) + vec3f(0.0001, 0.0, 0.0));
  let up = cross(side, rdir);
  var env = vec3f(0.0);
  for (var i = 0; i < 12; i++) {
    let fi = f32(i);
    let o = vec2f(cos(fi * 2.399), sin(fi * 2.399)) * sqrt((fi + 0.5) / 12.0) * 0.2;
    env += studio(normalize(rdir + side * o.x + up * o.y));
  }
  env /= 12.0;
  env = env / (vec3f(1.0) + env * 0.16);
  let base = G.zhu.rgb * vec3f(0.96, 0.9, 0.9);
  let ndv = max(dot(n, v), 0.0);
  let fres = base + (vec3f(1.0) - base) * pow(1.0 - ndv, 5.0) * 0.6;
  let lit = keyLight(in.world, in.pos.xy);
  let l = G.keyDir.xyz;
  // On ink the room is darker, and so is what the ring has to reflect.
  let room = mix(1.0, 0.5, G.zhu.w);
  var color = env * fres * 0.56 * room;
  color += base * softLight(n) * 0.36 * room;
  color += base * G.keyColor.rgb * G.keyDir.w * max(dot(n, l), 0.0) * lit * 0.24;
  let hv = normalize(l + v);
  color += G.keyColor.rgb * G.keyDir.w * pow(max(dot(n, hv), 0.0), 90.0) * 0.6 * fres * lit;
  // And on ink it keeps a little light of its own, the colour of the notes it wakes.
  color += G.zhu.rgb * G.zhu.w * U.opt.w * 0.2;
  return vec4f(color, 1.0);
}
`;

const HERO_WGSL_POST = /* wgsl */ `
${HERO_WGSL_COMMON}
struct FV { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn fullVS(@builtin(vertex_index) i: u32) -> FV {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: FV;
  o.pos = vec4f(p[i], 0.0, 1.0);
  o.uv = p[i] * vec2f(0.5, -0.5) + 0.5;
  return o;
}

@group(1) @binding(0) var srcT: texture_2d<f32>;
@group(1) @binding(1) var srcS: sampler;
@group(1) @binding(2) var auxT: texture_depth_2d;
@group(1) @binding(3) var bloomT: texture_2d<f32>;

const DOF_TAPS = 40;
const DOF_MAX = 13.0;

/**
 * What is drawn at p: x, the radius in pixels it is blurred to; y, how far it is; z, 1 where
 * nothing is drawn at all (bare page is not blurred: there is nothing there to blur).
 */
fn blurAt(p: vec2f) -> vec3f {
  let z = textureLoad(auxT, vec2i(clamp(p, vec2f(0.0), G.res.xy - vec2f(1.0))), 0);
  let d = G.dof.z * G.dof.w / (G.dof.w - z * (G.dof.w - G.dof.z));
  let bare = step(0.99999, z);
  // The far side of the wheel is let go a little sooner than a real lens would.
  let far = 1.0 + 0.8 * smoothstep(G.dof.x + 1.5, G.dof.x + 3.6, d);
  let c = clamp(abs(d - G.dof.x) / d * G.dof.y * far, 0.0, DOF_MAX) * G.misc.w;
  return vec3f(c * (1.0 - bare), d, bare);
}

struct DofOut {
  @location(0) color: vec4f,
  @location(1) blur: vec4f,
}

// Depth of field in one pass. Every point spreads over a disc as wide as its own blur. This looks
// around for the discs that reach the pixel, no further than the widest one nearby, so the samples
// are spent where they count. Whatever those discs leave uncovered stays the pixel's own.
@fragment fn dofFS(in: FV) -> DofOut {
  let pix = in.uv * G.res.xy;
  let own = blurAt(pix);
  let turn = ign(pix) * 6.2831853;
  var reach = own.x;
  for (var i = 0; i < 9; i++) {
    let fi = f32(i) + 0.5;
    let a = fi * 2.39996323 - turn;
    reach = max(reach, blurAt(pix + vec2f(cos(a), sin(a)) * sqrt(fi / 9.0) * DOF_MAX * G.misc.w).x);
  }
  let centre = textureSampleLevel(srcT, srcS, in.uv, 0.0);
  var out: DofOut;
  out.color = centre;
  out.blur = vec4f(0.0);
  if (reach < 0.6) { return out; }

  var acc = vec4f(0.0);
  var cover = 0.0;
  // One sample stands for this much of the disc being searched.
  let each = reach * reach / f32(DOF_TAPS);
  for (var i = 0; i < DOF_TAPS; i++) {
    let fi = f32(i) + 0.5;
    let r = sqrt(fi / f32(DOF_TAPS)) * reach;
    let a = fi * 2.39996323 + turn;
    let o = vec2f(cos(a), sin(a)) * r;
    let there = blurAt(pix + o);
    var c = there.x;
    if (there.z > 0.5) {
      // Bare page beside a sheet is a hole in that sheet: it blurs as the sheet does.
      c = own.x;
    } else if (there.y > own.y) {
      // What lies behind must not bleed over what is in front and sharp.
      c = min(c, own.x * 2.0);
    }
    let w = clamp(c - r + 0.5, 0.0, 1.0) * min(1.0, each / max(c * c, 0.25));
    acc += textureSampleLevel(srcT, srcS, in.uv + o * G.res.zw, 0.0) * w;
    cover += w;
  }
  out.color = (acc + centre * max(1.0 - cover, 0.0)) / max(cover, 1.0);
  out.blur = vec4f(clamp(cover, 0.0, 1.0) * smoothstep(0.6, 1.8, reach));
  return out;
}

// The samples above are turned differently for every pixel, which leaves a fine grain. Where
// something was blurred, and only there, the grain is evened out.
@fragment fn smoothFS(in: FV) -> @location(0) vec4f {
  let s = textureSampleLevel(srcT, srcS, in.uv, 0.0);
  let k = textureSampleLevel(bloomT, srcS, in.uv, 0.0).r;
  if (k <= 0.004) { return s; }
  let o = G.res.zw;
  var b = s * 2.0;
  b += textureSampleLevel(srcT, srcS, in.uv + vec2f(-1.2, -0.4) * o, 0.0);
  b += textureSampleLevel(srcT, srcS, in.uv + vec2f(0.4, -1.2) * o, 0.0);
  b += textureSampleLevel(srcT, srcS, in.uv + vec2f(1.2, 0.4) * o, 0.0);
  b += textureSampleLevel(srcT, srcS, in.uv + vec2f(-0.4, 1.2) * o, 0.0);
  return mix(s, b / 6.0, k);
}

fn bright(c: vec3f) -> vec3f {
  let m = max(c.r, max(c.g, c.b));
  let k = max(m - G.misc.y, 0.0) / max(m, 0.0001);
  return c * k;
}
@fragment fn downFirstFS(in: FV) -> @location(0) vec4f {
  let hp = 0.5 / vec2f(textureDimensions(srcT));
  var s = bright(textureSampleLevel(srcT, srcS, in.uv, 0.0).rgb) * 4.0;
  s += bright(textureSampleLevel(srcT, srcS, in.uv - hp * 2.0, 0.0).rgb);
  s += bright(textureSampleLevel(srcT, srcS, in.uv + hp * 2.0, 0.0).rgb);
  s += bright(textureSampleLevel(srcT, srcS, in.uv + vec2f(hp.x, -hp.y) * 2.0, 0.0).rgb);
  s += bright(textureSampleLevel(srcT, srcS, in.uv - vec2f(hp.x, -hp.y) * 2.0, 0.0).rgb);
  return vec4f(s / 8.0, 1.0);
}
@fragment fn downFS(in: FV) -> @location(0) vec4f {
  let hp = 0.5 / vec2f(textureDimensions(srcT));
  var s = textureSampleLevel(srcT, srcS, in.uv, 0.0).rgb * 4.0;
  s += textureSampleLevel(srcT, srcS, in.uv - hp * 2.0, 0.0).rgb;
  s += textureSampleLevel(srcT, srcS, in.uv + hp * 2.0, 0.0).rgb;
  s += textureSampleLevel(srcT, srcS, in.uv + vec2f(hp.x, -hp.y) * 2.0, 0.0).rgb;
  s += textureSampleLevel(srcT, srcS, in.uv - vec2f(hp.x, -hp.y) * 2.0, 0.0).rgb;
  return vec4f(s / 8.0, 1.0);
}
@fragment fn upFS(in: FV) -> @location(0) vec4f {
  let hp = 0.5 / vec2f(textureDimensions(srcT));
  var s = textureSampleLevel(srcT, srcS, in.uv + vec2f(-hp.x * 2.0, 0.0), 0.0).rgb;
  s += textureSampleLevel(srcT, srcS, in.uv + vec2f(-hp.x, hp.y), 0.0).rgb * 2.0;
  s += textureSampleLevel(srcT, srcS, in.uv + vec2f(0.0, hp.y * 2.0), 0.0).rgb;
  s += textureSampleLevel(srcT, srcS, in.uv + vec2f(hp.x, hp.y), 0.0).rgb * 2.0;
  s += textureSampleLevel(srcT, srcS, in.uv + vec2f(hp.x * 2.0, 0.0), 0.0).rgb;
  s += textureSampleLevel(srcT, srcS, in.uv + vec2f(hp.x, -hp.y), 0.0).rgb * 2.0;
  s += textureSampleLevel(srcT, srcS, in.uv + vec2f(0.0, -hp.y * 2.0), 0.0).rgb;
  s += textureSampleLevel(srcT, srcS, in.uv + vec2f(-hp.x, -hp.y), 0.0).rgb * 2.0;
  return vec4f(s / 12.0, 1.0);
}

// Khronos PBR Neutral: keeps whites white and a red red, which a product shot wants.
fn neutral(color: vec3f) -> vec3f {
  let start = 0.76;
  let x = min(color.r, min(color.g, color.b));
  var off = 0.04;
  if (x < 0.08) { off = x - 6.25 * x * x; }
  var c = color - off;
  let peak = max(c.r, max(c.g, c.b));
  if (peak < start) { return c; }
  let d = 1.0 - start;
  let np = 1.0 - d * d / (peak + d - start);
  c *= np / peak;
  let g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
  return mix(c, vec3f(np), g);
}
fn encode(c: vec3f) -> vec3f {
  let x = clamp(c, vec3f(0.0), vec3f(1.0));
  return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}

@fragment fn finalFS(in: FV) -> @location(0) vec4f {
  let s = textureSampleLevel(srcT, srcS, in.uv, 0.0);
  let glow = textureSampleLevel(bloomT, srcS, in.uv, 0.0).rgb * G.misc.z;
  let a = clamp(s.a, 0.0, 1.0);
  let lin = (s.rgb + glow) * G.ambient.w;
  // Where something is there, its colour is mapped and then weighted by how much of it is there;
  // where nothing is, only light is added to the page behind.
  let solid = encode(neutral(lin / max(a, 0.001))) * a;
  let loose = encode(neutral(lin)) * mix(0.22, 1.0, G.zhu.w);
  var rgb = mix(loose, solid, smoothstep(0.0, 0.1, a));
  rgb += (ign(in.pos.xy + fract(G.camPos.w) * 61.0) - 0.5) * (1.6 / 255.0) * max(a, 0.25);
  return vec4f(max(rgb, vec3f(0.0)), a);
}
`;

/* ── the scene ── */

function createHero(stage) {
  const canvas = h("canvas.hero-canvas");
  stage.appendChild(canvas);
  let disposed = false;
  let theme = resolveTheme();
  let scroll = 0;
  let running = false;
  let raf = 0;
  let frame = null;
  const sc = scope();

  const usePoster = (why) => {
    if (why) console.info("cover: showing the still —", why);
    canvas.remove();
    stage.classList.add("is-still");
    const paint = () => {
      const src = HERO_ASSETS.poster?.[theme] || HERO_ASSETS.poster?.light;
      stage.style.backgroundImage = src ? `url(${src})` : "";
    };
    paint();
    api.theme = (name) => {
      theme = name;
      paint();
    };
  };
  const api = {
    dispose() {
      disposed = true;
      running = false;
      cancelAnimationFrame(raf);
      sc.dispose();
      frame?.destroy?.();
    },
    theme(name) {
      theme = name;
    },
    scroll(p) {
      scroll = p;
    },
    /** For the checks: the state of the renderer. */
    get state() {
      return frame ? frame.info() : { mode: stage.classList.contains("is-still") ? "still" : "starting" };
    },
  };

  // The checks look the renderer up through its stage.
  stage.__hero = api;

  if (!navigator.gpu) {
    usePoster("this browser has no WebGPU");
    return api;
  }

  (async () => {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("no adapter");
    const device = await adapter.requestDevice();
    if (disposed) return device.destroy();
    device.addEventListener("uncapturederror", (e) => console.error("cover:", e.error?.message || e.error));
    device.lost.then((info) => {
      if (!disposed && info.reason !== "destroyed") usePoster("the graphics device was lost");
    });
    const ctx = canvas.getContext("webgpu");
    const format = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device, format, alphaMode: "premultiplied" });

    const N = 60;
    const PAGE = { w: 1.34, h: 1.9, r0: 0.34 };
    const GX = 18;
    const GY = 6;

    /* geometry: one sheet, as a grid fine enough to roll smoothly */
    const verts = new Float32Array((GX + 1) * (GY + 1) * 2);
    for (let y = 0; y <= GY; y++)
      for (let x = 0; x <= GX; x++) {
        verts[(y * (GX + 1) + x) * 2] = x / GX;
        verts[(y * (GX + 1) + x) * 2 + 1] = y / GY;
      }
    const idx = new Uint16Array(GX * GY * 6);
    let k = 0;
    for (let y = 0; y < GY; y++)
      for (let x = 0; x < GX; x++) {
        const a = y * (GX + 1) + x;
        idx.set([a, a + 1, a + GX + 1, a + 1, a + GX + 2, a + GX + 1], k);
        k += 6;
      }
    const vbuf = device.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(vbuf, 0, verts);
    const ibuf = device.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ibuf, 0, idx);

    const GLOBALS = 132;
    const gdata = new Float32Array(GLOBALS);
    const gbuf = device.createBuffer({ size: gdata.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const PSTRIDE = 28;
    const pdata = new Float32Array(N * PSTRIDE);
    const pbuf = device.createBuffer({ size: pdata.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });

    /* textures made once */
    const atlasCanvas = heroAtlas();
    const levels = Math.floor(Math.log2(Math.max(atlasCanvas.width, atlasCanvas.height))) - 2;
    const atlas = device.createTexture({ size: [atlasCanvas.width, atlasCanvas.height], format: "rgba8unorm", mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    let src = atlasCanvas;
    for (let level = 0; level < levels; level++) {
      const w = Math.max(1, atlasCanvas.width >> level);
      const hh = Math.max(1, atlasCanvas.height >> level);
      if (level > 0) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = hh;
        const g2 = c.getContext("2d");
        g2.imageSmoothingQuality = "high";
        g2.drawImage(src, 0, 0, w, hh);
        src = c;
      }
      device.queue.copyExternalImageToTexture({ source: src }, { texture: atlas, mipLevel: level }, [w, hh]);
    }

    const envBytes = Uint8Array.from(atob(HERO_ASSETS.env.src.split(",")[1]), (c) => c.charCodeAt(0));
    const envBitmap = await createImageBitmap(new Blob([envBytes], { type: "image/png" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const env = device.createTexture({ size: [envBitmap.width, envBitmap.height], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    device.queue.copyExternalImageToTexture({ source: envBitmap }, { texture: env, premultipliedAlpha: false }, [envBitmap.width, envBitmap.height]);
    if (disposed) return device.destroy();

    const SHADOW = 2048;
    const shadowTex = device.createTexture({ size: [SHADOW, SHADOW], format: "depth32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    const shadowView = shadowTex.createView();

    const linear = device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    const aniso = device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", maxAnisotropy: 8 });
    const wrapU = device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "repeat", addressModeV: "clamp-to-edge" });
    const compare = device.createSampler({ compare: "less", magFilter: "linear", minFilter: "linear" });

    /* layouts and pipelines */
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const frameBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: VF, buffer: { type: "uniform" } },
        { binding: 1, visibility: VF, buffer: { type: "read-only-storage" } },
      ],
    });
    const sceneBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "depth" } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "comparison" } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    const postBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "depth" } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      ],
    });
    const frameBG = device.createBindGroup({ layout: frameBGL, entries: [{ binding: 0, resource: { buffer: gbuf } }, { binding: 1, resource: { buffer: pbuf } }] });
    const sceneBG = device.createBindGroup({
      layout: sceneBGL,
      entries: [
        { binding: 0, resource: atlas.createView() },
        { binding: 1, resource: aniso },
        { binding: 2, resource: shadowView },
        { binding: 3, resource: compare },
        { binding: 4, resource: env.createView() },
        { binding: 5, resource: wrapU },
      ],
    });

    // While the shadow map is being written it cannot also be read, so that pass gets a stand-in.
    const blankDepth = device.createTexture({ size: [1, 1], format: "depth32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    const sceneBGShadow = device.createBindGroup({
      layout: sceneBGL,
      entries: [
        { binding: 0, resource: atlas.createView() },
        { binding: 1, resource: aniso },
        { binding: 2, resource: blankDepth.createView() },
        { binding: 3, resource: compare },
        { binding: 4, resource: env.createView() },
        { binding: 5, resource: wrapU },
      ],
    });

    const module = (code, label) => {
      const m = device.createShaderModule({ code, label });
      m.getCompilationInfo().then((info) => {
        for (const msg of info.messages) if (msg.type === "error") console.error(`cover shader (${label}) ${msg.lineNum}:${msg.linePos} ${msg.message}`);
      });
      return m;
    };
    const shadowMod = module(HERO_WGSL_SHADOW, "shadow");
    const sceneMod = module(HERO_WGSL_SCENE, "scene");
    const postMod = module(HERO_WGSL_POST, "post");
    const vlayout = [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x2" }] }];
    const HDR = "rgba16float";
    const over = { color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" }, alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" } };
    const add = { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "one", dstFactor: "one" } };

    const shadowPipe = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameBGL] }),
      vertex: { module: shadowMod, entryPoint: "vs", buffers: vlayout },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less", depthBias: 2, depthBiasSlopeScale: 2.4 },
    });
    const sceneLayout = device.createPipelineLayout({ bindGroupLayouts: [frameBGL, sceneBGL] });
    const pagePipe = device.createRenderPipeline({
      layout: sceneLayout,
      vertex: { module: sceneMod, entryPoint: "pageVS", buffers: vlayout },
      fragment: { module: sceneMod, entryPoint: "pageFS", targets: [{ format: HDR }] },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
    });
    const floorPipe = device.createRenderPipeline({
      layout: sceneLayout,
      vertex: { module: sceneMod, entryPoint: "floorVS" },
      fragment: { module: sceneMod, entryPoint: "floorFS", targets: [{ format: HDR, blend: over }] },
      primitive: { topology: "triangle-strip", cullMode: "none" },
      depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
    });
    const postLayout = device.createPipelineLayout({ bindGroupLayouts: [frameBGL, postBGL] });
    const post = (entry, target, blend) =>
      device.createRenderPipeline({
        layout: postLayout,
        vertex: { module: postMod, entryPoint: "fullVS" },
        fragment: { module: postMod, entryPoint: entry, targets: [{ format: target, ...(blend ? { blend } : {}) }] },
        primitive: { topology: "triangle-list" },
      });
    const dofPipe = device.createRenderPipeline({
      layout: postLayout,
      vertex: { module: postMod, entryPoint: "fullVS" },
      fragment: { module: postMod, entryPoint: "dofFS", targets: [{ format: HDR }, { format: "r8unorm" }] },
      primitive: { topology: "triangle-list" },
    });
    const smoothPipe = post("smoothFS", HDR);
    const downFirstPipe = post("downFirstFS", HDR);
    const downPipe = post("downFS", HDR);
    const upPipe = post("upFS", HDR, add);
    const finalPipe = post("finalFS", format);

    /* the lens: a spherical cap of glass and a ring around it, both turned on a lathe */
    const LENS = { r: 0.5, sag: 0.075 };
    const lathe = (profile, seg) => {
      // profile: [radius, z, normalRadial, normalZ] per point; revolved about z
      const v = [];
      const ix = [];
      for (let j = 0; j < profile.length; j++)
        for (let i = 0; i <= seg; i++) {
          const a = (i / seg) * Math.PI * 2;
          const [pr, pz, nr, nz] = profile[j];
          v.push(Math.cos(a) * pr, Math.sin(a) * pr, pz, Math.cos(a) * nr, Math.sin(a) * nr, nz);
        }
      for (let j = 0; j < profile.length - 1; j++)
        for (let i = 0; i < seg; i++) {
          const a = j * (seg + 1) + i;
          ix.push(a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2);
        }
      const vb = device.createBuffer({ size: v.length * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(vb, 0, new Float32Array(v));
      const ib = device.createBuffer({ size: ix.length * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(ib, 0, new Uint32Array(ix));
      return { vb, ib, count: ix.length };
    };
    const sphereR = (LENS.r * LENS.r + LENS.sag * LENS.sag) / (2 * LENS.sag);
    const glassProfile = [];
    for (let j = 0; j <= 28; j++) {
      const pr = (LENS.r * j) / 28;
      const zc = Math.sqrt(sphereR * sphereR - pr * pr);
      glassProfile.push([pr, zc - (sphereR - LENS.sag), pr / sphereR, zc / sphereR]);
    }
    const rimProfile = [];
    for (let j = 0; j <= 40; j++) {
      // A rounded rectangle in section (a superellipse), so the ring has flats that catch the light.
      const a = (j / 40) * Math.PI * 2;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const e = 2 / 4.5;
      const cx = Math.sign(c) * Math.pow(Math.abs(c), e);
      const sy = Math.sign(sn) * Math.pow(Math.abs(sn), e);
      const A = 0.017;
      const B = 0.034;
      const nx = Math.sign(c) * Math.pow(Math.abs(c), 2 - e) / A;
      const ny = Math.sign(sn) * Math.pow(Math.abs(sn), 2 - e) / B;
      const nl = Math.hypot(nx, ny) || 1;
      rimProfile.push([LENS.r + 0.012 + A * cx, B * sy - 0.004, nx / nl, ny / nl]);
    }
    const glassMesh = lathe(glassProfile, 72);
    const rimMesh = lathe(rimProfile, 96);
    const ldata = new Float32Array(20);
    const lbuf = device.createBuffer({ size: ldata.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const lensBGL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: VF, buffer: { type: "uniform" } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    const lensLayout = device.createPipelineLayout({ bindGroupLayouts: [frameBGL, sceneBGL, lensBGL] });
    const lvlayout = [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }, { shaderLocation: 1, offset: 12, format: "float32x3" }] }];
    const lensPipe = (entry) =>
      device.createRenderPipeline({
        layout: lensLayout,
        vertex: { module: sceneMod, entryPoint: "lensVS", buffers: lvlayout },
        fragment: { module: sceneMod, entryPoint: entry, targets: [{ format: HDR }] },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
      });
    const glassPipe = lensPipe("glassFS");
    const rimPipe = lensPipe("rimFS");
    const rimShadowPipe = device.createRenderPipeline({
      layout: lensLayout,
      vertex: { module: sceneMod, entryPoint: "lensShadowVS", buffers: lvlayout },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less", depthBias: 2, depthBiasSlopeScale: 2.4 },
    });

    /* targets that follow the size of the canvas */
    let targets = null;
    const BLOOM_LEVELS = 5;
    let scale = 1;
    function resize() {
      // Drawn at twice the size of a CSS pixel whatever the screen is. On an ordinary screen the
      // browser then averages four samples into each pixel, which is what keeps edges clean there.
      // Never more than a large laptop screen's worth: beyond that it is memory spent on nothing.
      const cw = stage.clientWidth * 2 * scale;
      const ch = stage.clientHeight * 2 * scale;
      const fitPx = Math.sqrt(Math.min(1, 3.7e6 / Math.max(1, cw * ch)));
      const w = Math.max(16, Math.round(cw * fitPx));
      const hh = Math.max(16, Math.round(ch * fitPx));
      if (targets && targets.w === w && targets.h === hh) return;
      targets?.all.forEach((tx) => tx.destroy());
      canvas.width = w;
      canvas.height = hh;
      const make = (tw, th, fmt = HDR) => device.createTexture({ size: [Math.max(1, tw), Math.max(1, th)], format: fmt, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
      const color = make(w, hh);
      const behind = make(w, hh);
      const depth = make(w, hh, "depth32float");
      const dof = make(w, hh);
      const blur = make(w, hh, "r8unorm");
      const bloom = [];
      for (let i = 0; i < BLOOM_LEVELS; i++) bloom.push(make(w >> (i + 1), hh >> (i + 1)));
      const view = (tx) => tx.createView();
      const depthView = view(depth);
      const bg = (a, b) =>
        device.createBindGroup({
          layout: postBGL,
          entries: [
            { binding: 0, resource: view(a) },
            { binding: 1, resource: linear },
            { binding: 2, resource: depthView },
            { binding: 3, resource: view(b || a) },
          ],
        });
      targets = {
        w,
        h: hh,
        all: [color, behind, depth, dof, blur, ...bloom],
        color,
        behind,
        lensBG: device.createBindGroup({ layout: lensBGL, entries: [{ binding: 0, resource: { buffer: lbuf } }, { binding: 1, resource: view(behind) }, { binding: 2, resource: linear }] }),
        colorView: view(color),
        depthView,
        dofView: view(dof),
        blurView: view(blur),
        bloomViews: bloom.map(view),
        dofBG: bg(color),
        smoothBG: bg(dof, blur),
        downBG: [bg(color), ...bloom.slice(0, -1).map((tx) => bg(tx))],
        upBG: bloom.map((tx) => bg(tx)),
        finalBG: bg(color, bloom[0]),
      };
    }

    /* what changes with the ground the page is on */
    const LOOK = {
      light: { key: 1.6, soft: 0.8, exposure: 1.0, through: 0.6, glow: 0.1, floor: 1.0, threshold: 2.8, bloom: 0.2, lens: 1.1 },
      dark: { key: 1.42, soft: 0.16, exposure: 1.02, through: 0.85, glow: 2.2, floor: 1.0, threshold: 0.9, bloom: 0.6, lens: 5.0 },
    };
    const look = { ...LOOK[theme] };

    // Below this width the cover is a strip of its own under the words (hero.css says the same).
    const strip = matchMedia("(max-width: 1000px)");
    const pointer = { x: 0, y: 0, tx: 0, ty: 0, moved: false };
    const lens = { x: 0.17, y: -0.02, vx: 0, vy: 0 };
    sc.on(window, "pointermove", (e) => {
      const r = stage.getBoundingClientRect();
      pointer.moved = e.clientY < r.bottom;
      pointer.tx = clamp(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -1, 1);
      pointer.ty = clamp(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1, -1, 1);
    });

    const t0 = performance.now();
    let last = t0;
    let spin = 0.9;
    let spinVel = 0;
    let lastPx = 0;
    const seeds = Array.from({ length: N }, (_, i) => heroRandom(i * 977 + 5)());
    const seeds2 = Array.from({ length: N }, (_, i) => heroRandom(i * 613 + 91)());
    const leafOf = Array.from({ length: N }, (_, i) => (i * 5 + Math.floor(seeds[i] * 3)) % 8);
    let frames = 0;
    let slow = 0;
    let pace = 0.016;
    const still = reducedMotion();

    function draw(now) {
      if (disposed) return;
      const time = (now - t0) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      resize();
      const T = targets;
      const aspect = T.w / T.h;

      // The ground the page is on can change while the wheel turns; the light follows smoothly.
      const want = LOOK[theme];
      for (const key of Object.keys(look)) look[key] += (want[key] - look[key]) * (still ? 1 : Math.min(1, dt * 4));
      const darkness = clamp((look.glow - LOOK.light.glow) / (LOOK.dark.glow - LOOK.light.glow), 0, 1);

      pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3.2);
      pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3.2);
      // Moving the pointer across gives the wheel a push; it coasts back to its own pace.
      spinVel += (pointer.x - lastPx) * 1.6;
      lastPx = pointer.x;
      spinVel *= Math.exp(-dt * 1.8);
      spin += dt * (still ? 0 : 0.055 + spinVel);

      const intro = still ? 1 : clamp(time / 2.6, 0, 1);
      const ease = (x) => 1 - Math.pow(1 - x, 4);

      /* camera */
      // Beside the words the wheel stands to the right; in a strip of its own it stands in the middle.
      const band = strip.matches;
      const fov = (25 * Math.PI) / 180;
      const tanH = Math.tan(fov / 2);
      const cssW = stage.clientWidth;
      const shiftX = band ? 0.1 : 0.4 + Math.min(0.08, Math.max(0, aspect - 1.6) * 0.06) + clamp((1240 - cssW) / 240, 0, 1) * 0.06;
      const shiftY = band ? 0.0 : 0.02;
      const fit = band ? Math.max(7.9, 4.9 / (tanH * 2 * aspect)) : Math.max(8.4, 5.0 / (tanH * 2 * Math.min(aspect, 1.9)));
      const dist = fit * 1.07 * (1 + scroll * 0.25) * (1.14 - 0.14 * ease(intro));
      const az = 0.22 + pointer.x * 0.1;
      const el = 0.44 - pointer.y * 0.05 + scroll * 0.12;
      const target = [0, -0.16, 0];
      const eye = [target[0] + Math.sin(az) * Math.cos(el) * dist, target[1] + Math.sin(el) * dist, target[2] + Math.cos(az) * Math.cos(el) * dist];
      const view = M4.lookAt(eye, target, [0, 1, 0]);
      const near = 1;
      const far = 40;
      const proj = M4.perspective(fov, aspect, near, far, shiftX, shiftY);
      const viewProj = M4.mul(proj, view);
      // Everything on screen is measured from the centre of the window, the lens included.

      /* the lens: it hangs between the eye and the pages, and follows the pointer across them */
      const zAxis = V3.norm(V3.sub(eye, target));
      const xAxis = V3.norm(V3.cross([0, 1, 0], zAxis));
      const yAxis = V3.cross(zAxis, xAxis);
      // At rest the lens hangs over the sheets on the left; it goes wherever the pointer is over the wheel.
      const rest = [shiftX - (band ? 0.36 : 0.235), -0.02];
      const reachL = shiftX - (band ? 0.62 : 0.42);
      const over = pointer.moved && pointer.tx > reachL - 0.1 && pointer.tx < 0.96 && Math.abs(pointer.ty) < 0.9;
      const want2 = over ? [clamp(pointer.tx, reachL, 0.84), clamp(-pointer.ty, -0.62, 0.66)] : rest;
      lens.vx += ((want2[0] - lens.x) * 46 - lens.vx * 11) * dt;
      lens.vy += ((want2[1] - lens.y) * 46 - lens.vy * 11) * dt;
      lens.x += lens.vx * dt;
      lens.y += lens.vy * dt;
      const lensDist = dist - 2.35;
      const lx = ((lens.x - shiftX) * lensDist * tanH) * aspect;
      const ly = (lens.y - shiftY) * lensDist * tanH;
      const lensPos = V3.add(V3.add(V3.add(eye, V3.scale(xAxis, lx)), V3.scale(yAxis, ly)), V3.scale(zAxis, -lensDist));
      // It arrives after the book has opened, and settles with a small overshoot.
      const arrive = clamp((time - 1.5) / 0.9, 0, 1);
      const grow = still ? 1 : arrive === 0 ? 0 : 1 - Math.pow(1 - arrive, 3) * Math.cos(arrive * 7.5);
      const bob = still ? 0 : Math.sin(time * 0.8) * 0.018;
      // Leaning into its own movement, as something held by hand would.
      const tiltY = clamp(-lens.vx * 0.22, -0.5, 0.5) + 0.02;
      const tiltX = clamp(lens.vy * 0.22, -0.5, 0.5) + 0.03;
      const basis = new Float32Array([xAxis[0], xAxis[1], xAxis[2], 0, yAxis[0], yAxis[1], yAxis[2], 0, zAxis[0], zAxis[1], zAxis[2], 0, lensPos[0], lensPos[1] + bob, lensPos[2], 1]);
      const lensModel = M4.mul(basis, M4.mul(M4.rotY(tiltY), M4.mul(M4.rotX(tiltX), new Float32Array([grow, 0, 0, 0, 0, grow, 0, 0, 0, 0, grow, 0, 0, 0, 0, 1]))));
      ldata.set(lensModel, 0);
      ldata.set([1.42, 1.16, 0.012, grow], 16);
      device.queue.writeBuffer(lbuf, 0, ldata);
      const lensU = [(lens.x + 1) / 2, (1 - lens.y) / 2 - (bob / (2 * lensDist * tanH)), (LENS.r * grow) / (2 * lensDist * tanH), look.lens * grow];

      /* light */
      const L = V3.norm(HERO_KEY_DIR);
      const lightView = M4.lookAt(V3.scale(L, 12), [0.5, -0.4, -0.3], [0, 1, 0]);
      const light = M4.mul(M4.ortho(-4.4, 4.4, -4.4, 4.4, 1, 26), lightView);

      /* pages */
      const tiltM = M4.mul(M4.rotX(-0.035 + pointer.y * 0.02), M4.rotZ(0.03 + pointer.x * 0.02));
      const TAU = Math.PI * 2;
      for (let i = 0; i < N; i++) {
        const f = i / N;
        // The book opens: sheets leave the stack one after another until they stand all the way round.
        const open = ease(clamp(intro * 1.35 - f * 0.35, 0, 1));
        const ang = spin + f * TAU * open + f * 0.05 + (seeds2[i] - 0.5) * 0.07 * open;
        const s1 = seeds[i];
        const lift = Math.sin(time * 0.5 + i * 0.9) * 0.012;
        const model = M4.mul(tiltM, M4.mul(M4.rotY(ang), M4.mul(M4.translate(PAGE.r0, lift, 0), M4.rotX((s1 - 0.5) * 0.05))));
        const o = i * PSTRIDE;
        pdata.set(model, o);
        const flutter = still ? 0 : Math.sin(time * 0.62 + i * 1.31) * 0.07 + Math.sin(time * 0.27 + i * 0.37) * 0.05;
        pdata[o + 16] = (0.36 + (s1 - 0.5) * 0.22 + flutter) * (0.25 + 0.75 * open);
        pdata[o + 17] = PAGE.w * (0.95 + s1 * 0.07);
        pdata[o + 18] = PAGE.h * (0.972 + seeds2[i] * 0.04);
        pdata[o + 19] = (s1 - 0.5) * 0.5;
        const leaf = leafOf[i];
        pdata[o + 20] = (leaf % HERO_LEAF.cols) / HERO_LEAF.cols;
        pdata[o + 21] = Math.floor(leaf / HERO_LEAF.cols) / HERO_LEAF.rows;
        pdata[o + 22] = 1 / HERO_LEAF.cols;
        pdata[o + 23] = 1 / HERO_LEAF.rows;
        pdata[o + 24] = s1;
        pdata[o + 25] = 0.6 + 0.4 * Math.sin(time * 0.9 + i * 2.1) ** 2;
        pdata[o + 26] = clamp(intro * 3 - f * 0.6, 0, 1);
        pdata[o + 27] = 0;
      }
      device.queue.writeBuffer(pbuf, 0, pdata);

      /* everything the shaders are told */
      const pixel = T.h / 900;
      gdata.set(viewProj, 0);
      gdata.set(view, 16);
      gdata.set(light, 32);
      gdata.set([eye[0], eye[1], eye[2], time], 48);
      gdata.set([L[0], L[1], L[2], look.key], 52);
      gdata.set([1.0, 0.965, 0.915, 3.4], 56);
      gdata.set([look.soft, look.soft, look.soft, look.exposure], 60);
      gdata.set([0.905, 0.89, 0.855, look.through], 64);
      gdata.set([0.105, 0.098, 0.09, look.glow], 68);
      const mixTo = (a, b) => a + (b - a) * darkness;
      gdata.set([mixTo(0.66, 1.0), mixTo(0.062, 0.14), mixTo(0.02, 0.05), darkness], 72);
      gdata.set(lensU, 76);
      // Focus is on the lens: what is seen through it is sharp, and the wheel falls off behind.
      gdata.set([lensDist + 0.55, 15 * (0.6 + 0.4 * ease(intro)), near, far], 80);
      gdata.set([-PAGE.h / 2 - 0.02, look.threshold, look.bloom, pixel], 84);
      gdata.set([T.w, T.h, 1 / T.w, 1 / T.h], 88);
      gdata.set([0.25, -0.15, 5.6, look.floor * clamp(intro * 1.6 - 0.2, 0, 1)], 92);
      for (let i = 0; i < 9; i++) gdata.set([...HERO_ASSETS.sh[i], 0], 96 + i * 4);
      device.queue.writeBuffer(gbuf, 0, gdata);

      const enc = device.createCommandEncoder();
      {
        const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadowView, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" } });
        p.setPipeline(shadowPipe);
        p.setBindGroup(0, frameBG);
        p.setVertexBuffer(0, vbuf);
        p.setIndexBuffer(ibuf, "uint16");
        p.drawIndexed(idx.length, N);
        if (grow > 0.02) {
          p.setPipeline(rimShadowPipe);
          p.setBindGroup(1, sceneBGShadow);
          p.setBindGroup(2, T.lensBG);
          p.setVertexBuffer(0, rimMesh.vb);
          p.setIndexBuffer(rimMesh.ib, "uint32");
          p.drawIndexed(rimMesh.count);
        }
        p.end();
      }
      {
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: T.colorView, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: "clear", storeOp: "store" }],
          depthStencilAttachment: { view: T.depthView, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
        });
        p.setBindGroup(0, frameBG);
        p.setBindGroup(1, sceneBG);
        p.setPipeline(pagePipe);
        p.setVertexBuffer(0, vbuf);
        p.setIndexBuffer(ibuf, "uint16");
        p.drawIndexed(idx.length, N);
        p.setPipeline(floorPipe);
        p.draw(4);
        p.end();
      }
      if (grow > 0.02) {
        // What is behind the lens has been drawn; keep a copy for the glass to look through.
        enc.copyTextureToTexture({ texture: T.color }, { texture: T.behind }, [T.w, T.h]);
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: T.colorView, loadOp: "load", storeOp: "store" }],
          depthStencilAttachment: { view: T.depthView, depthLoadOp: "load", depthStoreOp: "store" },
        });
        p.setBindGroup(0, frameBG);
        p.setBindGroup(1, sceneBG);
        p.setBindGroup(2, T.lensBG);
        p.setPipeline(glassPipe);
        p.setVertexBuffer(0, glassMesh.vb);
        p.setIndexBuffer(glassMesh.ib, "uint32");
        p.drawIndexed(glassMesh.count);
        p.setPipeline(rimPipe);
        p.setVertexBuffer(0, rimMesh.vb);
        p.setIndexBuffer(rimMesh.ib, "uint32");
        p.drawIndexed(rimMesh.count);
        p.end();
      }
      const full = (pipe, view, bg, load = "clear") => {
        const p = enc.beginRenderPass({ colorAttachments: [{ view, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: load, storeOp: "store" }] });
        p.setPipeline(pipe);
        p.setBindGroup(0, frameBG);
        p.setBindGroup(1, bg);
        p.draw(3);
        p.end();
      };
      {
        const none = { r: 0, g: 0, b: 0, a: 0 };
        const p = enc.beginRenderPass({
          colorAttachments: [
            { view: T.dofView, clearValue: none, loadOp: "clear", storeOp: "store" },
            { view: T.blurView, clearValue: none, loadOp: "clear", storeOp: "store" },
          ],
        });
        p.setPipeline(dofPipe);
        p.setBindGroup(0, frameBG);
        p.setBindGroup(1, T.dofBG);
        p.draw(3);
        p.end();
      }
      // The evened-out picture goes back into the first target, which is free again by now.
      full(smoothPipe, T.colorView, T.smoothBG);
      for (let i = 0; i < BLOOM_LEVELS; i++) full(i === 0 ? downFirstPipe : downPipe, T.bloomViews[i], T.downBG[i]);
      for (let i = BLOOM_LEVELS - 1; i > 0; i--) full(upPipe, T.bloomViews[i - 1], T.upBG[i], "load");
      full(finalPipe, ctx.getCurrentTexture().createView(), T.finalBG);
      device.queue.submit([enc.finish()]);

      // If the machine cannot keep up, draw fewer pixels rather than fewer frames.
      frames++;
      if (frames > 40) {
        pace += (dt - pace) * 0.06;
        slow = pace > 0.024 ? slow + dt : Math.max(0, slow - dt * 0.5);
        if (slow > 1.4 && scale > 0.45) {
          scale = Math.max(0.45, scale * 0.8);
          slow = 0;
          pace = 0.016;
        }
      }
      if (!stage.dataset.live) stage.dataset.live = "1";
      if (running && !still) raf = requestAnimationFrame(draw);
    }

    const start = () => {
      if (running || disposed) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(draw);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    // The wheel only turns while it can be seen.
    const io = new IntersectionObserver((entries) => (entries[0].isIntersecting && !document.hidden ? start() : stop()), { threshold: 0.02 });
    io.observe(stage);
    sc.add(() => io.disconnect());
    sc.on(document, "visibilitychange", () => (document.hidden ? stop() : stage.getBoundingClientRect().bottom > 0 && start()));
    const ro = new ResizeObserver(() => {
      if (still && !disposed) requestAnimationFrame(draw);
    });
    ro.observe(stage);
    sc.add(() => ro.disconnect());

    frame = {
      destroy() {
        stop();
        targets?.all.forEach((tx) => tx.destroy());
        setTimeout(() => device.destroy(), 0);
      },
      info: () => ({ mode: "webgpu", frames, scale, width: targets?.w, height: targets?.h, lens: [lens.x, lens.y], ground: look.glow, strip: strip.matches, adapter: adapter.info?.description || adapter.info?.vendor || "" }),
    };
    if (still) {
      // Nothing moves for a reader who asked for stillness; the picture is redrawn only when the
      // ground under it changes.
      requestAnimationFrame(draw);
      api.theme = (name) => {
        theme = name;
        if (!disposed) requestAnimationFrame(draw);
      };
    } else start();
  })().catch((e) => {
    console.warn("cover: WebGPU could not start", e);
    if (!disposed) usePoster(String(e?.message || e));
  });

  return api;
}
