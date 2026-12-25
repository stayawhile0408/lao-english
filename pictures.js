// Pictures. The course names each picture as an emoji ("🐶"), or "#12" for big text,
// or "art:arm" for one of the app's own 3D pictures (listed in art.js).

// Emoji are shown as picture files from the pics/ folder, so they look the same on every phone.
// (tools/get-pictures.py downloads the files.) If a file is missing, the phone's own emoji is shown instead.
function picId(e) {
  if (!e.includes("‍")) e = e.replace(/️/g, "");
  return [...e].map(c => c.codePointAt(0).toString(16)).join("-");
}
function emo(e) {
  return `<img class="emo" src="pics/${picId(e)}.webp" alt="${e}" draggable="false" onerror="this.outerHTML=this.alt">`;
}
// One of the app's own pictures from art.js, used in the course as "art:arm".
function art(name, alt = "") {
  const w = (typeof ART !== "undefined" && ART[name]) || 1, v = typeof ART_V !== "undefined" ? ART_V : 0;
  return `<img class="drawn" src="pics/art-${name}.webp?v=${v}" style="width:${w}em;height:1em" alt="${alt}" draggable="false">`;
}
// pic("🐶") is an emoji picture, pic("#12") is big text, pic("art:arm") is one of the app's own pictures.
function pic(p) {
  if (p[0] === "#") return `<span class="glyph">${p.slice(1)}</span>`;
  if (p.startsWith("art:")) return art(p.slice(4));
  return emo(p);
}

// The big picture behind a Find It scene (pics/scene-<id>.webp, made by tools/make-art.sh).
function scenePic(id) { return `pics/scene-${id}.webp?v=${typeof ART_V !== "undefined" ? ART_V : 0}`; }
// Nong Chang, the mascot: the app's own little elephant, who is the teacher.
// mascot() points at something with a stick and has an open book in his other hand (the picture is "mascot-teach"); mascot("cheer") has both arms up, mascot("wave") waves, mascot("head") is only the head,
// mascot("oops") has his hands on his cheeks (a wrong answer), mascot("writing") and mascot("erasing") are from behind, at the chalkboard (each is 8 pictures in a row: he moves).
function mascot(pose) { return art("mascot-" + (pose || "teach"), "Nong Chang"); }
