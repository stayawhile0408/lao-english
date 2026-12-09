// Drawn pictures for words that emoji can't show clearly, like family members.
// Each family picture is a little scene: the person the word is about is in color,
// and the people around them are faded, so you can tell "father" (tall man next to
// his kids) from "brother" (boy next to his sister) from "son" (boy with his parents).

const PEOPLE = {
  //          height, head, body width, clothes,   legs,      hair color, hair style, extras
  man:      { h: 90, r: 9,   w: 22, top: "#219ebc", legs: "#023047", hair: "#2b2b2b", style: "short", mustache: true },
  woman:    { h: 84, r: 9,   w: 20, top: "#ef476f", legs: "#f2c79a", hair: "#2b2b2b", style: "long", dress: true },
  boy:      { h: 58, r: 8,   w: 16, top: "#52b788", legs: "#023047", hair: "#2b2b2b", style: "short" },
  girl:     { h: 56, r: 8,   w: 15, top: "#fb8500", legs: "#f2c79a", hair: "#2b2b2b", style: "pigtails", dress: true },
  grandpa:  { h: 82, r: 9,   w: 21, top: "#8d6e63", legs: "#5d4037", hair: "#d5d5d5", style: "short", mustache: true, glasses: true, cane: true },
  grandma:  { h: 78, r: 9,   w: 20, top: "#8e7cc3", legs: "#f2c79a", hair: "#d5d5d5", style: "bun", dress: true, glasses: true },
  baby:     { h: 36, r: 8.5, w: 17, top: "#ffb703", legs: "#ffb703", hair: "#2b2b2b", style: "curl" },
};
const SKIN = "#f2c79a", INK = "#3a2a20", GROUND = 96;

function person(kind, cx) {
  const p = PEOPLE[kind], r = p.r, top = GROUND - p.h, cy = top + r;
  const legLen = p.h * (kind === "baby" ? .22 : .34), hip = GROUND - legLen, neck = top + 2 * r;
  const w = p.w, out = [];
  // long hair hangs behind the head
  if (p.style === "long") out.push(`<rect x="${cx - r - 1.5}" y="${cy - r}" width="${2 * r + 3}" height="${r * 2.6}" rx="${r}" fill="${p.hair}"/>`);
  if (p.style === "bun") out.push(`<circle cx="${cx}" cy="${cy - r * 1.05}" r="${r * .5}" fill="${p.hair}"/>`);
  if (p.style === "pigtails") for (const s of [-1, 1]) out.push(`<circle cx="${cx + s * r * 1.1}" cy="${cy + r * .1}" r="${r * .45}" fill="${p.hair}"/>`);
  // arms, then legs and shoes
  const armY = neck + 3, armLen = (hip - neck) * .95;
  for (const s of [-1, 1]) out.push(`<line x1="${cx + s * (w / 2 - 2)}" y1="${armY}" x2="${cx + s * (w / 2 + 3)}" y2="${armY + armLen}" stroke="${SKIN}" stroke-width="${r * .45}" stroke-linecap="round"/>`);
  for (const s of [-1, 1]) {
    out.push(`<rect x="${cx + s * w * .2 - 2.5}" y="${hip - 2}" width="5" height="${legLen}" rx="2" fill="${p.legs}"/>`);
    out.push(`<ellipse cx="${cx + s * w * .2}" cy="${GROUND - 1}" rx="3.6" ry="2" fill="${INK}"/>`);
  }
  // body: a dress widens toward the bottom, a shirt is a rounded box
  out.push(p.dress
    ? `<path d="M${cx - w * .35} ${neck} L${cx + w * .35} ${neck} L${cx + w * .6} ${hip + legLen * .25} L${cx - w * .6} ${hip + legLen * .25} Z" fill="${p.top}" stroke="${p.top}" stroke-width="2" stroke-linejoin="round"/>`
    : `<rect x="${cx - w / 2}" y="${neck - 1}" width="${w}" height="${hip - neck + 2}" rx="${w * .3}" fill="${p.top}"/>`);
  if (p.cane) out.push(`<line x1="${cx + w / 2 + 3}" y1="${armY + armLen}" x2="${cx + w / 2 + 5}" y2="${GROUND}" stroke="#6d4c41" stroke-width="2.2" stroke-linecap="round"/>`);
  // head, hair on top, face
  out.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${SKIN}"/>`);
  if (p.style === "curl") out.push(`<path d="M${cx - 1} ${cy - r + .5} q 2 -4 4 -1" stroke="${p.hair}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`);
  else out.push(`<path d="M${cx - r - .4} ${cy - r * .05} A ${r + .4} ${r + .4} 0 0 1 ${cx + r + .4} ${cy - r * .05} Q ${cx} ${cy - r * .55} ${cx - r - .4} ${cy - r * .05} Z" fill="${p.hair}"/>`);
  const ey = cy + r * .15;
  for (const s of [-1, 1]) out.push(`<circle cx="${cx + s * r * .38}" cy="${ey}" r="${r * .12}" fill="${INK}"/>`);
  if (p.glasses) for (const s of [-1, 1]) out.push(`<circle cx="${cx + s * r * .38}" cy="${ey}" r="${r * .3}" fill="none" stroke="${INK}" stroke-width=".8"/>`);
  if (p.mustache) out.push(`<path d="M${cx - r * .4} ${cy + r * .5} Q ${cx} ${cy + r * .3} ${cx + r * .4} ${cy + r * .5} Q ${cx} ${cy + r * .62} ${cx - r * .4} ${cy + r * .5} Z" fill="${p.hair === "#d5d5d5" ? "#bdbdbd" : p.hair}"/>`);
  out.push(`<path d="M${cx - r * .3} ${cy + r * .62} Q ${cx} ${cy + r * .85} ${cx + r * .3} ${cy + r * .62}" stroke="#c0392b" stroke-width="1" fill="none" stroke-linecap="round"/>`);
  return out.join("");
}

// scene("man*", "boy", "girl"): the starred person is in color, the rest are faded.
// With no star, everyone is in color.
const SPACE = { man: 34, woman: 32, boy: 26, girl: 26, grandpa: 36, grandma: 32, baby: 24 };
function scene(...who) {
  const anyStar = who.some(k => k.endsWith("*"));
  let x = 4, parts = [];
  for (const k of who) {
    const kind = k.replace("*", ""), on = !anyStar || k.endsWith("*"), sp = SPACE[kind];
    // the person in color gets a soft glow on the ground under their feet
    const glow = on && anyStar ? `<ellipse cx="${x + sp / 2}" cy="${GROUND}" rx="${sp / 2}" ry="3.5" fill="#ffb703" opacity=".55"/>` : "";
    parts.push(glow + `<g${on ? "" : ` opacity=".28" style="filter:grayscale(1)"`}>${person(kind, x + sp / 2)}</g>`);
    x += sp;
  }
  const vw = x + 4;
  return `<svg class="drawn" viewBox="0 0 ${vw} 100" style="width:${(vw / 100).toFixed(2)}em;height:1em" role="img" aria-hidden="true">${parts.join("")}</svg>`;
}
