// Node generator for hand-drawn-style Excalidraw sketchnotes (not an in-Obsidian ExcalidrawAutomate script).
// Usage (from the vault root):  node "Excalidraw/Scripts/build-sketchnote.js" "Python Functions 101 - Sketchnote.excalidraw.md"
// Style rules it follows: Excalidraw/Excalidraw Drawing Guide.md. Copy it and swap the content sections to make a new sketchnote.
const fs = require("fs");
const OUT = process.argv[2];

// ---------- deterministic randomness ----------
let s = 20261210;
const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const seed = () => Math.floor(rand() * 2e9);
const jit = (n) => (rand() * 2 - 1) * n;

// ---------- palette ----------
const INK = "#1e1e1e", GRAY = "#868e96", BLUE = "#1971c2", BLUE_FILL = "#a5d8ff",
  BLUE_WASH = "#e7f5ff", BLUE_MID = "#4dabf7", RED = "#e03131", RED_FILL = "#ffc9c9",
  RED_WASH = "#fff5f5", YELLOW = "#ffec99", STICKY = "#fff3bf", GRAY_FILL = "#e9ecef",
  GRAY_SHADOW = "#ced4da";
const FONT = { hand: 5, code: 3, title: 7 };
const CHAR = { 5: 0.55, 3: 0.6, 7: 0.5 };

const els = [];
const texts = []; // for Text Elements section + overlap checks
let idn = 0;
const mkid = (p) => p.slice(0, 3) + (++idn).toString(36).padStart(5, "0"); // always 8 chars, unique

function base(type, x, y, w, h, o = {}) {
  return {
    id: o.id || mkid(type.slice(0, 3)), type, x, y, width: w, height: h,
    angle: o.angle || 0, strokeColor: o.stroke || INK, backgroundColor: o.fill || "transparent",
    fillStyle: o.fillStyle || "solid", strokeWidth: o.sw ?? 2, strokeStyle: o.dash || "solid",
    roughness: o.rough ?? 1, opacity: o.opacity ?? 100, groupIds: o.groups || [], frameId: null,
    index: null, roundness: o.round === undefined ? null : o.round, seed: seed(), version: 1,
    versionNonce: seed(), isDeleted: false, boundElements: null, updated: 1765400000000,
    link: null, locked: false,
  };
}
const push = (e) => (els.push(e), e);
const rect = (x, y, w, h, o = {}) => push(base("rectangle", x, y, w, h, { round: { type: 3 }, ...o }));
const ellipse = (x, y, w, h, o = {}) => push(base("ellipse", x, y, w, h, { round: { type: 2 }, ...o }));

function measure(str, size, font) {
  const lines = str.split("\n");
  return { w: Math.max(...lines.map((l) => l.length)) * size * CHAR[font], h: lines.length * size * 1.25 };
}
function text(x, y, str, o = {}) {
  const size = o.size || 20, font = o.font || FONT.hand;
  const m = measure(str, size, font);
  const e = base("text", x, y, m.w, m.h, { stroke: o.color || INK, angle: o.angle, rough: 1 });
  Object.assign(e, {
    text: str, originalText: str, fontSize: size, fontFamily: font, textAlign: o.align || "left",
    verticalAlign: "top", containerId: null, lineHeight: 1.25, autoResize: true,
  });
  texts.push({ e, free: true, tag: o.tag || str.slice(0, 18) });
  return push(e);
}
function bound(container, str, o = {}) {
  const size = o.size || 20, font = o.font || FONT.hand;
  const m = measure(str, size, font);
  const e = base("text", container.x + (container.width - m.w) / 2, container.y + (container.height - m.h) / 2,
    m.w, m.h, { stroke: o.color || INK, angle: container.angle });
  Object.assign(e, {
    text: str, originalText: str, fontSize: size, fontFamily: font, textAlign: "center",
    verticalAlign: "middle", containerId: container.id, lineHeight: 1.25, autoResize: true,
  });
  container.boundElements = [...(container.boundElements || []), { type: "text", id: e.id }];
  if (m.w > container.width - 12 || m.h > container.height - 8)
    console.warn(`OVERFLOW bound text "${str.slice(0, 20)}" in ${container.id}: ${m.w.toFixed(0)}x${m.h.toFixed(0)} vs ${container.width}x${container.height}`);
  texts.push({ e, free: false });
  return push(e);
}
function bbox(pts) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
function line(x, y, pts, o = {}) {
  const b = bbox(pts);
  const e = base("line", x, y, b.w, b.h, { round: o.curve ? { type: 2 } : null, ...o });
  Object.assign(e, { points: pts, startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null, polygon: !!o.polygon });
  return push(e);
}
function arrow(x, y, pts, o = {}) {
  const b = bbox(pts);
  const e = base("arrow", x, y, b.w, b.h, { round: { type: 2 }, ...o });
  Object.assign(e, {
    points: pts, startBinding: null, endBinding: null, startArrowhead: o.startHead || null,
    endArrowhead: o.endHead === undefined ? "arrow" : o.endHead, elbowed: false,
  });
  const bind = (shape, fp, key) => {
    e[key] = { elementId: shape.id, mode: "orbit", fixedPoint: fp };
    shape.boundElements = [...(shape.boundElements || []), { type: "arrow", id: e.id }];
  };
  if (o.from) bind(o.from, o.fromPt, "startBinding");
  if (o.to) bind(o.to, o.toPt, "endBinding");
  return push(e);
}
// hand-drawn stroke: densify the path and jitter it
function freedraw(x, y, path, o = {}) {
  const pts = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i], [bx, by] = path[i + 1];
    const steps = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 6));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      pts.push([ax + (bx - ax) * t + jit(0.8), ay + (by - ay) * t + jit(0.8)]);
    }
  }
  pts.push(path[path.length - 1]);
  const [x0, y0] = pts[0];
  const rel = pts.map(([px, py]) => [+(px - x0).toFixed(2), +(py - y0).toFixed(2)]);
  const b = bbox(rel);
  const e = base("freedraw", x + x0, y + y0, b.w, b.h, { sw: o.sw ?? 2, stroke: o.stroke || BLUE });
  Object.assign(e, { points: rel, pressures: [], simulatePressure: true });
  return push(e);
}
const check = (x, y, c = BLUE) => freedraw(x, y, [[0, 9], [6, 16], [19, -3]], { stroke: c, sw: 2 });
const underline = (x, y, w, c = BLUE, sw = 2) =>
  freedraw(x, y, [[0, 0], [w * 0.35, 1.5], [w * 0.7, -1], [w, 1]], { stroke: c, sw: w < 90 ? Math.min(sw, 1.5) : sw });
const shadow = (x, y, w, h, o = {}) =>
  rect(x + (o.dx ?? 7), y + (o.dy ?? 7), w, h, { fill: o.color || INK, stroke: o.color || INK, angle: o.angle, round: o.round, sw: 1 });

// ======================= TITLE =======================
rect(48, 66, 575, 50, { fill: YELLOW, stroke: "transparent", angle: -0.012, round: null });
text(60, 42, "Python Functions 101", { size: 56, font: FONT.title, tag: "title" });
text(62, 126, "a function = a little machine: build it once, use it forever", { size: 22 });
text(62, 166, "def is a statement: running it creates a function object and binds it to the name", { size: 16, color: GRAY });

// ======================= HERO: the function machine =======================
text(60, 262, "ARGUMENTS\nthe actual values\nyou pass in", { size: 18, color: GRAY });
const inVals = text(72, 380, "5, 3", { size: 40, angle: -0.03 });
shadow(320, 300, 380, 220, { round: { type: 3 } });
const machine = rect(320, 300, 380, 220, { fill: BLUE_FILL, sw: 4, fillStyle: "solid" });
text(342, 372, 'def add(a, b):\n    """Add two numbers."""\n    return a + b', { size: 22, font: FONT.code, tag: "machine code" });
arrow(168, 405, [[0, 0], [72, -16], [150, 1]], { to: machine, toPt: [0, 0.5001], sw: 2 });

// gear on the machine's bottom-right corner
const gx = 690, gy = 520;
for (let i = 0; i < 8; i++) {
  const a = (i * Math.PI) / 4 + 0.2;
  line(gx + Math.cos(a) * 32, gy + Math.sin(a) * 32, [[0, 0], [Math.cos(a) * 14, Math.sin(a) * 14]], { sw: 4 });
}
ellipse(gx - 34, gy - 34, 68, 68, { fill: "#ffffff", sw: 2 });
ellipse(gx - 11, gy - 11, 22, 22, { fill: BLUE_FILL, sw: 2 });

// anatomy callouts (gray leader lines pointing into the code)
text(304, 240, "keyword", { size: 18, color: GRAY });
line(348, 264, [[0, 0], [4, 104]], { stroke: GRAY, sw: 1, curve: true });
text(402, 224, "name", { size: 18, color: GRAY });
line(418, 248, [[0, 0], [-6, 120]], { stroke: GRAY, sw: 1 });
text(470, 208, "parameters (a, b) = empty boxes", { size: 18, color: GRAY });
line(510, 232, [[0, 0], [-25, 60], [-38, 136]], { stroke: GRAY, sw: 1, curve: true });
text(716, 300, ":  + indent = the body", { size: 18, color: GRAY });
line(712, 314, [[0, 0], [-80, 38], [-158, 70]], { stroke: GRAY, sw: 1, curve: true });

// output
const result = ellipse(856, 385, 92, 92, { fill: YELLOW, sw: 2, angle: 0.05 });
bound(result, "8", { size: 44 });
arrow(702, 430, [[0, 0], [74, 18], [152, 2]], { from: machine, toPt: [0, 0.5001], fromPt: [1, 0.59], to: result, sw: 2, stroke: BLUE });
text(736, 372, "return", { size: 26, color: BLUE, tag: "return label" });
text(800, 492, "hands the value back:\nstore it, reuse it", { size: 18 });
text(330, 552, "no return?  you get None", { size: 20, color: RED });
underline(545, 580, 54, RED, 2);
text(330, 592, "return also exits the function right away", { size: 18, color: GRAY });
text(330, 620, "return a, b  →  one tuple (a, b);  unpack with  x, y = f()", { size: 16, color: GRAY });

// ======================= WHY FUNCTIONS (top right) =======================
text(1110, 44, "Why bother?", { size: 30, angle: 0.015 });
underline(1108, 90, 186, BLUE, 3);
const why = [
  "reuse  — write once, call many times",
  "organize  — big problem → small pieces",
  "maintain  — fix a bug in ONE place",
  "abstract  — use it without knowing the inside",
];
why.forEach((t, i) => { check(1110, 112 + i * 40); text(1146, 110 + i * 40, t, { size: 20 }); });

// ======================= PRINT vs RETURN (right) =======================
text(1110, 318, "print()  vs  return", { size: 30 });
line(1420, 378, [[0, 0], [3, 120], [-2, 236]], { dash: "dashed", stroke: GRAY, sw: 1, curve: true });
// left: screen icon
const screen = rect(1130, 388, 120, 80, { fill: GRAY_FILL, sw: 2, round: null });
bound(screen, "8", { size: 32 });
line(1190, 468, [[0, 0], [0, 18]], { sw: 2 });
line(1162, 488, [[0, 0], [56, 1]], { sw: 2 });
text(1270, 400, "shows it\non screen", { size: 20 });
text(1120, 510, "a = calculate_print(5, 3)\nprint(a)  →  None", { size: 16, font: FONT.code, tag: "print code" });
ellipse(1236, 524, 58, 32, { stroke: RED, sw: 2, angle: -0.07 });
text(1120, 568, "…then it's gone", { size: 18, color: GRAY });
text(1120, 596, "print() itself returns None", { size: 16, color: GRAY });
// right: value handed back
const box = rect(1450, 392, 92, 72, { fill: BLUE_FILL, sw: 2, angle: -0.04 });
bound(box, "8", { size: 32 });
text(1570, 400, "gives it\nback to you", { size: 20 });
text(1440, 510, "b = calculate_return(5, 3)\nb * 2  →  16", { size: 16, font: FONT.code, tag: "return code" });
underline(1528, 552, 34, BLUE, 2);
text(1440, 568, "use it in expressions", { size: 18, color: GRAY });

// ======================= ARGUMENT TYPES (left) =======================
text(60, 668, "Ways to pass arguments", { size: 30 });
const notes = [
  [50, 730, -0.03, "POSITIONAL\nmatched by order\n\nintro('Ali', 25)"],
  [282, 720, 0.02, "KEYWORD\nmatched by name\n\nintro(age=25,\n      name='Ali')"],
  [514, 734, -0.015, "DEFAULT\nused if you skip it\n\ngreeting='Hello'"],
];
notes.forEach(([x, y, a, t]) => {
  shadow(x, y, 206, 150, { color: GRAY_SHADOW, dx: 5, dy: 6, angle: a, round: null });
  const n = rect(x, y, 206, 150, { fill: STICKY, sw: 1, angle: a, round: null });
  bound(n, t, { size: 18 });
});
text(60, 904, "rules: positional before keyword · defaults after non-defaults", { size: 18, color: GRAY });
text(60, 932, "keyword argument followed by a positional one  →  SyntaxError", { size: 16, color: GRAY });

// ======================= MUTABLE DEFAULT TRAP (bottom left) =======================
rect(50, 975, 672, 248, { fill: RED_WASH, stroke: RED, dash: "dashed", sw: 2 });
line(76, 1000, [[30, 0], [60, 52], [0, 52], [30, 0]], { polygon: true, fill: RED_FILL, stroke: RED, sw: 2, fillStyle: "cross-hatch" });
text(101, 1012, "!", { size: 30, color: RED });
text(152, 1006, "Gotcha: mutable defaults", { size: 26, color: RED });
text(80, 1066, "def add_item(item, my_list=[]):\n    my_list.append(item)\n    return my_list", { size: 16, font: FONT.code, tag: "trap code" });
text(420, 1062, "the [ ] is built ONCE,\nwhen def runs —\nevery call shares it!", { size: 18 });
text(420, 1134, "inspect: add_item.__defaults__", { size: 14, font: FONT.code, color: GRAY, tag: "defaults ptr" });
underline(584, 1085, 50, RED, 2);
check(80, 1158, BLUE);
text(112, 1160, "my_list=None  →  if my_list is None: my_list = []", { size: 16, font: FONT.code, tag: "trap fix" });
text(112, 1186, "make a fresh list inside the function", { size: 18, color: GRAY });

// ======================= *ARGS / **KWARGS (middle) =======================
text(770, 668, "*args  &  **kwargs", { size: 30 });
text(772, 708, "accept any number of extras", { size: 18, color: GRAY });
// funnel A: positional extras -> tuple
[[800, 758, "1"], [852, 746, "2"], [906, 762, "3"]].forEach(([x, y, t]) => {
  const c = ellipse(x, y, 40, 40, { fill: BLUE_WASH, stroke: BLUE, sw: 2 });
  bound(c, t, { size: 18 });
});
const funnel = [[0, 0], [170, 0], [105, 70], [105, 105], [65, 105], [65, 70], [0, 0]];
line(790, 812, funnel, { polygon: true, fill: GRAY_FILL, fillStyle: "hachure", sw: 2 });
arrow(875, 920, [[0, 0], [2, 18], [0, 38]], { sw: 2 });
text(790, 964, "args = (1, 2, 3)", { size: 18, font: FONT.code, tag: "args result" });
text(838, 990, "a tuple", { size: 18, color: GRAY });
// funnel B: keyword extras -> dict
text(1042, 758, "name='Ali'", { size: 14, font: FONT.code, angle: -0.06 });
text(1166, 772, "age=25", { size: 14, font: FONT.code, angle: 0.05 });
line(1040, 812, funnel, { polygon: true, fill: GRAY_FILL, fillStyle: "hachure", sw: 2 });
arrow(1125, 920, [[0, 0], [-2, 18], [0, 38]], { sw: 2 });
text(1012, 964, "kwargs = {'name': 'Ali',\n          'age': 25}", { size: 16, font: FONT.code, tag: "kwargs result" });
text(1100, 1010, "a dict", { size: 18, color: GRAY });
// order strip with numbered badges
text(784, 1080, "order:", { size: 18, color: GRAY });
const cw = 18 * 0.6;
let tx = 846;
[["def f(", "", 0], ["a,", "a", 1], ["*args,", "*args", 2], ["c=1,", "c=1", 3], ["**kwargs)", "**kwargs", 4]].forEach(([tok, core, n]) => {
  text(tx, 1078, tok, { size: 18, font: FONT.code, tag: "sig " + tok });
  if (n) {
    const b = ellipse(tx + (core.length * cw) / 2 - 14, 1044, 28, 28, { fill: BLUE, stroke: BLUE, sw: 1 });
    bound(b, String(n), { size: 14, color: "#ffffff" });
  }
  tx += tok.length * cw + cw * 1.2;
});
text(786, 1116, "call f(*lst, **dct) to spread them back out", { size: 18, color: GRAY });
text(786, 1144, "parameters after *args are keyword-only (c=...)", { size: 16, color: GRAY });

// ======================= SCOPE (right) =======================
text(1352, 668, "Scope", { size: 30 });
underline(1350, 708, 82, BLUE, 3);
rect(1350, 724, 384, 330, { dash: "dashed", sw: 2 });
text(1368, 738, "GLOBAL", { size: 18, color: GRAY });
text(1450, 736, "x = 10", { size: 20, font: FONT.code, tag: "global x" });
rect(1398, 798, 304, 160, { fill: BLUE_WASH, stroke: BLUE, sw: 2, angle: 0.012 });
text(1414, 810, "inside a function", { size: 18, color: GRAY });
text(1414, 846, "x = 20", { size: 18, font: FONT.code, tag: "local x" });
text(1500, 844, "→ a NEW local x!", { size: 18, color: BLUE });
text(1414, 884, "it vanishes when the\nfunction returns", { size: 16, color: GRAY });
text(1366, 974, "read globals: fine\nchange one: needs global x (avoid!)", { size: 18 });
underline(1630, 1021, 84, RED, 2);
text(1352, 1070, "name lookup order (LEGB):", { size: 16, color: GRAY });
text(1352, 1092, "Local → Enclosing → Global → Built-in", { size: 16 });
text(1352, 1124, "assigning a name anywhere in a function\nmakes it local for the whole body;\nreading it first → UnboundLocalError", { size: 16, color: GRAY });
text(1352, 1192, "nonlocal x  →  rebind a variable of\nthe enclosing function", { size: 16, color: GRAY });

// ======================= GOOD HABITS (bottom right) =======================
line(744, 1204, [[0, 0], [40, 0], [40, 40], [0, 40], [14, 20], [0, 0]], { polygon: true, fill: BLUE_MID, sw: 2 });
line(1006, 1204, [[0, 0], [40, 0], [26, 20], [40, 40], [0, 40], [0, 0]], { polygon: true, fill: BLUE_MID, sw: 2 });
const banner = rect(770, 1192, 262, 46, { fill: BLUE_FILL, sw: 2, round: null, angle: -0.01 });
bound(banner, "Good habits", { size: 24 });
const habits = [[790, "verb names → get_user_data()"], [1124, "one job per function"], [1360, "write docstrings"], [1556, "keep it short"]];
habits.forEach(([x, t]) => { check(x, 1260); text(x + 26, 1258, t, { size: 18 }); });
text(816, 1292, "PEP 8: snake_case function names  ·  PEP 257: docstring conventions", { size: 16, color: GRAY });

// ======================= KEY TERMS (glossary page, far right) =======================
shadow(1790, 40, 500, 1290, { color: GRAY_SHADOW, dx: 6, dy: 7, round: null });
rect(1790, 40, 500, 1290, { fill: "#ffffff", sw: 1, round: null });
line(1828, 40, [[0, 0], [1, 645], [-1, 1290]], { stroke: GRAY_SHADOW, sw: 1, curve: true });
rect(1990, 24, 104, 30, { fill: YELLOW, stroke: "transparent", angle: -0.05, opacity: 85, round: null });
text(1850, 70, "Key terms", { size: 30 });
underline(1848, 114, 150, BLUE, 3);
const terms = [
  ["function", 5, "a named, reusable block of code;\nits body runs only when it is called"],
  ["parameter", 5, "a name in the def line that receives\na value when the function is called"],
  ["argument", 5, "the actual value passed in a call:\nadd(5, 3) passes 5 and 3"],
  ["return value", 5, "the object a call evaluates to;\nNone when no return statement runs"],
  ["docstring", 5, "a string literal as the first statement\nof the body; stored in add.__doc__"],
  ["default argument", 5, "a fallback value for an omitted argument;\nevaluated once, when def runs"],
  ["positional / keyword", 5, "matched to parameters by order /\nmatched by name, as in age=25"],
  ["*args", 3, "collects extra positional arguments\ninto a tuple"],
  ["**kwargs", 3, "collects extra keyword arguments\ninto a dict"],
  ["keyword-only parameter", 5, "declared after *args (or a bare *);\ncan only be passed by name"],
  ["unpacking", 5, "f(*seq) spreads a sequence into positional\narguments; f(**d) spreads a dict into keywords"],
  ["scope", 5, "the region of code where a name is visible"],
  ["local / global variable", 5, "assigned inside a function, lives for one call /\nassigned at module level, lives with the module"],
];
let ty = 140;
terms.forEach(([term, font, def]) => {
  text(1850, ty, term, { size: 20, font, color: BLUE, tag: "term " + term });
  const d = text(1850, ty + 28, def, { size: 16, tag: "def " + term });
  ty += 28 + d.height + 24;
});
if (ty > 1330) console.warn("glossary overflows page: " + ty);

// ======================= checks =======================
const boxes = texts.filter((t) => t.free).map(({ e, tag }) => ({ tag, x1: e.x, y1: e.y, x2: e.x + e.width, y2: e.y + e.height }));
let problems = 0;
for (let i = 0; i < boxes.length; i++)
  for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2) { problems++; console.warn(`OVERLAP "${a.tag}" × "${b.tag}"`); }
  }
const maxX = Math.max(...boxes.map((b) => b.x2)), maxY = Math.max(...boxes.map((b) => b.y2));
console.log(`elements: ${els.length}, texts: ${texts.length}, text overlaps: ${problems}, extent: ${maxX.toFixed(0)}x${maxY.toFixed(0)}`);
const ids = els.map((e) => e.id);
if (ids.some((i) => i.length !== 8) || new Set(ids).size !== ids.length) throw new Error("bad ids");

// ======================= write .excalidraw.md =======================
const scene = {
  type: "excalidraw", version: 2,
  source: "https://github.com/zsviczian/obsidian-excalidraw-plugin/releases/tag/2.27.3",
  elements: els, appState: { gridSize: null, viewBackgroundColor: "#fffce8" }, files: {},
};
const textSection = texts.map(({ e }) => `${e.text} ^${e.id}`).join("\n\n");
const md = `---

excalidraw-plugin: parsed
tags: [excalidraw]

---
==⚠  Switch to EXCALIDRAW VIEW in the MORE OPTIONS menu of this document. ⚠== You can decompress Drawing data with the command palette: 'Decompress current Excalidraw file'. For more info check in plugin settings under 'Saving'

Sketchnote of [[01 Python Functions 101.pdf]]. Style rules: [[Excalidraw Drawing Guide]].

# Excalidraw Data

## Text Elements
${textSection}

%%
## Drawing
\`\`\`json
${JSON.stringify(scene, null, "\t")}
\`\`\`
%%
`;
fs.writeFileSync(OUT, md);
console.log("wrote", OUT);
