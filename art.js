// Drawn pictures for words that an emoji can't show clearly: parts of the body, where things are,
// opposites and amounts. Use one in the course as "art:name", for example ["art:arm", "arm"].
//
// Every drawing fits a 100 x 100 square. The thing the word is about is in color with a yellow glow,
// and the rest of the drawing is gray: the same idea as the family scenes in pictures.js.
// The list of names is at the bottom of this file (ART).

const GLOW = "#ffb703", HAIR = "#2b2b2b", SKIN2 = "#e5b585", SHIRT = "#52b788", SHORTS = "#023047";

// ---------- helpers ----------
// The same drawing in light grays (every color in it is swapped for a gray).
function gray(svg) {
  return svg.replace(/#[0-9a-f]{6}/gi, c => {
    const n = parseInt(c.slice(1), 16), lum = .3 * (n >> 16) + .59 * (n >> 8 & 255) + .11 * (n & 255);
    const v = Math.round(255 - 2.4 * Math.pow(255 - lum, .68)).toString(16).padStart(2, "0");
    return "#" + v + v + v;
  });
}
// A yellow glow around filled shapes.
const glow = (shapes, w = 7) => `<g stroke="${GLOW}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round">${shapes}</g>`;
// A drawing made of layers, bottom one first. Each layer: n = name, s = filled shapes, d = small details on top,
// only = drawn only when it is lit. on = the names to light up, "*" for all of them, "plain" for color and no glow.
function build(layers, on, w) {
  const plain = on === "plain", lit = l => plain || on === "*" ? !l.only : on.includes(l.n);
  let out = "", glowed = plain;
  for (const l of layers) {
    if (lit(l)) {
      if (!glowed) { out += glow(layers.filter(lit).map(x => x.s).join(""), w); glowed = true; }
      out += l.s + (l.d || "");
    } else if (!l.only) out += gray(l.s + (l.d || ""));
  }
  return out;
}
const at = (x, y, scale, svg) => `<g transform="translate(${x} ${y}) scale(${scale})">${svg}</g>`;
// An emoji picture from the pics/ folder, placed inside a drawing.
const em = (e, x, y, size, dim) => `<image href="pics/${picId(e)}.svg" x="${x}" y="${y}" width="${size}" height="${size}"${dim ? ' opacity=".22" style="filter:grayscale(1)"' : ""}/>`;
const shadow = (cx, cy, rx) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${(rx * .2).toFixed(1)}" fill="#000000" opacity=".1"/>`;
const sparkle = (x, y, r) => `<path d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z" fill="#ffc300"/>`;
// A line with an arrow head on both ends.
function arrows(x1, y1, x2, y2, dashed, color = "#fb8500") {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 6;
  const head = (x, y, dir) => `<path d="M${x} ${y} L${(x + dir * h * Math.cos(a - .5)).toFixed(1)} ${(y + dir * h * Math.sin(a - .5)).toFixed(1)} M${x} ${y} L${(x + dir * h * Math.cos(a + .5)).toFixed(1)} ${(y + dir * h * Math.sin(a + .5)).toFixed(1)}"/>`;
  return `<g stroke="${color}" stroke-width="3" stroke-linecap="round" fill="none"><path d="M${x1} ${y1} L${x2} ${y2}"${dashed ? ' stroke-dasharray="1 6"' : ""}/>${head(x1, y1, 1)}${head(x2, y2, -1)}</g>`;
}

// ---------- a child, whole body ----------
// on: which parts glow. back: seen from behind. arm: the angle of the right arm (-24 hangs down, -110 points up and away).
function kid(on, o = {}) {
  const arm = (x, a) => `<g transform="translate(${x} 44) rotate(${a})"><rect x="-4" y="0" width="8" height="24" rx="4" fill="${SKIN}"/><circle cx="0" cy="22.5" r="4.7" fill="${SKIN}"/><rect x="-5.2" y="-2.5" width="10.4" height="12.5" rx="4.5" fill="${SHIRT}"/></g>`;
  const both = f => f(-1) + f(1);
  const face = o.back ? "" : both(s => `<circle cx="${50 + s * 5.6}" cy="24.6" r="1.9" fill="${INK}"/>`) +
    both(s => `<circle cx="${50 + s * 9.2}" cy="28.4" r="2.5" fill="#ff9eb5" opacity=".6"/>`) +
    `<path d="M45.6 29.6 Q50 33.4 54.4 29.6" stroke="#c0392b" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
  const hair = o.back ? `<circle cx="50" cy="21.6" r="14.6" fill="${HAIR}"/>`
    : `<path d="M35.4 22 A14.6 14.6 0 0 1 64.6 22 Q58 15 50 16.5 Q42 15 35.4 22Z" fill="${HAIR}"/>`;
  return build([
    { n: "arm", s: arm(35, 24) + arm(65, o.arm == null ? -24 : o.arm) },
    { n: "leg", s: both(s => `<rect x="${45 + s * 9}" y="66" width="10" height="25" rx="4.6" fill="${SKIN}"/>`) },
    { n: "foot", s: both(s => `<ellipse cx="${50 + s * 11}" cy="92.6" rx="7.6" ry="4.4" fill="${SKIN}"/>`) },
    { n: "shorts", s: `<path d="M34 60 H66 V73 H52.5 L50 67.5 L47.5 73 H34Z" fill="${SHORTS}"/>` },
    { n: "neck", s: `<rect x="46" y="32" width="8" height="11" fill="${SKIN2}"/>` },
    { n: "torso", s: `<rect x="33" y="40" width="34" height="24" rx="6.5" fill="${SHIRT}"/>` },
    { n: "head", s: both(s => `<circle cx="${50 + s * 14}" cy="23.5" r="3.3" fill="${SKIN2}"/>`) + `<circle cx="50" cy="22" r="14" fill="${SKIN}"/>` + hair, d: face },
    { n: "shoulder", only: 1, s: both(s => `<ellipse cx="${50 + s * 15.6}" cy="42.6" rx="6.4" ry="5" fill="${SHIRT}" transform="rotate(${s * 28} ${50 + s * 15.6} 42.6)"/>`) },
    { n: "knee", only: 1, s: both(s => `<circle cx="${50 + s * 9}" cy="79.5" r="4.9" fill="${SKIN}"/>`) },
  ], on, o.w || 6);
}

// ---------- a face, close up ----------
// on: which parts glow. man: a man with a beard instead of a girl. mouth: smile, open, lips, teeth or tongue.
function face(on, o = {}) {
  const both = f => f(-1) + f(1), mouthKind = o.mouth || "smile";
  const shirt = o.man ? "#219ebc" : "#ef476f";
  const mouth = {
    smile: { s: "", d: `<path d="M42 57.5 Q50 64.5 58 57.5" stroke="#c0392b" stroke-width="2.3" fill="none" stroke-linecap="round"/>` },
    open: { s: `<path d="M41 56 Q50 58.6 59 56 Q58.6 66 50 66 Q41.4 66 41 56Z" fill="#9d1b1b"/>`, d: `<ellipse cx="50" cy="63.4" rx="4.8" ry="2.2" fill="#ff7a93"/>` },
    lips: { s: `<path d="M40.5 59.5 Q45.5 55.6 50 57.8 Q54.5 55.6 59.5 59.5 Q50 67.6 40.5 59.5Z" fill="#e5383b"/>`, d: `<path d="M41.5 59.6 Q50 61.6 58.5 59.6" stroke="#a4161a" stroke-width="1" fill="none" stroke-linecap="round"/>` },
    teeth: { s: `<path d="M39.5 55.5 H60.5 Q60.5 66.5 50 66.5 Q39.5 66.5 39.5 55.5Z" fill="#9d1b1b"/>`, d: "" },
  };
  mouth.tongue = mouth.open;
  const beard = `<path d="M23.4 44 Q28 55 38.5 52.6 Q45 50.8 50 53.6 Q55 50.8 61.5 52.6 Q72 55 76.6 44 Q78.5 71.5 50 71.5 Q21.5 71.5 23.4 44Z" fill="${HAIR}"/>`;
  return build([
    { n: "hair", s: o.man ? "" : `<rect x="19.5" y="17" width="61" height="66" rx="28" fill="${HAIR}"/>` },
    { n: "neck", s: `<rect x="42" y="58" width="16" height="28" rx="5" fill="${SKIN2}"/>` },
    { n: "shirt", s: `<path d="M11 100 Q12 82 33 79 L42.5 77 Q50 86.5 57.5 77 L67 79 Q88 82 89 100Z" fill="${shirt}"/>` },
    { n: "ear", s: both(s => `<circle cx="${50 + s * 26.5}" cy="45" r="5.6" fill="${SKIN}"/>`), d: both(s => `<circle cx="${50 + s * 27}" cy="45" r="2.6" fill="${SKIN2}"/>`) },
    { n: "face", s: `<circle cx="50" cy="42" r="26.5" fill="${SKIN}"/>` },
    { n: "beard", s: o.man ? beard : "", d: o.man ? `<ellipse cx="50" cy="60.5" rx="5.6" ry="2.5" fill="#e58a7b"/>` : "" },
    { n: "hair", s: o.man ? `<path d="M22.4 42 A27.6 27.6 0 0 1 77.6 42 Q73 28 50 27 Q27 28 22.4 42Z" fill="${HAIR}"/>`
        : `<path d="M22.4 43 A27.6 27.6 0 0 1 77.6 43 C73 31 63 26 50 27.6 C39 26 28 31 22.4 43Z" fill="${HAIR}"/>` },
    { n: "cheek", only: !["*", "plain"].includes(on) && !on.includes("face"), s: both(s => `<circle cx="${50 + s * 17}" cy="53" r="5" fill="#ff9eb5"/>`) },
    { n: "eyebrow", s: both(s => `<path d="M${50 + s * 16.8} 37.6 Q${50 + s * 10.5} 31 ${50 + s * 4.6} 37.4 Q${50 + s * 10.5} 36.4 ${50 + s * 16.8} 37.6Z" fill="${HAIR}"/>`) },
    { n: "eye", s: both(s => `<ellipse cx="${50 + s * 10.5}" cy="45" rx="3.7" ry="4.5" fill="${INK}"/>`), d: both(s => `<circle cx="${51.2 + s * 10.5}" cy="43.4" r="1.3" fill="#ffffff"/>`) },
    { n: "nose", s: `<path d="M50 46 Q52.6 50.6 53.8 52.4 Q50 55.6 46.2 52.4 Q47.4 50.6 50 46Z" fill="#dd9f6c"/>` },
    o.man ? { n: "x", s: "" } : { n: "mouth", ...mouth[mouthKind] },
    { n: "teeth", only: mouthKind !== "teeth", s: mouthKind === "teeth" ? `<path d="M40.8 55.5 H59.2 V60 Q50 62.6 40.8 60Z" fill="#ffffff"/>` : "",
      d: mouthKind === "teeth" ? `<path d="M45.4 55.8 V60.8 M50 55.8 V61.2 M54.6 55.8 V60.8" stroke="#c5ced6" stroke-width=".7"/>` : "" },
    { n: "tongue", only: mouthKind !== "tongue", s: mouthKind === "tongue" ? `<path d="M44.6 60 H55.4 V67.5 Q55.4 73.5 50 73.5 Q44.6 73.5 44.6 67.5Z" fill="#ff7a93"/>` : "",
      d: mouthKind === "tongue" ? `<path d="M50 62 V69.5" stroke="#e05575" stroke-width=".9" stroke-linecap="round"/>` : "" },
  ], on, o.w || 6);
}
// ---------- a hand, seen from the back ----------
function hand(on) {
  const F = [["index", 37, 15, 8.8, -5], ["middle", 47, 9, 9, -1], ["ring", 57, 14, 8.8, 3], ["pinky", 66.4, 25, 7.8, 8]];
  const NAIL = "#ffe9dc";
  const finger = ([, cx, top, w, r]) => `<rect x="${cx - w / 2}" y="${top}" width="${w}" height="${62 - top}" rx="${w / 2}" transform="rotate(${r} ${cx} 60)" fill="${SKIN}"/>`;
  const nail = ([, cx, top, , r]) => `<rect x="${cx - 2.7}" y="${top + 1.9}" width="5.4" height="6.8" rx="2.4" transform="rotate(${r} ${cx} 60)" fill="${NAIL}"/>`;
  const thumb = `<rect x="-5.2" y="-28" width="10.4" height="34" rx="5.2" transform="translate(36 70) rotate(-50)" fill="${SKIN}"/>`;
  const thumbNail = `<rect x="-3" y="-26" width="6" height="7.4" rx="2.6" transform="translate(36 70) rotate(-50)" fill="${NAIL}"/>`;
  return build([
    { n: "wrist", s: `<path d="M38 74 H64 V100 H38Z" fill="${SKIN2}"/>` },
    { n: "thumb", s: thumb, d: thumbNail },
    ...F.map(f => ({ n: f[0], s: finger(f), d: nail(f) })),
    { n: "palm", s: `<rect x="31" y="46" width="40.5" height="38" rx="13" fill="${SKIN}"/>` },
    { n: "nail", only: 1, s: F.map(nail).join("") + thumbNail },
  ], on, on.includes("nail") ? 4.5 : 7);
}

// ---------- a foot, seen from above ----------
function foot(on) {
  const toes = [[36.5, 25.5, 7], [48.6, 20.6, 5.2], [58.4, 22.6, 4.7], [66.4, 27.4, 4.2], [72.4, 34.4, 3.8]];
  return build([
    { n: "toe", s: toes.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${SKIN}"/>`).join(""),
      d: toes.map(([x, y, r]) => `<ellipse cx="${x}" cy="${y - r * .3}" rx="${r * .52}" ry="${r * .42}" fill="#ffe9dc"/>`).join("") },
    { n: "foot", s: `<path d="M38 88 Q33 70 30.5 50 Q28.5 33 44 29.5 Q66 25.5 73 42 Q76 56 65 76 Q59 95 48 95 Q41 95 38 88Z" fill="${SKIN}"/>` },
  ], on);
}

// ---------- a box and a ball, for "in", "on", "under"... ----------
// The front of a box at x, y (its top left corner), w wide and h high. open: you can see inside.
function boxBack(x, y, w, open) {
  return `<path d="M${x} ${y} L${x + 9} ${y - 13} H${x + w - 9} L${x + w} ${y}Z" fill="${open ? "#8a5a22" : "#edc590"}"/>` +
    (open ? "" : `<path d="M${x + w / 2 - 4} ${y} L${x + w / 2 - 2.5} ${y - 13} h5 L${x + w / 2 + 4} ${y}Z" fill="#c98f45"/>`);
}
function boxFront(x, y, w, h) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="#d9a05b"/><rect x="${x + w / 2 - 4}" y="${y}" width="8" height="${h * .3}" fill="#c98f45"/>`;
}
const box = (x, y, w, h, open) => boxBack(x, y, w, open) + boxFront(x, y, w, h);
function ball(cx, cy, r, lit = true) {
  const b = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#e63946"/>`;
  return (lit ? glow(b, 6) : "") + b + `<ellipse cx="${cx - r * .34}" cy="${cy - r * .38}" rx="${r * .3}" ry="${r * .2}" fill="#ffffff" opacity=".5" transform="rotate(-30 ${cx - r * .34} ${cy - r * .38})"/>`;
}
const TABLE = `<rect x="17" y="44" width="9" height="46" rx="3" fill="#8d4f17"/><rect x="74" y="44" width="9" height="46" rx="3" fill="#8d4f17"/>
  <rect x="14" y="44" width="72" height="9" fill="#9c5a1c"/><rect x="6" y="32" width="88" height="14" rx="5" fill="#c97b2c"/>`;

// ---------- a house ----------
// cut: the front wall is taken away so you can see into the room.
function house(cut) {
  const roof = `<path d="M3 44 L50 8 L97 44 Q98 47 94 47 H6 Q2 47 3 44Z" fill="#d1495b"/><rect x="68" y="14" width="9" height="16" fill="#a63446"/>`;
  if (cut) return `<rect x="68" y="14" width="9" height="16" fill="#a63446"/><rect x="11" y="44" width="78" height="50" fill="#fff1cf"/><rect x="11" y="84" width="78" height="10" fill="#d9a05b"/>
    <rect x="62" y="54" width="18" height="16" rx="2" fill="#bde0fe" stroke="#ffffff" stroke-width="2.5"/>
    <path d="M11 44 V94 M89 44 V94" stroke="#c98f45" stroke-width="5" stroke-linecap="round"/><path d="M3 44 L50 8 L97 44 Q98 47 94 47 H6 Q2 47 3 44Z" fill="#d1495b"/>`;
  return roof + `<rect x="11" y="45" width="78" height="49" fill="#ffe3b0"/><rect x="56" y="62" width="19" height="32" rx="2" fill="#9c5a1c"/><circle cx="60" cy="79" r="1.8" fill="#ffd166"/>
    <rect x="22" y="56" width="22" height="20" rx="2" fill="#bde0fe" stroke="#ffffff" stroke-width="3"/><path d="M33 56 V76 M22 66 H44" stroke="#ffffff" stroke-width="2"/>`;
}

// ---------- things for opposites ----------
function pencil(x, y, len, lit) {
  const h = 11, e = x + len, p = `<rect x="${x}" y="${y}" width="8" height="${h}" rx="2.5" fill="#ff8fab"/><rect x="${x + 6}" y="${y}" width="5" height="${h}" fill="#adb5bd"/>
    <rect x="${x + 11}" y="${y}" width="${len - 24}" height="${h}" fill="#ffc300"/><rect x="${x + 11}" y="${y + h * .36}" width="${len - 24}" height="${h * .28}" fill="#e0a800"/>
    <path d="M${e - 13} ${y} L${e} ${y + h / 2} L${e - 13} ${y + h}Z" fill="#f0c9a0"/><path d="M${e - 4.5} ${y + h * .33} L${e} ${y + h / 2} L${e - 4.5} ${y + h * .67}Z" fill="#343a40"/>`;
  return lit ? glow(`<path d="M${x + 2} ${y} H${e - 13} L${e} ${y + h / 2} L${e - 13} ${y + h} H${x + 2}Z" fill="#ffc300"/>`, 6) + p : gray(p);
}
const TSHIRT = "M31 20 L42 16 Q50 25 58 16 L69 20 L86 36 L76 48 L68 41 V84 H32 V41 L24 48 L14 36Z";
function plate() {
  return `<circle cx="50" cy="52" r="38" fill="#dfe7ee"/><circle cx="50" cy="52" r="34.5" fill="#ffffff"/><circle cx="50" cy="52" r="23" fill="#eef3f7"/><circle cx="50" cy="52" r="21" fill="#ffffff"/>`;
}
function door(open) {
  const frame = `<rect x="24" y="8" width="52" height="86" rx="3" fill="#7a4a1e"/>`;
  if (!open) return frame + `<rect x="29" y="13" width="42" height="81" fill="#c97b2c"/><rect x="34" y="19" width="32" height="28" rx="2" fill="#b56a22"/><rect x="34" y="54" width="32" height="33" rx="2" fill="#b56a22"/><circle cx="65" cy="52" r="2.8" fill="#ffd166"/>`;
  return frame + `<rect x="29" y="13" width="42" height="81" fill="#fff1cf"/><path d="M29 94 H71 L71 86 H29Z" fill="#e9c9a0"/>
    <path d="M29 13 L9 6 V100 L29 94Z" fill="#b56a22"/><path d="M25 19 L13 15.5 V46 L25 47Z M25 54 L13 54.5 V91 L25 87Z" fill="#9c5a1c"/><circle cx="13.5" cy="52" r="2.6" fill="#ffd166"/>`;
}
// A glass of water. level: 0 is empty, 1 is full.
function glass(level) {
  const top = 86 - 62 * level, half = y => 17.6 - (y - 18) * 6 / 70;   // half the width of the inside of the glass at height y
  const water = level ? `<path d="M${50 - half(top)} ${top} H${50 + half(top)} L${50 + half(86)} 86 H${50 - half(86)}Z" fill="#4cc9f0"/><rect x="${50 - half(top)}" y="${top}" width="${2 * half(top)}" height="2.6" fill="#90e0ef"/>` : "";
  return `<path d="M29 14 H71 L64.5 90 H35.5Z" fill="#e3f2fd"/>${water}<path d="M29 14 H71 L64.5 90 H35.5Z" fill="none" stroke="#90caf9" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M36.5 22 L39.5 60" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" opacity=".8"/>`;
}
function book(x, y, w, h, color, lit) {
  const b = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${color}"/><rect x="${x + 5}" y="${y + 2.5}" width="${w - 5}" height="${h - 5}" fill="#fff8e7"/>` +
    Array.from({ length: Math.floor((h - 5) / 4.5) }, (_, i) => `<rect x="${x + 5}" y="${y + 5.5 + i * 4.5}" width="${w - 5}" height=".8" fill="#d9cdb8"/>`).join("");
  return lit ? glow(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${color}"/>`, 6) + b : gray(b);
}
function road(x, w, lit) {
  const r = `<rect x="${x}" y="6" width="${w}" height="88" fill="#5c677d"/>` +
    (w > 20 ? [12, 32, 52, 72].map(y => `<rect x="${x + w / 2 - 1.3}" y="${y}" width="2.6" height="11" fill="#ffffff"/>`).join("") : "");
  return lit ? glow(`<rect x="${x}" y="6" width="${w}" height="88" fill="#5c677d"/>`, 6) + r : gray(r);
}
function balloon(cx, cy, lit) {
  const b = `<path d="M${cx} ${cy + 15} l-3 5 h6Z" fill="#e63946"/><ellipse cx="${cx}" cy="${cy}" rx="12.5" ry="15" fill="#e63946"/>`;
  const rest = `<path d="M${cx} ${cy + 20} q-4 6 0 11 q3 5 0 9" stroke="#8d99ae" stroke-width="1.2" fill="none"/><ellipse cx="${cx - 4.5}" cy="${cy - 6}" rx="3" ry="4.6" fill="#ffffff" opacity=".45"/>`;
  return lit ? glow(b, 6) + b + rest : gray(b + rest);
}
function halfOrange(side, lit) {
  const s = side, x = 50 + s * 2.5, sw = s > 0 ? 1 : 0;
  const o = `<path d="M${x} 13 A37 37 0 0 ${sw} ${x} 87Z" fill="#f77f00"/><path d="M${x} 18.5 A31.5 31.5 0 0 ${sw} ${x} 81.5Z" fill="#ffd27d"/>` +
    [-60, -20, 20, 60].map(a => `<path d="M${x} 50 L${(x + s * 30 * Math.cos(a * Math.PI / 180)).toFixed(1)} ${(50 + 30 * Math.sin(a * Math.PI / 180)).toFixed(1)}" stroke="#f9a03f" stroke-width="2"/>`).join("");
  return lit ? glow(`<path d="M${x} 13 A37 37 0 0 ${sw} ${x} 87Z" fill="#f77f00"/>`, 6) + o : gray(o);
}
// A line of three people waiting at a door. who: the place in line that glows (1 is at the door).
function queue(who) {
  const kinds = ["girl", "man", "boy"], xs = [88, 55, 22];
  const people = kinds.map((k, i) => {
    const lit = who === i + 1, p = at(xs[i] - 20, 34, .62, person(k, 32));
    return (lit ? `<ellipse cx="${xs[i]}" cy="93.6" rx="12" ry="3.2" fill="${GLOW}" opacity=".7"/>` + p : gray(p));
  }).join("");
  return `<rect x="104" y="36" width="24" height="58" rx="2" fill="#7a4a1e"/><rect x="107.5" y="39.5" width="17" height="54.5" fill="#c97b2c"/><circle cx="111" cy="68" r="1.8" fill="#ffd166"/>` + people;
}
const elephant = (x, y, size, lit) => (lit ? `<ellipse cx="${x + size / 2}" cy="${y + size * .9}" rx="${size * .4}" ry="${size * .06}" fill="${GLOW}" opacity=".7"/>` : "") +
  at(x, y, size / 120, lit ? MASCOT_ART : gray(MASCOT_ART));
const apples = (spots, size, dim) => spots.map(([x, y]) => em("🍎", x, y, size, dim)).join("");
const ring = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2.4}" fill="#fff3c4" stroke="${GLOW}" stroke-width="3"/>`;

// ---------- the pictures, by name ----------
// Each one is made the first time it is shown. A wide picture gives its own width: { w: 130, svg: ... }.
const ART = {
  table: () => TABLE,

  // the body
  head: () => kid(["head"]), body: () => kid("*", { w: 6 }), arm: () => kid(["arm"]), leg: () => kid(["leg"]), foot: () => kid(["foot"]),
  shoulder: () => kid(["shoulder"]), knee: () => kid(["knee"]), back: () => kid(["torso"], { back: 1 }),
  face: () => face(["face", "eye", "eyebrow", "nose", "mouth", "cheek"]), hair: () => face(["hair"]), eye: () => face(["eye"]), ear: () => face(["ear"]),
  nose: () => face(["nose"]), mouth: () => face(["mouth"], { mouth: "open" }), lips: () => face(["mouth"], { mouth: "lips" }),
  teeth: () => face(["teeth"], { mouth: "teeth" }), tongue: () => face(["tongue"], { mouth: "tongue" }), cheek: () => face(["cheek"]),
  eyebrow: () => face(["eyebrow"]), neck: () => face(["neck"]), beard: () => face(["beard"], { man: 1 }),
  hand: () => hand(["thumb", "index", "middle", "ring", "pinky", "palm"]), finger: () => hand(["index"]), thumb: () => hand(["thumb"]), nail: () => hand(["nail"]),
  toe: () => foot(["toe"]),

  // where things are
  in: () => shadow(50, 91, 30) + boxBack(24, 50, 52, true) + ball(50, 41, 13) + boxFront(24, 50, 52, 40),
  on: () => shadow(50, 91, 30) + box(24, 54, 52, 36) + ball(50, 34, 13),
  under: () => shadow(50, 87, 13) + TABLE + ball(50, 75, 12),
  nextTo: () => shadow(34, 91, 26) + shadow(79, 91, 12) + box(12, 52, 44, 38) + ball(79, 78, 12),
  behind: () => shadow(48, 91, 30) + ball(66, 36, 14) + box(22, 50, 52, 40),
  inFront: () => shadow(50, 80, 30) + box(24, 38, 52, 40) + shadow(50, 92, 13) + ball(50, 80, 13),
  between: () => shadow(20, 91, 17) + shadow(80, 91, 17) + shadow(50, 91, 11) + box(5, 54, 30, 36) + box(65, 54, 30, 36) + ball(50, 79, 11),
  inside: () => house(true) + at(30, 43, .5, kid("*", { w: 9 })),
  outside: () => at(0, 20, .74, house()) + at(58, 31, .64, kid("*", { w: 8 })),
  near: () => at(0, 18, .6, house()) + at(52, 32, .64, kid("plain")) + arrows(48, 97, 76, 97),
  far: () => at(2, 4, .3, house()) + `<path d="M22 32 Q52 34 46 56 Q41 76 62 84" stroke="#fb8500" stroke-width="3" stroke-dasharray="1 6" stroke-linecap="round" fill="none"/>` + at(58, 44, .56, kid("plain")),
  here: () => at(8, 4, .92, kid("plain", { arm: -13 })) + `<ellipse cx="84" cy="93" rx="12" ry="3.4" fill="${GLOW}" opacity=".75"/>` + em("📍", 70, 62, 28),
  there: () => at(-2, 30, .7, kid("plain", { arm: -118 })) + `<path d="M62 50 L80 30" stroke="#fb8500" stroke-width="3" stroke-dasharray="1 6" stroke-linecap="round"/>` + `<ellipse cx="86" cy="27.5" rx="9" ry="2.6" fill="${GLOW}" opacity=".75"/>` + em("📍", 76, 4, 20),

  // opposites
  big: () => elephant(2, 12, 72, true) + elephant(70, 62, 28, false),
  small: () => elephant(2, 12, 72, false) + elephant(70, 62, 28, true),
  long: () => pencil(6, 30, 88, true) + pencil(6, 60, 44, false),
  short: () => pencil(6, 30, 88, false) + pencil(6, 60, 44, true),
  new: () => `<path d="${TSHIRT}" fill="#219ebc"/><path d="M42 16 Q50 25 58 16 L61.5 17.3 Q50 30.5 38.5 17.3Z" fill="#126782"/>` + sparkle(18, 16, 9) + sparkle(84, 62, 8) + sparkle(88, 14, 5),
  old: () => `<path d="${TSHIRT} M32 84 l4.5 -5 l4.5 5 l4.5 -5 l4.5 5 l4.5 -5 l4.5 5 l4.5 -5 l4.5 5Z" fill="#9fb3bd" fill-rule="evenodd"/><path d="M42 16 Q50 25 58 16 L61.5 17.3 Q50 30.5 38.5 17.3Z" fill="#7d939e"/>
    <rect x="37" y="46" width="13" height="12" rx="1.5" fill="#c98f45" transform="rotate(-8 43 52)"/><path d="M38.5 49.5 l10 -1.4 M39.5 55.5 l10 -1.4" stroke="#7a4a1e" stroke-width="1" stroke-dasharray="1.6 1.6" transform="rotate(-8 43 52)"/>
    <ellipse cx="58" cy="66" rx="4.2" ry="3.2" fill="#ffffff"/><path d="M72 30 l5 4 l-4 3" stroke="#ffffff" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
  clean: () => plate() + sparkle(24, 22, 9) + sparkle(80, 76, 8) + sparkle(84, 24, 5),
  dirty: () => plate() + `<path d="M34 46 Q40 36 50 42 Q58 34 62 46 Q70 54 58 60 Q52 68 44 60 Q32 58 34 46Z" fill="#8d5a2b"/><ellipse cx="66" cy="66" rx="6" ry="3.6" fill="#a47148" transform="rotate(-25 66 66)"/>
    <circle cx="30" cy="66" r="2.4" fill="#6a994e"/><circle cx="37" cy="72" r="1.8" fill="#8d5a2b"/><circle cx="68" cy="36" r="2.2" fill="#bc4749"/><circle cx="50" cy="76" r="1.6" fill="#6a994e"/><circle cx="46" cy="50" r="2" fill="#bc4749"/>`,
  open: () => door(true), closed: () => door(false),
  full: () => glass(1), empty: () => glass(0),
  same: () => em("🍎", 3, 30, 36) + em("🍎", 61, 30, 36) + `<path d="M43 44 H57 M43 53 H57" stroke="#2a9d8f" stroke-width="4.4" stroke-linecap="round"/>`,
  different: () => em("🍎", 3, 30, 36) + em("🍌", 61, 30, 36) + `<path d="M43 44 H57 M43 53 H57 M54.5 38 L45.5 59" stroke="#e63946" stroke-width="4.4" stroke-linecap="round"/>`,
  thick: () => book(12, 14, 76, 40, "#d1495b", true) + book(12, 72, 76, 11, "#219ebc", false),
  thin: () => book(12, 14, 76, 40, "#d1495b", false) + book(12, 72, 76, 11, "#219ebc", true),
  wide: () => road(8, 46, true) + road(74, 15, false) + arrows(12, 50, 50, 50, false, "#ffc300"),
  narrow: () => road(8, 46, false) + road(74, 15, true),
  high: () => `<rect x="4" y="90" width="92" height="6" rx="3" fill="#6a994e"/>` + balloon(30, 20, true) + balloon(70, 50, false),
  low: () => `<rect x="4" y="90" width="92" height="6" rx="3" fill="#6a994e"/>` + balloon(30, 20, false) + balloon(70, 50, true),
  deep: () => `<path d="M4 22 H32 V88 H68 V22 H96 V96 H4Z" fill="#b07a4a"/><rect x="4" y="18" width="28" height="6" rx="3" fill="#6a994e"/><rect x="68" y="18" width="28" height="6" rx="3" fill="#6a994e"/>
    <rect x="32" y="26" width="36" height="62" fill="#4cc9f0"/><rect x="32" y="48" width="36" height="40" fill="#219ebc"/><rect x="32" y="70" width="36" height="18" fill="#126782"/>` + arrows(50, 31, 50, 83, false, "#ffffff"),

  // how many, how much
  many: () => apples([[4, 4], [36, 4], [68, 4], [4, 36], [36, 36], [68, 36], [4, 68], [36, 68], [68, 68]], 28),
  aLittle: () => glass(.14),
  all: () => ring(3, 14, 94, 72) + apples([[9, 20], [37, 20], [65, 20], [9, 52], [37, 52], [65, 52]], 26),
  some: () => ring(3, 14, 60, 40) + apples([[9, 20], [37, 20]], 26) + apples([[65, 20], [9, 52], [37, 52], [65, 52]], 26, true),
  more: () => apples([[4, 60]], 24, true) + `<ellipse cx="66" cy="89" rx="32" ry="4.5" fill="${GLOW}" opacity=".7"/>` + apples([[50, 14], [38, 37], [62, 37], [26, 60], [50, 60], [74, 60]], 24),
  less: () => `<ellipse cx="16" cy="89" rx="14" ry="4" fill="${GLOW}" opacity=".7"/>` + apples([[4, 60]], 24) + apples([[50, 14], [38, 37], [62, 37], [26, 60], [50, 60], [74, 60]], 24, true),
  half: () => halfOrange(-1, true) + halfOrange(1, false),
  both: () => ring(3, 24, 94, 52) + em("🍎", 10, 31, 38) + em("🍌", 52, 31, 38),
  first: () => ({ w: 132, svg: queue(1) }), second: () => ({ w: 132, svg: queue(2) }), last: () => ({ w: 132, svg: queue(3) }),
};
