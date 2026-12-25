// Nong Chang English: learn English from your own language.
// The lessons are in course/en.js, the translations are in lang/ (one file per language),
// and this file is the app itself: screens, lessons, games, stars.
const $app = document.getElementById("app");
const KEY = "nongchang-v1";
const CLIPS = window.AUDIO_CLIPS || new Set();   // the voice clips that exist in audio/

// ---------- the course ----------
// Turn each unit's plain lists into items the app can work with.
//   u.W = words, u.P = phrases, u.T = conversation lines, u.PAIRS = pairs of look-alike sounds
for (const u of COURSE.units) {
  const mk = kind => ([pic, en]) => ({ pic, en, unit: u, key: u.id + ":" + en, kind });
  u.W = (u.words || []).map(mk("word"));
  u.P = (u.phrases || []).map(mk("phrase"));
  u.T = (u.talk || []).map(([who, en]) => ({ who, en, unit: u, kind: "line" }));
  if (u.kind === "letters") u.W.forEach(w => { w.kind = "letter"; w.letter = w.en[0]; });
  if (u.kind === "sounds") {
    u.PAIRS = u.pairs.map(pr => pr.map(mk("word")));
    u.PAIRS.forEach(([a, b]) => { a.twin = b; b.twin = a; });
    u.W = u.PAIRS.flat();
  }
}

// Cut a list into pieces of about `size`, all nearly the same length.
function split(a, size) {
  const k = Math.ceil(a.length / size), out = [];
  for (let i = 0; i < k; i++) out.push(a.slice(Math.round(i * a.length / k), Math.round((i + 1) * a.length / k)));
  return out;
}
// A unit is taught in short lessons: a few new words at a time, then its phrases, then its conversation.
function lessonsOf(u) {
  if (u.L) return u.L;
  const out = [];
  if (u.kind === "sounds") split(u.PAIRS, 5).forEach(ps => out.push({ kind: "sounds", pairs: ps, items: ps.flat() }));
  else {
    split(u.W, 6).forEach(ws => out.push({ kind: u.kind === "letters" ? "letters" : "words", items: ws }));
    split(u.P, 5).forEach(ps => out.push({ kind: "phrases", items: ps }));
    if (u.T.length) out.push({ kind: "talk", items: u.T });
  }
  out.forEach((l, i) => { l.u = u; l.i = i; l.id = u.id + "#" + i; });
  return u.L = out;
}

// ---------- saved data ----------
let S = load();
let H = {};      // click handlers for the current screen
let gen = 0, barAt = 0;     // bumps on each new screen, so old timers do nothing
let rec = null;  // speech recognizer, if listening

function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
  s = s || { profiles: [], current: null, sound: true };
  if (!LANGS[s.lang]) s.lang = Object.keys(LANGS)[0];
  s.profiles.forEach(upgrade);
  return s;
}
// Profiles saved by older versions of the app get the new fields.
function upgrade(p) {
  p.words = p.words || {}; p.due = p.due || {}; p.best = p.best || {}; p.top = p.top || {};
  if (!p.done) {
    // Lessons are new: count a lesson as done if its words were already learned in the old games.
    p.done = {};
    for (const u of COURSE.units) for (const l of lessonsOf(u))
      if (l.kind !== "talk" && l.items.every(w => (p.words[w.key] || 0) >= 2)) p.done[l.id] = 2;
  }
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
const me = () => S.profiles.find(p => p.id === S.current);

// ---------- languages ----------
const L = () => LANGS[S.lang];
const T = w => ((L().units[w.unit.id] || {}).text || {})[w.en] || "";      // the translation of a word or phrase
const unitTitle = u => (L().units[u.id] || {}).title || "";
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tr = s => `<span class="tr" lang="${S.lang}">${esc(s)}</span>`;
// Two-language labels: English on top, the learner's language under it.
const bi2 = (en, own, cls = "") => `<div class="bi ${cls}"><span class="en">${en}</span>${tr(own)}</div>`;
const bi = (k, cls = "") => bi2(COURSE.ui[k], L().ui[k] || "", cls);
const line = k => `${COURSE.ui[k]} · ${tr(L().ui[k] || "")}`;

// ---------- helpers ----------
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, n) => shuffle(a).slice(0, n);
const oneOf = a => a[Math.random() * a.length | 0];
const today = (d = new Date()) => d.toLocaleDateString("en-CA");
const dayNum = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5);   // days since 1970, local time

function view(html, handlers = {}) {
  gen++;
  if (rec) { try { rec.abort(); } catch {} rec = null; }
  $app.innerHTML = html;
  H = handlers;
  window.scrollTo(0, 0);
  // The progress bar grows from where it stood on the screen before (a new bar would simply jump to its place).
  const b = $app.querySelector(".progress:not(.timer) > i"), to = b ? parseFloat(b.style.width) || 0 : 0;
  if (b && to > barAt) { b.style.width = barAt + "%"; b.offsetWidth; b.style.width = to + "%"; }
  barAt = to;
}
// Moves the progress bar that is on the screen to step i of n.
function grow(i, n) {
  const b = $app.querySelector(".progress > i");
  if (b) b.style.width = (barAt = 100 * i / n) + "%";
}
// People who asked their phone for less movement: calm.matches is true for them.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
// A tile that was tapped flies to its new place: el is already there, and starts from where the tile was (from).
function fly(el, from) {
  if (!el || calm.matches) return;
  const to = el.getBoundingClientRect();
  const dx = from.left + from.width / 2 - to.left - to.width / 2, dy = from.top + from.height / 2 - to.top - to.height / 2;
  el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(.16, 1, .3, 1)" });
}
function later(fn, ms) { const g = gen; setTimeout(() => { if (g === gen) fn(); }, ms); }
$app.addEventListener("click", e => {
  const el = e.target.closest("[data-a]");
  if (!el || el.disabled) return;
  const f = H[el.dataset.a];
  if (f) f(el, e);
});
// Something that works as a button without being one (the small cross that removes a person) also answers Enter and Space.
$app.addEventListener("keydown", e => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("[role=button]")) { e.preventDefault(); e.target.click(); }
});

function toast(html, ms = 2200) {
  const d = document.createElement("div");
  d.className = "toast"; d.setAttribute("role", "status"); d.innerHTML = html;
  document.body.appendChild(d);
  setTimeout(() => { d.animate({ opacity: [1, 0] }, { duration: 150, fill: "forwards" }).onfinish = () => d.remove(); }, ms);
}

// ---------- voice & sounds ----------
// English is spoken from the clips in audio/ (the same voice on every device). If a clip is
// missing or cannot play, or the person chose "Phone voice", the phone's own voice reads it.
const player = new Audio();
let sayGen = 0, voice = null;
const kept = new Set();
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
  voice = vs.find(v => /en[-_]US/i.test(v.lang) && /Samantha|Google|Natural|Aria|Jenny/i.test(v.name))
       || vs.find(v => /en[-_]US/i.test(v.lang)) || vs[0] || null;
}
if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
// The file name for a piece of English. tools/speak.py uses the same rule.
function clipId(text) {
  return text.length === 1 ? "letter-" + text.toLowerCase() : text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
// say("dog") speaks one thing; say(["A", "apple"]) speaks them one after the other.
function say(texts, slow) {
  texts = [].concat(texts);
  const g = ++sayGen;
  player.pause();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  const next = i => {
    if (g !== sayGen || i >= texts.length) return;
    const text = texts[i], id = clipId(text), done = () => next(i + 1);
    let fell = false;
    const phone = () => { if (!fell && g === sayGen) { fell = true; phoneSay(text, slow, done); } };
    if (S.voice === "phone" || !CLIPS.has(id)) return phone();
    player.onended = done; player.onerror = phone;
    player.src = "audio/" + id + ".mp3";
    player.defaultPlaybackRate = player.playbackRate = slow ? 0.65 : 1;
    const started = player.play();
    if (started) started.catch(phone);
    // Fetch the clip once more in the background so it is saved for use without internet.
    if (!kept.has(id) && navigator.serviceWorker && navigator.serviceWorker.controller) { kept.add(id); fetch(player.src).catch(() => {}); }
  };
  next(0);
}
// Fetch a voice clip ahead of time, so that it starts at once when it is wanted.
function warm(texts) {
  if (S.voice === "phone") return;
  for (const text of [].concat(texts)) {
    const id = clipId(text);
    if (CLIPS.has(id) && !kept.has(id)) { kept.add(id); fetch("audio/" + id + ".mp3").catch(() => {}); }
  }
}
function phoneSay(text, slow, done) {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = COURSE.speech; if (voice) u.voice = voice;
  u.rate = slow ? 0.55 : 0.9; u.onend = done;
  speechSynthesis.speak(u);
}
function stopVoice() { sayGen++; player.pause(); if ("speechSynthesis" in window) speechSynthesis.cancel(); }
// Sound effects are made on the spot (no sound files): each one is a few short bell or wood-block notes.
let actx;
// One note. kind "bell" rings on and has a bright overtone; "wood" is a short soft knock.
function note(freq, at, kind = "bell", loud = .22) {
  const t = actx.currentTime + at, long = kind === "bell" ? .55 : .16;
  [[1, 1], kind === "bell" ? [3, .28] : [2, .35], kind === "bell" ? [5.2, .1] : [4, .08]].forEach(([mult, part], i) => {
    const o = actx.createOscillator(), g = actx.createGain(), len = long / (1 + i * .9);
    o.type = kind === "bell" ? "sine" : "triangle"; o.frequency.value = freq * mult;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(loud * part, t + .008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + len + .02);
  });
}
const SFX = {
  right: () => { note(784, 0); note(1175, .09); note(1568, .18, "bell", .16); },                 // a bright rising chime
  wrong: () => { note(233, 0, "wood", .3); note(175, .13, "wood", .3); },                       // two soft low knocks
  tap: () => note(880, 0, "wood", .1),                                                           // a letter tile or word tile
  flip: () => note(520, 0, "wood", .12),                                                         // turning a memory card
  win: () => { [523, 659, 784, 1047].forEach((f, i) => note(f, i * .1)); [1047, 1319, 1568].forEach(f => note(f, .46, "bell", .15)); },   // lesson finished
  pop: () => {                                                                                   // a balloon bursting
    const n = actx.sampleRate * .12 | 0, buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    const src = actx.createBufferSource(), g = actx.createGain();
    src.buffer = buf; g.gain.value = .45; src.connect(g).connect(actx.destination); src.start();
    note(150, 0, "wood", .35);
  },
  prize: () => [1047, 1319, 1568, 2093, 2637].forEach((f, i) => note(f, .9 + i * .07, "bell", .12)),   // new sticker or level
  chalk: (ms = 600) => { for (let k = 0; k < Math.max(2, Math.round(ms / 125)); k++) hiss(.03 + k * .12 + Math.random() * .03, .075, 3200, .2); },   // chalk tapping along the board, for ms milliseconds
  wipe: (ms = 400) => hiss(0, Math.max(.15, ms / 1000), 700, .16),                               // the eraser going over the board
};
// A short rushing sound: noise through a filter. freq: how high it sounds.
function hiss(at, long, freq, loud) {
  const n = actx.sampleRate * long | 0, buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n) ** 1.5;
  const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  src.buffer = buf; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = .8; g.gain.value = loud;
  src.connect(f).connect(g).connect(actx.destination); src.start(actx.currentTime + at);
}
function sfx(name, how) {
  if (!S.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
    SFX[name](how);
  } catch {}
}
function beep(good) { sfx(good ? "right" : "wrong"); }

// ---------- progress ----------
const GOAL = 20;                       // stars to earn each day
const GAP = [0, 1, 2, 4, 8, 16];       // days until a word comes back for review, by how well it is known (0 to 5)
const levelOf = p => 1 + Math.floor(p.stars / 30);
// One sticker for every 20 stars, plus one for each day the daily challenge was finished.
const stickerCount = p => Math.min(STICKERS.length, Math.floor(p.stars / 20) + (p.bonus || 0));
const streakOf = p => p.lastDay === today() || p.lastDay === today(new Date(Date.now() - 864e5)) ? p.streak : 0;
const starsToday = p => p.day && p.day.d === today() ? p.day.n : 0;
// Every answer moves a word up or down. A right answer sends it further into the future;
// a wrong answer brings it back today.
function mark(w, ok) {
  const p = me(), was = p.words[w.key] || 0;
  const now = ok ? Math.min(5, was + 1) : Math.max(0, was - 2);
  p.words[w.key] = now; p.due[w.key] = dayNum() + (ok ? GAP[now] : 0);
  save();
}
function addStars(n) {
  const p = me();
  const d = today(), y = today(new Date(Date.now() - 864e5));
  if (p.lastDay !== d) { p.streak = p.lastDay === y ? p.streak + 1 : 1; p.lastDay = d; }
  p.day = { d, n: starsToday(p) + n };
  p.stars += n; save();
}
// Each person gets the units for their level (k = kid, t = teen, a = adult).
const unitsFor = p => COURSE.units.filter(u => u.for.includes(p.age[0]));
const itemsFor = p => unitsFor(p).flatMap(u => [...u.W, ...u.P]);
const dueItems = p => { const d = dayNum(); return itemsFor(p).filter(w => w.key in p.words && (p.due[w.key] || 0) <= d); };
const pathOf = p => unitsFor(p).flatMap(lessonsOf);
// "Continue" goes to the first lesson not done yet after the one finished last, so someone who
// starts in the middle (an adult who skips the ABC) carries on from there.
const nextLesson = p => {
  const path = pathOf(p), at = path.findIndex(l => l.id === p.last);
  return path.slice(at + 1).find(l => !p.done[l.id]) || path.find(l => !p.done[l.id]);
};
const unitPct = (u, p) => { const ls = lessonsOf(u); return Math.round(100 * ls.filter(l => p.done[l.id]).length / ls.length); };

// ---------- small pieces of screen ----------
// Small line icons for buttons, drawn here so they stay crisp and take the color of the button's text.
const icon = d => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${d}</g></svg>`;
const STAR = emo("⭐"), LEFT = icon('<path d="M11 5 L4 12 L11 19 M4.5 12 H20"/>'), RIGHT = icon('<path d="M13 5 L20 12 L13 19 M19.5 12 H4"/>');
const CROSS = icon('<path d="M6 6 L18 18 M18 6 L6 18"/>'), ERASE = icon('<path d="M9 5 H20.5 V19 H9 L3 12 Z" stroke-width="2.4"/><path d="M12.5 9.5 L16.5 14.5 M16.5 9.5 L12.5 14.5" stroke-width="2.4"/>');
const SOUND = icon('<path d="M3.5 9.5 H7 L12 5 V19 L7 14.5 H3.5 Z" fill="currentColor" stroke-width="2"/><path d="M15.5 9 Q18 12 15.5 15 M18.5 6 Q23 12 18.5 18" stroke-width="2.4"/>');
const SPEAK = `<div class="speak"><button data-a="hear" aria-label="Listen">${SOUND}</button><button data-a="slow" aria-label="Listen slowly">${emo("🐢")}</button></div>`;
const stars3 = n => `<span class="st3">${STAR.repeat(n)}<span class="off">${STAR.repeat(3 - n)}</span></span>`;
const starPill = () => `<span class="pill">${STAR} ${me().stars}</span>`;
const topBar = (mid, right = "") => `<div class="top"><button class="back" data-a="back" aria-label="Back">${LEFT}</button><div class="title">${mid}</div>${right}</div>`;
const bar = (i, n) => `<div class="progress"><i style="width:${100 * i / n}%"></i></div>`;
const glyph = w => `<span class="glyph">${w.letter.toUpperCase()}${w.letter}</span>`;

// ---------- screens: people ----------
function profiles() {
  const tiles = S.profiles.map(p => `
    <button class="tile" data-a="choose" data-id="${p.id}">
      <span class="x" role="button" tabindex="0" data-a="del" data-id="${p.id}" aria-label="Remove ${esc(p.name)}">${CROSS}</span>
      <span class="big">${emo(p.avatar)}</span><b>${esc(p.name)}</b><span>${STAR} ${p.stars}</span>
    </button>`).join("");
  const langs = Object.keys(LANGS);
  view(`
    <div class="hero"><div class="mascot">${mascot("wave")}</div><h1>Nong Chang English</h1>${tr(L().appName || "")}</div>
    ${bi("who", "prompt")}
    <div class="grid">${tiles}<button class="tile add" data-a="add"><span class="big">${emo("➕")}</span>${bi("add")}</button></div>
    ${langs.length > 1 ? `<h2>${bi("language")}</h2><div class="pick levels">${langs.map(k =>
      `<button class="${k === S.lang ? "sel" : ""}" data-a="lang" data-v="${k}"><span class="tr" lang="${k}">${esc(LANGS[k].name)}</span></button>`).join("")}</div>` : ""}
    <div class="row">
      <button class="wide blue" data-a="sound">${emo(S.sound ? "🔔" : "🔕")} ${bi("sound")}</button>
      <button class="wide blue" data-a="voice">${emo("🗣️")} ${bi(S.voice === "phone" ? "voicePhone" : "voiceApp")}</button>
    </div>
    <p class="about">Pictures: <a href="https://github.com/microsoft/fluentui-emoji" target="_blank" rel="noopener">Fluent Emoji</a> (Microsoft, MIT) · <a href="check.html">Check the translations</a></p>`, {
    choose: el => { S.current = el.dataset.id; save(); home(); },
    del: (el, e) => {
      e.stopPropagation();
      const p = S.profiles.find(x => x.id === el.dataset.id);
      if (confirm(`${COURSE.ui.remove} ${p.name}? (${L().ui.remove})`)) { S.profiles = S.profiles.filter(x => x !== p); save(); profiles(); }
    },
    add: addProfile,
    lang: el => { S.lang = el.dataset.v; save(); setFont(); profiles(); },
    sound: () => { S.sound = !S.sound; save(); profiles(); },
    voice: () => { S.voice = S.voice === "phone" ? "app" : "phone"; save(); profiles(); say("Hello!"); },
  });
}

const ANIMALS = ["🐘", "🐯", "🐼", "🐰", "🦊", "🐱", "🐶", "🦋", "🦄", "🐸", "🐵", "🐧"];
function addProfile() {
  let avatar = ANIMALS[0], age = "kid";
  const draw = () => view(`
    ${topBar(bi("add"))}
    <div class="form">
      <label>${line("name")}</label>
      <input id="nm" maxlength="20" autocomplete="off" value="${esc(document.getElementById("nm")?.value || "")}">
      <label>${line("pickAnimal")}</label>
      <div class="pick">${ANIMALS.map(a => `<button class="${a === avatar ? "sel" : ""}" data-a="av" data-v="${a}">${emo(a)}</button>`).join("")}</div>
      <label>${line("level")}</label>
      <div class="pick levels">${["kid", "teen", "adult"].map(l => `<button class="${l === age ? "sel" : ""}" data-a="lv" data-v="${l}">${bi(l)}</button>`).join("")}</div>
      <button class="wide green" data-a="go">${bi("start")}</button>
    </div>`, {
    back: profiles,
    av: el => { avatar = el.dataset.v; draw(); },
    lv: el => { age = el.dataset.v; draw(); },
    go: () => {
      const name = document.getElementById("nm").value.trim();
      if (!name) return document.getElementById("nm").focus();
      const p = { id: Date.now().toString(36), name, avatar, age, stars: 0, streak: 0, lastDay: "", words: {}, due: {}, best: {}, top: {}, done: {} };
      S.profiles.push(p); S.current = p.id; save(); home();
    },
  });
  draw();
}

// ---------- screens: home, unit ----------
// What a lesson is called, and a few of its words as a preview.
const LESSON_NAME = { words: "newWords", phrases: "phrases", talk: "conversation", letters: "letters", sounds: "sounds" };
function preview(l) {
  if (l.kind === "letters") return l.items.map(w => w.letter.toUpperCase() + w.letter).join(" ");
  if (l.kind === "sounds") return l.pairs.slice(0, 2).map(([a, b]) => `${a.en} / ${b.en}`).join(", ") + "…";
  if (l.kind === "talk") return esc(l.items[0].en);
  return esc(l.items.slice(0, l.kind === "phrases" ? 1 : 3).map(w => w.en).join(", ")) + "…";
}

function home() {
  const p = me(); if (!p) return profiles();
  const units = unitsFor(p), nx = nextLesson(p), due = dueItems(p).length;
  const stages = COURSE.stages.map((name, i) => {
    const us = units.filter(u => u.stage === i + 1);
    return us.length ? `<h2>${bi2(esc(name), L().stages[i] || "")}</h2><div class="grid">${us.map(u => {
      const pct = unitPct(u, p);
      return `<button class="tile ${nx && nx.u === u ? "now" : ""}" data-a="unit" data-id="${u.id}">
        ${pct === 100 ? `<span class="tick">${emo("✅")}</span>` : ""}
        <span class="big">${emo(u.icon)}</span>${bi2(esc(u.title), unitTitle(u))}
        <span class="meter"><i style="width:${pct}%"></i></span>
      </button>`;
    }).join("")}</div>` : "";
  }).join("");
  view(`
    <div class="top"><button class="back" data-a="back" aria-label="Change person">${emo(p.avatar)}</button>
      <div class="title"><b>${esc(p.name)}</b></div></div>
    <div class="stats">
      <span class="pill">${STAR} ${p.stars}</span>
      <span class="pill">${emo("🔥")} ${streakOf(p)} ${COURSE.ui.streak}</span>
      <span class="pill">${emo("🏅")} ${COURSE.ui.level} ${levelOf(p)}</span>
      <span class="pill ${starsToday(p) >= GOAL ? "met" : ""}">${emo("🎯")} ${Math.min(starsToday(p), GOAL)}/${GOAL} ${COURSE.ui.today}</span>
    </div>
    ${nx ? `<button class="go" data-a="go">
        <span class="mascot">${mascot()}</span>
        <span class="what">${bi("continue", "left")}
          <span class="sub">${emo(nx.u.icon)} ${esc(nx.u.title)} · ${COURSE.ui.lesson} ${nx.i + 1}</span></span>
        <span class="play">${emo("▶️")}</span>
      </button>` : `<div class="go">${emo("🏆")} ${bi("allDone")}</div>`}
    <div class="row">
      <button class="wide" data-a="review">${emo("🧠")} ${bi("review")}${due ? `<span class="badge">${due}</span>` : ""}</button>
      <button class="wide blue" data-a="stickers">${emo("🌟")} ${bi("stickers")}</button>
    </div>
    <div class="row">
      <button class="wide green" data-a="daily">${emo(p.daily === today() ? "✅" : "🎁")} ${bi("daily")}</button>
      <button class="wide blue" data-a="play">${emo("🎮")} ${bi("play")}</button>
    </div>
    ${stages}`, {
    back: profiles,
    daily, play: arcade,
    go: () => lesson(nx),
    unit: el => unit(COURSE.units.find(u => u.id === el.dataset.id)),
    review,
    stickers,
  });
}

const GAMES = { learn: "📚", quiz: "❓", pop: "🎈", match: "🃏", spell: "🔤", build: "🧩", gap: "✏️", role: "🎭", say: "🎤", speed: "⏱️", sort: "🧺" };
function gamesFor(u) {
  if (u.kind === "letters") return ["learn", "quiz", "pop", "match"];
  if (u.kind === "sounds") return ["learn", "quiz", "say"];
  // Spell needs single words ("wake up" cannot be spelled with letter tiles); Build needs sentences of three words or more.
  const spellable = u.W.filter(w => /^[a-z]+$/i.test(w.en)).length >= 3, buildable = u.P.filter(canBuild).length >= 3, gappable = u.P.filter(canGap).length >= 3;
  return ["learn", "quiz", ...(u.W.length >= 4 ? ["pop"] : []), ...(u.W.length ? ["match"] : []), ...(spellable ? ["spell"] : []), ...(buildable ? ["build"] : []),
    ...(gappable ? ["gap"] : []), ...(u.T.length ? ["role"] : []), "say"];
}
function unit(u) {
  const p = me(), nx = nextLesson(p), best = p.best || {};
  view(`
    ${topBar(bi2(`${emo(u.icon)} ${esc(u.title)}`, unitTitle(u)), starPill())}
    <div class="lessons">${lessonsOf(u).map(l => `
      <button class="lrow ${l === nx ? "now" : ""}" data-a="lesson" data-i="${l.i}">
        <span class="num">${p.done[l.id] ? emo("✅") : l.i + 1}</span>
        <span class="what">${bi(LESSON_NAME[l.kind], "left")}<span class="sub">${preview(l)}</span></span>
        ${stars3(p.done[l.id] || 0)}
      </button>`).join("")}</div>
    <h2>${bi("games")}</h2>
    <div class="grid games">${gamesFor(u).map(a => `
      <button class="tile" data-a="game" data-v="${a}">
        <span class="big">${emo(GAMES[a])}</span>${bi(a)}
        ${a === "learn" ? "" : stars3(best[u.id + ":" + a] || 0)}
      </button>`).join("")}</div>`, {
    back: home,
    lesson: el => lesson(lessonsOf(u)[+el.dataset.i]),
    game: el => game(el.dataset.v, u),
  });
}

function stickers() {
  const p = me(), n = stickerCount(p);
  view(`
    ${topBar(bi("stickers"), starPill())}
    <div class="stickers">${STICKERS.map((s, i) => `<div class="${i < n ? "" : "locked"}">${emo(i < n ? s : "❔")}</div>`).join("")}</div>
    <p class="prompt">${n < STICKERS.length ? `${STAR} ${20 - p.stars % 20} ${RIGHT} ${emo("🎁")}` : emo("🏆")}</p>`, { back: home });
}

// ---------- lessons ----------
// A lesson first shows the new things on cards, then asks about each one twice
// (first to recognize it, then to produce it), and ends with a few old words that are due.
function lesson(l) {
  const back = () => unit(l.u);
  const practice = () => runSteps(lessonSteps(l), { back, done: (right, total) => finish({ back, again: () => lesson(l), right, total, lesson: l }) });
  if (l.kind === "talk") playTalk(l, { back, done: practice });
  else deck({ cards: l.kind === "sounds" ? l.pairs.map(pairCard) : l.items.map(cardOf), back, done: practice });
}

const canSpell = w => w.kind === "word" && /^[a-z]+$/i.test(w.en) && w.en.length <= { kid: 6, teen: 9, adult: 12 }[me().age];
const canBuild = w => w.kind === "phrase" && w.en.split(" ").length >= 3;
const canGap = w => w.kind === "phrase" && gapSpots(w).length > 0;
// One question about one item. pass 1 = recognize it, pass 2 = produce it, pass 0 = a mix (for quizzes and review).
function stepFor(w, pass) {
  const kid = me().age === "kid";
  if (!pass) pass = oneOf([1, 2]);
  if (w.kind === "letter") return { type: pass === 1 ? "letter" : "first", w };
  if (w.twin) return { type: "pair", w };
  if (w.kind === "phrase") {
    if (pass === 2 && !kid && canGap(w) && Math.random() < .35) return { type: "gap", w };
    return { type: pass === 2 && canBuild(w) ? "build" : kid ? "listen" : oneOf(["listen", "meaning"]), w };
  }
  if (pass === 1) return { type: "listen", w };
  return { type: canSpell(w) && Math.random() < .5 ? "spell" : kid ? "read" : oneOf(["read", "meaning"]), w };
}
function lessonSteps(l) {
  if (l.kind === "talk") return l.items.map((ln, k) => ({ type: "reply", w: ln, prev: l.items[k - 1], lines: l.items })).filter(s => s.prev && s.w.who === "B");
  const mine = new Set(l.items);
  const old = pick(dueItems(me()).filter(w => !mine.has(w)), 3);
  return [...shuffle(l.items.map(w => stepFor(w, 1))), ...shuffle(l.items.map(w => stepFor(w, 2))), ...old.map(w => stepFor(w, 0))];
}

// Words that were answered a while ago come back here, the weakest and oldest first.
function review() {
  const p = me(), due = dueItems(p);
  if (!due.length) return toast(bi("nothingDue"));
  const list = shuffle(due).sort((a, b) => (p.due[a.key] || 0) - (p.due[b.key] || 0)).slice(0, 10);
  runSteps(list.map(w => stepFor(w, 0)), { back: home, done: (right, total) => finish({ back: home, again: review, right, total }) });
}

// Ask the questions one by one. A wrong answer comes back once more at the end.
function runSteps(steps, o) {
  const queue = [...steps], total = steps.length;
  if (!total) return o.back();   // nothing to ask: no free stars
  let right = 0, asked = 0;
  const next = () => {
    if (!queue.length) return o.done(right, total);
    const st = queue.shift();
    const c = { head: topBar(bar(asked, asked + queue.length + 1), starPill()), back: o.back };
    ASK[st.type](st, c, ok => {
      if (ok && !st.again) right++;
      if (!ok && !st.again) queue.push({ ...st, again: true });
      asked++; next();
    });
  };
  next();
}

// ---------- cards ----------
function cardOf(w) {
  if (w.kind === "letter") return { say: [w.letter.toUpperCase(), w.en], items: [w], html: `
    <div class="pic">${glyph(w)}</div>
    <div class="word small">${pic(w.pic)} <span class="ch"><u>${esc(w.en[0])}</u>${esc(w.en.slice(1))}</span></div>
    ${tr(T(w))}${SPEAK}` };
  return { say: w.en, items: [w], html: `
    <div class="pic ${w.pic[0] === "#" ? "" : "photo"}">${pic(w.pic)}</div>
    <div class="word ${w.kind === "phrase" ? "sentence" : ""}">${esc(w.en)}</div>
    ${tr(T(w))}${SPEAK}` };
}
// Two words that sound alike, side by side. Tap either one to hear it.
function pairCard(pair) {
  return { say: pair.map(w => w.en), items: pair, html: `
    ${bi("twoSounds", "hint")}
    <div class="pair">${pair.map(w => `<button class="half" data-a="hear" data-v="${esc(w.en)}">
      <span class="pic">${pic(w.pic)}</span><b class="word small">${esc(w.en)}</b>${tr(T(w))}</button>`).join("")}</div>` };
}
// The chalkboard. Nong Chang the teacher stands at it: he writes each card on the board, and for the next
// one he wipes the board and writes again (Back does the same with the card before).
// All the cards lie on the board at once, so it is as tall as the tallest one; data-pos="0" marks the one that shows.
// How it looks is in style.css (".board"); data-act on the board says what he is doing: "erase", "write",
// "aside" (stepping back to his place) or nothing (he faces us).
// While he works he really moves: mascot("writing") and mascot("erasing") are each 8 pictures in a row (he steps, his trunk
// strokes), shown one after the other. The chalk leaves falling dust; the eraser leaves a smear that fades.
// His speed, as milliseconds for the whole width of the board: wiping, writing, and stepping back to his place.
// Slow enough to see the eraser and the chalk in his trunk (at less than half of this it was over before one could look).
const WIPE = 850, WRITE = 1400, ASIDE = 600;
function deck(o) {
  const n = o.cards.length, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let i = 0, moves = [];
  view(`
    ${topBar(bar(1, n), starPill())}
    <div class="board">
      <div class="deck"><i class="smear"></i>${o.cards.map((c, k) => `<div class="card fc" data-k="${k}" data-pos="3">${c.html}</div>`).join("")}</div>
      <div class="tray" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="teacher" aria-hidden="true"><span>${mascot()}<i class="reel write">${mascot("writing")}</i><i class="reel erase">${mascot("erasing")}</i><b class="dust"></b></span></div>
    </div>
    <div class="row">
      <button class="wide blue" data-a="prev">${LEFT}</button>
      <button class="wide" data-a="next"></button>
    </div>`, {
    back: o.back,
    hear: el => say(el.dataset.v || o.cards[i].say), slow: () => say(o.cards[i].say, true),
    prev: () => { if (i) go(i - 1); },
    next: () => {
      const p = me();
      for (const w of o.cards[i].items) if (!(w.key in p.words)) p.words[w.key] = 0;
      save();
      if (i === n - 1) return o.done();
      go(i + 1);
    },
  });
  const g = gen;      // (if the person has left this screen meanwhile, gen has moved on and he stops)
  const board = $app.querySelector(".board"), teacher = board.querySelector(".teacher"), dust = board.querySelector(".dust"), cards = [...board.querySelectorAll(".fc")];
  const smear = board.querySelector(".smear"), deckBox = board.querySelector(".deck");
  let puffing = 0;
  const shown = () => cards.find(el => el.dataset.pos === "0");
  // "How far": 0 = he stands at the right and the whole card shows, 1 = he is at the left end and the board is empty.
  const walk = far => `translateX(${-100 * far}%)`;
  const far = () => teacher.offsetWidth ? Math.min(1, Math.max(0, -new DOMMatrix(getComputedStyle(teacher).transform).m41 / teacher.offsetWidth)) : 0;
  // Each thing on the card changes as his hand passes it. knots: a list of [how far, value] that says what it looks like when;
  // this turns that into the steps for going from one "how far" to another.
  function steps(knots, from, to, look) {
    const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
    const at = f => {
      if (f <= knots[0][0]) return knots[0][1];
      for (let k = 1; k < knots.length; k++) if (f <= knots[k][0]) return mix(knots[k - 1][1], knots[k][1], (f - knots[k - 1][0]) / (knots[k][0] - knots[k - 1][0]));
      return knots[knots.length - 1][1];
    };
    const stops = [0, ...knots.map(k => (k[0] - from) / (to - from)).filter(t => t > 0 && t < 1), 1].sort((a, b) => a - b);
    return stops.map(t => ({ offset: t, ...look(at(from + (to - from) * t)) }));
  }
  // The things on a card. For each: "from" and "to" are how far he is when its right end is finished and when its left end is reached.
  // A picture is stuck on (or plucked off) as the chalk passes its middle. Writing is there up to the chalk and not beyond,
  // with a soft end 14px long: in style.css the writing has a mask that fades out at its right end, and here the mask is made
  // as long as the part that is written. While the chalk is over the letters themselves, the soft end is exactly under it.
  function chalkAt(card) {          // for a card: how far he is when the chalk is at x (on the screen), and the other way round
    const box = card.getBoundingClientRect(), gap = (box.width - teacher.offsetWidth) / 2;       // the chalk stops this far from each side (see .teacher in style.css)
    return { farAt: x => Math.min(1, Math.max(0, (box.right - gap - x) / (box.width - 2 * gap))), xAt: f => box.right - gap - f * (box.width - 2 * gap) };
  }
  const masked = v => ({ maskSize: `${v[0]}px 100%`, webkitMaskSize: `${v[0]}px 100%` });
  function parts(card) {
    const { farAt } = chalkAt(card);
    return [...card.querySelectorAll(":scope > :not(.photo):not(.pair):not(.speak), .photo, .half")].map(el => {      // (the listen buttons stay: they are the same on every card)
      const r = el.getBoundingClientRect();
      if (el.matches(".photo, .half")) {
        const lo = Math.min(.76, Math.max(0, farAt((r.left + r.right) / 2) - .12));
        return { el, from: lo, to: lo + .24, knots: [[lo, [1, 1]], [lo + .09, [1.07, 1]], [lo + .15, [.85, 1]], [lo + .24, [.4, 0]]], look: v => ({ scale: v[0], opacity: v[1] }) };
      }
      const range = document.createRange();        // where the letters themselves begin and end (the box around them is wider)
      range.selectNodeContents(el);
      const ink = range.getBoundingClientRect();
      if (!ink.width) return { el, from: 1, to: 0, knots: [[0, [r.width + 14]], [1, [r.width + 14]]], look: masked };
      const a = farAt(ink.right + 9), b = Math.max(a + .01, farAt(ink.left - 5));      // the chalk a little past the last letter, and just before the first
      return { el, ink, from: a, to: Math.min(1, b + .01), knots: [[0, [r.width + 14]], [a, [ink.right + 14 - r.left]], [b, [ink.left - r.left]], [1, [0]]], look: masked };
    });
  }
  const span = card => { const ps = parts(card); return [Math.min(1, ...ps.map(p => p.from)), Math.max(.3, ...ps.map(p => p.to))]; };   // where the things on a card begin and end
  // What the eraser leaves: a pale smear where the writing was. It shows from the right, up to where the eraser has been, and
  // when he writes again it goes away under the chalk in the same way. smudge says how long it is for each "how far".
  let smudge = null;
  function lay(card, reach = Infinity) {       // reach: nothing was written to the right of this x (he was stopped in the middle of writing)
    const inks = parts(card).filter(p => p.ink).map(p => p.ink), home = deckBox.getBoundingClientRect(), { farAt } = chalkAt(card);
    const l = Math.min(...inks.map(r => r.left)) - 18, r = Math.min(reach, Math.max(...inks.map(r => r.right)) + 18), t = Math.min(...inks.map(r => r.top)) - 8, b = Math.max(...inks.map(r => r.bottom)) + 8;
    smudge = inks.length && r - l > 40 ? [[farAt(r + 4), [0]], [Math.max(farAt(r + 4) + .01, farAt(l - 20)), [r - l + 24]]] : null;
    if (smudge) Object.assign(smear.style, { left: l - home.left + "px", top: t - home.top + "px", width: r - l + "px", height: b - t + "px" });
  }
  // He goes on from wherever he is right now, so tapping again while he is busy never makes him jump.
  function sweep(to, whole, easing, then, from = far()) {
    const how = { duration: Math.max(60, whole * Math.min(.8, Math.abs(to - from))), easing, fill: "both" }, card = shown(), act = board.dataset.act;   // (a long sentence gets no more time than four fifths of the board: he hurries a little)
    moves.forEach(m => m.cancel());
    moves = [teacher.animate({ transform: [walk(from), walk(to)] }, how)];
    if (card && from !== to) {
      const ps = parts(card);
      for (const p of ps) moves.push(p.el.animate(steps(p.knots, from, to, p.look), how));
      if (act === "erase") {                   // the glow of dust at the eraser: only while there is something under it
        const at = Math.min(1, ...ps.map(p => p.from)), end = Math.max(at + .08, ...ps.map(p => p.to));
        moves.push(dust.animate(steps([[at - .03, [0]], [at + .03, [1]], [end - .05, [1]], [end, [0]]], from, to, v => ({ opacity: v[0] })), how));
      }
      if (smudge) {
        moves.push(smear.animate(steps(smudge, from, to, masked), how));
        if (act === "aside") moves.push(smear.animate({ opacity: [1, 0] }, how));      // what is left of it goes as he steps back
      }
    }
    moves[0].onfinish = () => { if (g === gen) then(); };
    return how.duration;
  }
  // Chalk dust in the air (drawn by ".mote" in style.css). While he wipes, small clouds are left behind the eraser. While he
  // writes, grains fall from under the lines he is writing: never among the letters, where they could be read as Lao marks.
  function puff(kind) {
    clearTimeout(puffing);
    for (const m of board.querySelectorAll(".mote")) m.animate({ opacity: 0 }, { duration: 150, fill: "forwards" }).onfinish = () => m.remove();   // what is still in the air goes quickly
    const inks = kind === "write" && shown() ? parts(shown()).filter(p => p.ink).map(p => p.ink) : [];
    const band = inks.length ? { l: Math.min(...inks.map(r => r.left)) - 6, r: Math.max(...inks.map(r => r.right)) + 10, floor: Math.max(...inks.map(r => r.bottom)) + 5 } : null;
    if (!kind || (kind === "write" && !band)) return;
    const next = () => {
      if (g !== gen) return;
      puffing = setTimeout(next, kind === "erase" ? 60 + Math.random() * 90 : 130 + Math.random() * 90);
      const home = board.getBoundingClientRect(), at = dust.getBoundingClientRect(), x = at.left + at.width / 2, mote = document.createElement("i");
      if (kind === "erase" ? getComputedStyle(dust).opacity < .5 : x < band.l || x > band.r) return;      // nothing under the eraser, or the chalk is not on the writing
      mote.className = "mote " + kind;
      if (kind === "erase") {
        const w = 18 + Math.random() * 22;
        Object.assign(mote.style, { width: w + "px", height: w * (.5 + Math.random() * .25) + "px", left: x - home.left - w / 2 + (Math.random() - .5) * 22 + "px", top: at.top + at.height / 2 - home.top - w * .3 + (Math.random() - .5) * 24 + "px" });
      } else Object.assign(mote.style, { left: x - home.left + (Math.random() - .5) * 8 + "px", top: Math.max(at.top + at.height * .3, band.floor) - home.top + "px" });
      mote.style.setProperty("--dx", (Math.random() - .5) * 14 + "px");
      mote.onanimationend = () => mote.remove();
      board.append(mote);
    };
    next();
  }
  const turnRound = el => el.animate({ scale: ["0.12 1", "1 1"] }, { duration: 170, easing: "cubic-bezier(.2, .7, .3, 1)" });      // a quick turn on the spot
  // He wipes only as far as there is something on the board (or as far as the next card will need).
  function wipe(turn) {
    const was = board.dataset.act;
    if (!was) turnRound(board.querySelector(".reel.erase"));         // he was facing us: he turns his back
    // A new smear, unless he was already wiping or was writing over one (then that one stays where it is).
    if (!(smudge && (was === "erase" || was === "write"))) lay(shown(), was === "write" ? chalkAt(shown()).xAt(far()) + 8 : Infinity);
    board.dataset.act = "erase";
    sfx("wipe", sweep(turn, WIPE, "cubic-bezier(.35, .1, .75, .75)", write));       // slow start, quick at the turn
    puff("erase");
  }
  function write(from) {
    cards.forEach((el, k) => { el.dataset.pos = k === i ? 0 : 3; });
    if (still) return say(o.cards[i].say);
    board.dataset.act = "write";
    const all = Math.min(from === undefined ? far() : from, span(shown())[0]);     // here everything is written
    sfx("chalk", sweep(all, WRITE, "cubic-bezier(.25, .25, .5, 1)", () => {
      say(o.cards[i].say);                 // the last letter is on the board: he says it, and steps back to his place
      board.dataset.act = "aside";
      puff();
      sweep(0, ASIDE, "cubic-bezier(.4, 0, .4, 1)", () => {
        moves.forEach(m => m.cancel()); moves = [];
        smudge = null;
        delete board.dataset.act;          // he turns round to us
        turnRound(teacher.querySelector(".drawn"));
      });
    }, from));
    puff("write");
  }
  function go(k) {
    const old = shown();
    i = k;
    grow(i + 1, n);
    $app.querySelector("[data-a=prev]").disabled = !i;
    $app.querySelector("[data-a=next]").innerHTML = i < n - 1 ? RIGHT : bi("done");
    warm(o.cards[i].say);                  // while he writes, the voice clip is fetched, so that he can say it the moment he is done
    if (i < n - 1) warm(o.cards[i + 1].say);
    if (still) return write();             // less movement asked for: he stays where he is, the new card fades in
    const turn = Math.max(old ? span(old)[1] : 0, span(cards[i])[1]);
    if (old) wipe(turn);
    else write(turn);                      // the very first card: the board is still empty, so he starts by writing
  }
  go(0);
}

// A conversation: the lines appear one at a time, like a chat. Tap a line to hear it again.
function playTalk(l, o) {
  const lines = l.items;
  let shown = 0;
  const draw = () => {
    // Nong Chang says what to do; the top bar shows how far the conversation is. His bubble only opens the first time,
    // not again for every line.
    view(`
      ${topBar(bar(shown + 1, lines.length), starPill())}
      <div class="prompt">${teach("listenTalk").replace('class="teach"', `class="teach ${shown ? "still" : ""}"`)}</div>
      <div class="chat">${lines.slice(0, shown + 1).map((ln, k) => `
        <button class="bubble ${ln.who === "B" ? "me" : ""} ${k === shown ? "new" : ""}" data-a="line" data-k="${k}">
          <span class="who">${emo(ln.who === "B" ? "👧" : "🧑")}</span>
          <span class="said"><b>${esc(ln.en)}</b>${tr(T(ln))}</span>
        </button>`).join("")}</div>
      <button class="wide" data-a="next">${shown < lines.length - 1 ? RIGHT : bi("done")}</button>`, {
      back: o.back,
      line: el => say(lines[+el.dataset.k].en),
      next: () => { if (shown >= lines.length - 1) return o.done(); shown++; draw(); },
    });
    window.scrollTo(0, document.body.scrollHeight);
    say(lines[shown].en);
  };
  draw();
}

// ---------- questions ----------
// Three wrong answers to show next to the right one: from the same unit if it has enough, else from anywhere.
// pics: also make sure no two of them have the same picture (for answers that are only a picture).
function optionsFor(w, n = 3, pics = false) {
  const fits = x => x !== w && x.en !== w.en && x.pic !== w.pic && (T(x) !== T(w) || !T(w));
  let pool = (w.kind === "phrase" ? w.unit.P : w.unit.W).filter(fits);
  if (pool.length < n) pool = itemsFor(me()).filter(x => x.kind === w.kind && fits(x));
  // No two answers may look the same: not the same English, and not the same translation.
  const seen = new Set(), out = [];
  for (const x of shuffle(pool)) if (!seen.has(x.en) && !seen.has(T(x) || x.en) && !(pics && seen.has(x.pic)) && out.length < n) { seen.add(x.en); seen.add(T(x) || x.en); seen.add(x.pic); out.push(x); }
  return shuffle([w, ...out]);
}
// A question with buttons to choose from. q = { prompt, opts: [{ html, ok }], say, auto, w, one, cls, after }
function choice(c, q, done) {
  let answered = false;
  view(`
    ${c.head}
    <div class="prompt">${q.prompt}</div>
    <div class="choices ${q.one ? "one" : q.cls || ""}">${q.opts.map((o, k) => `<button class="choice" data-a="ans" data-k="${k}">${o.html}</button>`).join("")}</div>`, {
    back: c.back,
    hear: () => say(q.auto || q.say), slow: () => say(q.auto || q.say, true),
    ans: el => {
      if (answered) return; answered = true;
      const ok = !!q.opts[+el.dataset.k].ok;
      if (q.w) mark(q.w, ok);
      beep(ok); say(q.say); mood(ok, ok ? "correct" : "");
      if (q.after) q.after(ok);
      if (!ok) el.classList.add("bad");
      $app.querySelectorAll(".choice")[q.opts.findIndex(x => x.ok)].classList.add("good");
      later(() => done(ok), (ok ? 900 : 1800) + 45 * q.say.length);
    },
  });
  if (q.auto) say(q.auto);
}
const cardBox = inner => `<div class="card">${inner}</div>`;
// Nong Chang on the question screens and in the games: he stands beside the question and asks it in a speech bubble.
// k: which question (a name from COURSE.ui). more: what else goes in the bubble (the listen buttons).
const teach = (k, more = "") => `<div class="teach"><span class="tch" aria-hidden="true">${mascot()}${mascot("cheer")}${mascot("oops")}</span><div class="says"><div class="q" aria-live="polite">${bi(k)}</div>${more}</div></div>`;
// His answer to what the learner did: mood(true) he cheers, mood(false) "oh!" with his hands on his cheeks, mood() he asks again.
// k: other words for the bubble, such as "correct" or "tryAgain" (the bubble keeps its size, so nothing below it moves).
function mood(ok, k) {
  const t = $app.querySelector(".teach");
  if (!t) return;
  const says = t.querySelector(".says"), q = t.querySelector(".q");
  if (ok === undefined) delete t.dataset.mood; else t.dataset.mood = ok ? "yes" : "no";
  if (q.dataset.was === undefined) { q.dataset.was = q.innerHTML; says.style.minHeight = says.offsetHeight + "px"; }
  q.innerHTML = k ? bi(k) : q.dataset.was;
}

// Fill the gap. Small grammar words come in sets: one is right, the others in its set are the wrong answers.
const GAPS = [["am", "is", "are"], ["do", "does"], ["have", "has"], ["a", "an"], ["I", "my", "me"], ["he", "his", "him"], ["she", "her"],
  ["we", "our", "us"], ["they", "their", "them"], ["you", "your"], ["was", "were"], ["don't", "doesn't"]];
const bare = t => t.replace(/[.,?!]+$/, "");
// The places in a sentence where a word can be taken out: a grammar word, or a longer word
// (then the wrong answers are words from the unit's other sentences; the translation shows which one fits).
function gapSpots(w) {
  if (w.spots) return w.spots;
  const u = w.unit, toks = w.en.split(" "), mine = new Set(toks.map(t => bare(t).toLowerCase()));
  u.gapPool = u.gapPool || [...new Set([...u.P.flatMap(x => x.en.split(" ").slice(1).map(bare)), ...u.W.map(x => x.en)].filter(t => /^[a-z]{3,}$/.test(t)))];
  const others = u.gapPool.filter(t => !mine.has(t));
  const spots = [];
  toks.forEach((t, k) => {
    const b = bare(t), start = k === 0 || /[.?!]$/.test(toks[k - 1]), low = b === "I" ? b : b.toLowerCase(), set = GAPS.find(g => g.includes(low));
    if (set) spots.push({ k, set, big: start || (b !== low) });
    else if (!start && /^[a-z]{4,}$/.test(b) && others.length >= 2) spots.push({ k, others });
  });
  return w.spots = spots;
}
function gapOf(w) {
  const spots = gapSpots(w), toks = w.en.split(" ");
  const grammar = spots.filter(x => x.set), plain = spots.filter(x => !x.set);
  const sp = grammar.length && (!plain.length || Math.random() < .65) ? oneOf(grammar) : oneOf(plain);
  const up = x => sp.big && x !== "I" ? x[0].toUpperCase() + x.slice(1) : x;
  const answer = bare(toks[sp.k]);
  return { answer, before: toks.slice(0, sp.k).join(" "), tail: toks[sp.k].slice(answer.length), after: toks.slice(sp.k + 1).join(" "),
    opts: shuffle(sp.set ? sp.set.map(up) : [answer, ...pick(sp.others, 2)]) };
}
const ASK = {
  // hear it, pick the picture (for a phrase: pick the meaning)
  listen(st, c, done) {
    const w = st.w, ph = w.kind === "phrase";
    choice(c, { w, say: w.en, auto: w.en, one: ph, prompt: teach("listenPick", SPEAK),
      opts: optionsFor(w).map(o => ({ ok: o === w, html: ph ? tr(T(o)) : `<span class="big">${pic(o.pic)}</span>${tr(T(o))}` })) }, done);
  },
  // see the picture and the meaning, pick the English
  read(st, c, done) {
    const w = st.w;
    choice(c, { w, say: w.en, prompt: cardBox(`<div class="pic">${pic(w.pic)}</div>${tr(T(w))}`) + teach("whichEn"),
      opts: optionsFor(w).map(o => ({ ok: o === w, html: `<b>${esc(o.en)}</b>` })) }, done);
  },
  // see and hear the English, pick the meaning
  meaning(st, c, done) {
    const w = st.w, ph = w.kind === "phrase";
    choice(c, { w, say: w.en, auto: w.en, one: ph, prompt: cardBox(`<div class="word ${ph ? "sentence" : ""}">${esc(w.en)}</div>${SPEAK}`) + teach("whichLo"),
      opts: optionsFor(w).map(o => ({ ok: o === w, html: tr(T(o)) })) }, done);
  },
  // hear a letter's name, pick the letter
  letter(st, c, done) {
    const w = st.w, name = w.letter.toUpperCase();
    choice(c, { w, say: name, auto: name, prompt: teach("listenPick", SPEAK),
      opts: optionsFor(w).map(o => ({ ok: o === w, html: glyph(o) })) }, done);
  },
  // see a picture and hear its word, pick the letter it starts with
  first(st, c, done) {
    const w = st.w;
    choice(c, { w, say: w.en, auto: w.en, prompt: cardBox(`<div class="pic">${pic(w.pic)}</div>${tr(T(w))}${SPEAK}`) + teach("firstLetter"),
      opts: optionsFor(w).map(o => ({ ok: o === w, html: glyph(o) })) }, done);
  },
  // hear one of two words that sound alike, pick which
  pair(st, c, done) {
    const w = st.w;
    choice(c, { w, say: w.en, auto: w.en, prompt: teach("listenPick", SPEAK),
      opts: shuffle([w, w.twin]).map(o => ({ ok: o === w, html: `<span class="big">${pic(o.pic)}</span><b>${esc(o.en)}</b>${tr(T(o))}` })) }, done);
  },
  // in a conversation: hear what the other person says, pick the answer
  reply(st, c, done) {
    const wrong = pick(st.lines.filter(x => x !== st.w && x !== st.prev && x.en !== st.w.en), 2);
    choice(c, { say: st.w.en, auto: st.prev.en, one: true,
      prompt: `<div class="chat"><div class="bubble"><span class="who">${emo("🧑")}</span><span class="said"><b>${esc(st.prev.en)}</b>${tr(T(st.prev))}</span></div></div>${teach("whatSay", SPEAK)}`,
      opts: shuffle([st.w, ...wrong]).map(o => ({ ok: o === st.w, html: `<b>${esc(o.en)}</b>` })) }, done);
  },
  // a sentence with one word missing, pick the word. The sentence is only spoken after the answer.
  gap(st, c, done) {
    const w = st.w, g = gapOf(w);
    choice(c, { w, say: w.en, cls: g.opts.length === 3 ? "three" : "",
      prompt: cardBox(`<div class="pic sm">${pic(w.pic)}</div>
        <div class="word sentence">${esc(g.before)} <span class="blank">&nbsp;</span>${esc(g.tail)} ${esc(g.after)}</div>${tr(T(w))}`) + teach("gapHint"),
      opts: g.opts.map(o => ({ ok: o === g.answer, html: `<b>${esc(o)}</b>` })),
      after: () => { const b = $app.querySelector(".blank"); b.textContent = g.answer; b.classList.add("filled"); } }, done);
  },
  // tap the letters to spell the word
  spell(st, c, done) {
    const w = st.w, age = me().age, target = w.en.toLowerCase();
    const extra = { kid: 0, teen: 1, adult: 2 }[age];
    const tiles = shuffle([...target, ...Array.from({ length: extra }, () => oneOf("abcdefghijklmnopqrstuvwxyz"))]);
    let typed = [], misses = 0, over = false;
    const paint = () => {
      $app.querySelector(".slots").innerHTML = [...target].map((_, k) => `<span class="slot">${typed[k] != null ? `<span>${tiles[typed[k]]}</span>` : ""}</span>`).join("");
      $app.querySelectorAll(".letter").forEach((b, k) => b.classList.toggle("used", typed.includes(k)));
    };
    view(`
      ${c.head}
      <div class="card"><div class="pic">${pic(w.pic)}</div>${tr(T(w))}${SPEAK}</div>
      <div class="prompt">${teach("tapLetters")}</div>
      <div class="slots" data-a="undo"></div>
      <div class="tiles">${tiles.map((l, k) => `<button class="letter" data-a="tap" data-k="${k}">${l}</button>`).join("")}</div>
      <button class="wide blue" data-a="undo" aria-label="Take back a letter">${ERASE}</button>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      undo: () => { if (!over) { typed.pop(); paint(); } },
      tap: el => {
        const k = +el.dataset.k;
        if (over || typed.includes(k) || typed.length >= target.length) return;
        if (!typed.length) mood();            // a new try: he asks again
        const from = el.getBoundingClientRect();
        typed.push(k); paint(); sfx("tap");
        fly($app.querySelectorAll(".slot")[typed.length - 1].firstChild, from);
        if (typed.length < target.length) return;
        const slots = $app.querySelector(".slots");
        if (typed.map(x => tiles[x]).join("") === target) {
          over = true; mark(w, !misses); beep(true); say(w.en); mood(true, "correct");
          slots.classList.add("good"); later(() => done(!misses), 1200);
        } else {
          beep(false); misses++; slots.classList.add("bad"); mood(false, misses < 2 ? "tryAgain" : "");
          if (misses >= 2) {
            // two misses: show the answer, then move on
            over = true; mark(w, false);
            later(() => {
              typed = []; [...target].forEach(ch => typed.push(tiles.findIndex((t, k) => t === ch && !typed.includes(k))));
              paint(); slots.classList.remove("bad"); say(w.en); later(() => done(false), 2200);
            }, 500);
          } else later(() => { typed = []; slots.classList.remove("bad"); paint(); }, 600);
        }
      },
    });
    paint(); say(w.en);
  },
  // tap the words to build the sentence
  build(st, c, done) {
    const w = st.w;
    const end = (w.en.match(/[.?!]$/) || [""])[0];
    const target = w.en.replace(/[.?!]$/, "").split(" ");
    const tiles = shuffle(target.map((t, k) => ({ t, k })));
    let typed = [], misses = 0, over = false;
    const paint = () => {
      $app.querySelector(".slots").innerHTML = typed.map((x, n) => `<button class="letter" data-a="remove" data-n="${n}">${esc(tiles[x].t)}</button>`).join(" ") + (typed.length === target.length ? `<span class="slot">${end}</span>` : "");
      $app.querySelectorAll(".tiles .letter").forEach((b, k) => b.classList.toggle("used", typed.includes(k)));
    };
    view(`
      ${c.head}
      <div class="card"><div class="pic">${pic(w.pic)}</div>${tr(T(w))}${SPEAK}</div>
      <div class="prompt">${teach("tapWords")}</div>
      <div class="slots"></div>
      <div class="tiles">${tiles.map((x, k) => `<button class="letter" data-a="tap" data-k="${k}">${esc(x.t)}</button>`).join("")}</div>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      remove: el => { if (!over) { typed.splice(+el.dataset.n, 1); paint(); } },
      tap: el => {
        const k = +el.dataset.k;
        if (over || typed.includes(k)) return;
        if (!typed.length) mood();            // a new try: he asks again
        const from = el.getBoundingClientRect();
        typed.push(k); paint(); sfx("tap");
        fly([...$app.querySelectorAll(".slots .letter")].pop(), from);
        if (typed.length < target.length) return;
        const slots = $app.querySelector(".slots");
        if (typed.map(x => tiles[x].t).join(" ") === target.join(" ")) {
          over = true; mark(w, !misses); beep(true); say(w.en); mood(true, "correct");
          slots.classList.add("good"); later(() => done(!misses), 1000 + 60 * w.en.length);
        } else {
          beep(false); misses++; slots.classList.add("bad"); mood(false, misses < 2 ? "tryAgain" : "");
          if (misses >= 2) {
            over = true; mark(w, false);
            later(() => {
              typed = target.map((_, n) => tiles.findIndex(x => x.k === n));
              paint(); slots.classList.remove("bad"); say(w.en); later(() => done(false), 1600 + 60 * w.en.length);
            }, 500);
          } else later(() => { typed = []; slots.classList.remove("bad"); paint(); }, 600);
        }
      },
    });
    paint();
  },
};

// ---------- practice games (on a unit's page) ----------
function game(act, u) {
  const back = () => unit(u), again = () => game(act, u);
  const end = (right, total) => finish({ back, again, right, total, best: u.id + ":" + act });
  const c = { u, back, again, end };
  if (act === "learn") return deck({ cards: u.kind === "sounds" ? u.PAIRS.map(pairCard) : (u.W.length ? u.W : u.P).map(cardOf), back, done: () => finish({ back, again, plain: true }) });
  if (act === "quiz") return runSteps(pick([...u.W, ...u.P], 8).map(w => stepFor(w, w.kind !== "phrase" && !w.twin ? oneOf([1, 1, 2]) : 1)).map(s => s.type === "spell" ? { ...s, type: "read" } : s), { back, done: end });
  if (act === "spell") {
    let list = u.W.filter(canSpell);
    if (list.length < 3) list = u.W.filter(w => /^[a-z]+$/i.test(w.en));
    return runSteps(pick(list, 6).map(w => ({ type: "spell", w })), { back, done: end });
  }
  if (act === "build") return runSteps(pick(u.P.filter(canBuild), 6).map(w => ({ type: "build", w })), { back, done: end });
  if (act === "gap") return runSteps(pick(u.P.filter(canGap), 6).map(w => ({ type: "gap", w })), { back, done: end });
  if (act === "pop") return popGame({ words: u.W, glyphs: u.kind === "letters", back, best: u.id + ":pop" });
  if (act === "role") return role(c);
  if (act === "match") return match(c);
  if (act === "say") return sayIt(c);
}

function match(c) {
  const letters = c.u.kind === "letters";
  const pairs = pick(c.u.W, me().age === "kid" ? 4 : 6);
  const cards = shuffle(pairs.flatMap((w, k) => [{ k, side: "a", w }, { k, side: "b", w }]));
  // Each pair is a picture with its English word and the meaning; for the alphabet, a big letter and its small letter.
  const face = cd => letters
    ? `<span class="glyph">${cd.side === "a" ? cd.w.letter.toUpperCase() : cd.w.letter}</span>`
    : cd.side === "a" ? `<span class="big">${pic(cd.w.pic)}</span><b>${esc(cd.w.en)}</b>` : tr(T(cd.w));
  const sound = w => letters ? w.letter.toUpperCase() : w.en;
  let open = [], found = 0, tries = 0, busy = false;
  view(`
    ${topBar(bar(0, pairs.length), starPill())}
    <div class="prompt">${teach("findPairs")}</div>
    <div class="memory">${cards.map((cd, i) => `<button class="mcard" data-a="flip" data-i="${i}" aria-label="Card ${i + 1}">
      <span class="mc-in"><span class="mc-face mc-back">${mascot("head")}</span><span class="mc-face mc-front">${face(cd)}</span></span>
    </button>`).join("")}</div>`, {
    back: c.back,
    flip: el => {
      const cd = cards[+el.dataset.i];
      if (busy || cd.done || open.includes(el)) return;
      if (!open.length) mood();             // a new try: he asks again
      el.classList.add("open"); sfx("flip");
      if (cd.side === "a") say(sound(cd.w));
      open.push(el);
      if (open.length < 2) return;
      tries++;
      const [a, b] = open.map(x => cards[+x.dataset.i]);
      if (a.k === b.k) {
        a.done = b.done = true; found++;
        open.forEach(x => x.classList.add("found"));
        open = []; mark(a.w, true); beep(true); say(sound(a.w)); mood(true, "correct"); grow(found, pairs.length);
        if (found === pairs.length) later(() => finish({ back: c.back, again: c.again, right: pairs.length, total: tries, best: c.u.id + ":match", cut: [.75, .5] }), 900);
      } else {
        busy = true; mood(false);
        later(() => { open.forEach(x => x.classList.remove("open")); open = []; busy = false; mood(); }, 1100);
      }
    },
  });
}

// What was heard and what was wanted are compared as plain small letters, with numbers written as words.
const NUM = { 0: "zero", 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten" };
const norm = s => s.toLowerCase().replace(/\d+/g, d => NUM[d] || d).replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
// Listen once through the microphone. btn is the mic button, fb the place for messages;
// got(guesses) is called with what the browser heard (its best guesses, most likely first).
function listenTo(btn, fb, got) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // Tapping again while listening stops it, so the button can never get stuck.
  if (rec) return rec.quit("");
  stopVoice();
  const g = gen, r = new SR();
  let heard = false, began = false, msg = "";
  rec = r; r.lang = COURSE.speech; r.maxAlternatives = 5; r.interimResults = false;
  btn.classList.add("on"); fb.innerHTML = bi("listening");
  // Some browsers (Firefox) accept start() but never really listen. If nothing begins
  // within 8 seconds (time to answer the permission pop-up), give up and say so. After 12 seconds, stop and use what was heard.
  const t1 = setTimeout(() => { if (!began) r.quit(bi("noMic")); }, 8000);
  const t2 = setTimeout(() => { try { r.stop(); } catch {} }, 12000);
  // Clean up without waiting for the browser's "end" event, which may never come.
  r.quit = m => { msg = m; try { r.abort(); } catch {} r.onend(); };
  r.onstart = r.onaudiostart = () => { began = true; };
  r.onresult = e => {
    heard = true;
    if (g === gen) got([...e.results[0]].map(a => a.transcript));
  };
  r.onerror = e => {
    msg = e.error === "not-allowed" ? bi("micBlocked")
        : e.error === "no-speech" ? bi("noHear")
        : e.error === "aborted" ? msg
        : /network|service-not-allowed|language-not-supported|audio-capture/.test(e.error) ? bi("noMic")
        : bi("tryAgain");
  };
  r.onend = () => {
    if (r.ended) return;
    r.ended = true;
    clearTimeout(t1); clearTimeout(t2);
    if (rec === r) rec = null;
    if (g !== gen) return;
    btn.classList.remove("on");
    if (!heard) fb.innerHTML = msg;
  };
  try { r.start(); } catch { r.quit(bi("noMic")); }
}

function sayIt(c) {
  if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) return toast(bi("noMic"), 3500);
  const rounds = pick([...c.u.W, ...c.u.P], 5);
  let i = 0, right = 0;
  const round = () => {
    if (i >= rounds.length) return c.end(right, rounds.length);
    const w = rounds[i];
    let tries = 0;
    view(`
      ${topBar(bar(i, rounds.length), starPill())}
      <div class="prompt">${teach("pressMic")}</div>
      <div class="card"><div class="pic">${pic(w.pic)}</div>
        <div class="word ${w.kind === "phrase" ? "sentence" : ""}">${esc(w.en)}</div>${tr(T(w))}${SPEAK}</div>
      <button class="mic" data-a="mic" aria-label="Microphone">${emo("🎤")}</button>
      <div class="feedback"></div>
      <button class="wide blue" data-a="skip">${bi("skip")}</button>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      skip: () => { i++; round(); },
      mic: btn => {
        const fb = $app.querySelector(".feedback");
        mood();                               // a new try: he asks again
        listenTo(btn, fb, alts => {
          const ok = alts.some(a => norm(a).includes(norm(w.en)));
          tries++;
          if (ok) {
            if (tries === 1) right++;
            mark(w, true); beep(true); mood(true, "correct");
            fb.innerHTML = ""; i++; later(round, 1400);
          } else {
            beep(false); mood(false, "tryAgain");
            fb.innerHTML = bi2(`${COURSE.ui.heard}: "${esc(alts[0])}"`, L().ui.tryAgain || "");
          }
        });
      },
    });
    say(w.en);
  };
  round();
}

// Role play: the app speaks one side of the unit's conversation and the learner answers, by tapping the
// right line or by saying it. c = { u, back, end }
function role(c) {
  const p = me(), lines = c.u.T, canHear = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const pause = ln => 700 + 70 * ln.en.length;       // about how long a line takes to say
  let k = 0, right = 0, miss = false, opts = [], drawn = 0;      // drawn: how many lines were on the screen before
  const bubble = (ln, fresh) => `<button class="bubble ${ln.who === "B" ? "me" : ""} ${fresh ? "new" : ""}" data-a="line" data-k="${lines.indexOf(ln)}">
    <span class="who">${emo(ln.who === "B" ? p.avatar : "🧑")}</span><span class="said"><b>${esc(ln.en)}</b>${tr(T(ln))}</span></button>`;
  // The learner's line was right: show it, say it, then let the other person answer.
  const good = () => { if (!miss) right++; beep(true); const ln = lines[k++]; draw(); say(ln.en); later(step, pause(ln)); };
  const bad = el => { miss = true; sfx("wrong"); mood(false, "tryAgain"); if (el) { el.classList.add("bad"); el.disabled = true; } };
  function draw() {
    const mine = k < lines.length && lines[k].who === "B";
    if (mine) { opts = shuffle([lines[k], ...pick(lines.filter(x => x.en !== lines[k].en && x !== lines[k - 1]), 2)]); miss = false; }
    const fresh = k > drawn; drawn = k;               // only a line that was not there before pops in
    view(`
      ${topBar(bar(k, lines.length), starPill())}
      <div class="chat">${lines.slice(0, k).map((ln, n) => bubble(ln, fresh && n === k - 1)).join("")}</div>
      ${mine ? `<div class="prompt">${teach(canHear ? "orSay" : "whatSay")}</div>
        <div class="choices one">${opts.map((o, n) => `<button class="choice" data-a="ans" data-k="${n}"><b>${esc(o.en)}</b></button>`).join("")}</div>
        ${canHear ? `<button class="mic small" data-a="mic" aria-label="Microphone">${emo("🎤")}</button><div class="feedback"></div>` : ""}` : ""}`, {
      back: c.back,
      line: el => say(lines[+el.dataset.k].en),
      ans: el => opts[+el.dataset.k] === lines[k] ? good() : bad(el),
      mic: btn => {
        const fb = $app.querySelector(".feedback");
        listenTo(btn, fb, alts => {
          // which of the answers on screen is closest to what was heard: the share of its words that were said
          const near = o => Math.max(...alts.map(a => { const said = norm(a).split(" "), want = norm(o.en).split(" "); return want.filter(x => said.includes(x)).length / want.length; }));
          const best = opts.reduce((a, b) => near(b) > near(a) ? b : a);
          if (near(best) < .7) return fb.innerHTML = bi2(`${COURSE.ui.heard}: "${esc(alts[0])}"`, L().ui.tryAgain || "");
          best === lines[k] ? good() : (bad($app.querySelectorAll(".choice")[opts.indexOf(best)]), fb.innerHTML = bi("tryAgain"));
        });
      },
    });
    window.scrollTo(0, document.body.scrollHeight);
  }
  // Whose turn is it? The other person's lines are shown and spoken; at the learner's line the answers appear.
  function step() {
    if (k >= lines.length) return c.end(right, lines.filter(l => l.who === "B").length);
    if (lines[k].who === "B") return draw();
    const ln = lines[k++];
    draw(); say(ln.en);
    if (k >= lines.length || lines[k].who !== "B") later(step, pause(ln));
  }
  step();
}

// ---------- more games: the daily challenge and the game room ----------
// A short mixed set of things already learned, the ones that are due first. Finishing it gives a bonus sticker, once a day.
function daily() {
  const p = me(), d = dayNum(), known = itemsFor(p).filter(w => w.key in p.words);
  if (known.length < 6) return toast(bi("dailyLocked"), 3000);
  const due = known.filter(w => (p.due[w.key] || 0) <= d).sort((a, b) => (p.due[a.key] || 0) - (p.due[b.key] || 0)).slice(0, 5);
  const more = pick(known.filter(w => !due.includes(w)), 8 - due.length);
  runSteps(shuffle([...due, ...more]).map(w => stepFor(w, 0)), { back: home, done: (right, total) => finish({ back: home, again: home, right, total, daily: true }) });
}

// The words for the game room: the ones this person has met so far. Someone new gets the first words of the course.
function playWords(p) {
  const all = unitsFor(p).filter(u => u.kind !== "sounds").flatMap(u => u.W), known = all.filter(w => w.key in p.words);
  return known.length >= 12 ? known : [...new Set([...known, ...all.slice(0, 14)])];
}
function arcade() {
  const p = me(), best = p.best || {}, top = p.top || {};
  const tile = (a, label, extra) => `<button class="tile" data-a="${a}"><span class="big">${emo(GAMES[a])}</span>${label}${extra}</button>`;
  view(`
    ${topBar(bi("play"), starPill())}
    <div class="grid">
      ${tile("speed", bi("speed"), `<span>${emo("🏆")} ${top.speed || 0}</span>`)}
      ${tile("pop", bi("pop"), stars3(best["all:pop"] || 0))}
      ${tile("sort", bi("sort"), stars3(best["all:sort"] || 0))}
    </div>
    <h2>${bi("find")}</h2>
    <div class="grid">${COURSE.scenes.map(sc => `<button class="tile" data-a="find" data-id="${sc.id}">
      <span class="big">${emo(sc.icon)}</span>${bi2(esc(sc.title), (L().scenes || {})[sc.id] || "")}${stars3(best["find:" + sc.id] || 0)}</button>`).join("")}</div>`, {
    back: home,
    speed: () => speed(),
    pop: () => popGame({ words: playWords(p), back: arcade, best: "all:pop" }),
    sort: () => sortIt(),
    find: el => findIt(COURSE.scenes.find(sc => sc.id === el.dataset.id)),
  });
}

// Pop the balloon: a word is spoken and balloons float up, each with a picture. Pop the right one before it gets away.
// o = { words, glyphs (the alphabet: letters instead of pictures), back, best }
function popGame(o) {
  const p = me(), kid = p.age === "kid";
  const rounds = pick(o.words, kid ? 6 : 8), secs = { kid: 10, teen: 8, adult: 7 }[p.age];
  const COLORS = [["#ffb3c1", "#ef476f"], ["#ffe29a", "#ffb703"], ["#b5e3f7", "#219ebc"], ["#b7ecd0", "#52b788"], ["#dcc6ff", "#9b5de5"]];
  let i = -1, right = 0, w, opts, miss, over;
  const sound = () => o.glyphs ? w.letter.toUpperCase() : w.en;
  view(`
    ${topBar(bar(0, rounds.length), starPill())}
    <div class="prompt">${teach("popHint", SPEAK)}</div>
    <div class="sky"></div>`, {
    back: o.back,
    hear: () => say(sound()), slow: () => say(sound(), true),
    pop: el => {
      if (over || el.classList.contains("no")) return;
      if (opts[+el.dataset.k] !== w) { miss = true; el.classList.add("no"); mood(false, "tryAgain"); return sfx("wrong"); }
      el.classList.add("pop"); sfx("pop"); mood(true, "correct"); settle();
    },
  });
  const sky = $app.querySelector(".sky");
  // The round is over (the balloon was popped, or it got away): the others drift off, then the next word comes.
  function settle() {
    over = true;
    if (!miss) right++;
    if (w.key in p.words) mark(w, !miss);
    sky.querySelectorAll(".balloon:not(.pop):not(.show)").forEach(b => b.classList.add("away"));
    say(sound());
    later(next, miss ? 1800 : 1000);
  }
  // The right balloon reached the top without being popped: bring it back for a moment to show which one it was.
  sky.addEventListener("animationend", e => {
    if (over || e.animationName !== "rise" || opts[+e.target.dataset.k] !== w) return;
    miss = true; e.target.classList.add("show"); sfx("wrong"); mood(false); settle();
  });
  function next() {
    if (++i >= rounds.length) return finish({ back: o.back, again: () => popGame(o), right, total: rounds.length, best: o.best });
    w = rounds[i]; miss = over = false; mood();
    opts = optionsFor(w, kid ? 2 : 3, true);
    const lanes = shuffle(opts.map((_, k) => k)), cols = shuffle(COLORS);
    grow(i, rounds.length);
    sky.style.setProperty("--h", sky.clientHeight + "px");
    sky.innerHTML = opts.map((x, k) => `<button class="balloon" data-a="pop" data-k="${k}" aria-label="Balloon ${k + 1}"
      style="left:${((lanes[k] + .5) * 100 / opts.length).toFixed(1)}%;--t:${(secs * (.9 + Math.random() * .25)).toFixed(2)}s;--d:${(Math.random() * 1.2).toFixed(2)}s;--c1:${cols[k][0]};--c2:${cols[k][1]}">
      <span class="skin"><span class="in">${o.glyphs ? glyph(x) : pic(x.pic)}</span></span></button>`).join("");
    say(sound());
  }
  next();
}

// Speed round: one minute, as many right answers as possible. The best score is kept for each person.
function speed() {
  const p = me(), pool = playWords(p), SECS = 60, goal = { kid: 12, teen: 16, adult: 18 }[p.age];
  let queue = [], score = 0, asked = 0, w, opts, busy = false, over = false;
  view(`
    <div class="top"><button class="back" data-a="back" aria-label="Back">${LEFT}</button>
      <div class="title"><div class="progress timer"><i style="animation-duration:${SECS}s"></i></div></div><span class="pill count">${emo("✅")} 0</span></div>
    <div class="prompt">${teach("listenPick", SPEAK)}</div>
    <div class="choices"></div>`, {
    back: arcade,
    hear: () => say(w.en), slow: () => say(w.en, true),
    ans: el => {
      if (busy || over) return;
      busy = true; asked++;
      const ok = opts[+el.dataset.k] === w;
      if (w.key in p.words) mark(w, ok);
      if (ok) score++;
      beep(ok); mood(ok);
      el.classList.add(ok ? "good" : "bad");
      if (!ok) box.children[opts.indexOf(w)].classList.add("good");
      $app.querySelector(".count").innerHTML = `${emo("✅")} ${score}`;
      later(ask, ok ? 350 : 1100);
    },
  });
  const box = $app.querySelector(".choices");
  function ask() {
    if (over) return;
    if (!queue.length) queue = shuffle(pool);
    w = queue.pop(); opts = optionsFor(w); busy = false; mood();
    box.innerHTML = opts.map((o, k) => `<button class="choice" data-a="ans" data-k="${k}"><span class="big">${pic(o.pic)}</span>${tr(T(o))}</button>`).join("");
    say(w.en);
  }
  later(() => {
    over = true; stopVoice(); toast(bi("timeUp"), 1300);
    later(() => finish({ back: arcade, again: speed, right: score, total: asked, score, top: "speed",
      stars: score >= goal ? 3 : score >= goal / 2 ? 2 : score ? 1 : 0, gain: Math.min(15, Math.ceil(score / 2) + (score ? 1 : 0)) }), 1300);
  }, SECS * 1000);
  ask();
}

// Sort it: two baskets (two units of the course, like Animals and Food). Each picture goes into one of them:
// tap the basket, or drag the picture onto it.
function sortIt() {
  const p = me(), kinds = COURSE.sort, us = unitsFor(p).filter(u => kinds[u.id]);
  const begun = us.filter(u => lessonsOf(u).some(l => p.done[l.id]));
  // Two units of different kinds (never Animals against More Animals); units the person has studied, when there are enough.
  const two = from => { const a = oneOf(from), rest = from.filter(u => kinds[u.id] !== kinds[a.id]); return rest.length ? [a, oneOf(rest)] : null; };
  const [a, b] = (begun.length > 1 && two(begun)) || two(us);
  // A thing that is in both units (the color orange, the fruit orange) is left out.
  const clear = (u, other) => u.W.filter(w => !other.W.some(x => x.en === w.en || x.pic === w.pic));
  const n = p.age === "kid" ? 4 : 5;
  const items = shuffle([...pick(clear(a, b), n), ...pick(clear(b, a), n)]), bins = shuffle([a, b]);
  let i = -1, right = 0, w, busy = false, off = [0, 0];
  view(`
    ${topBar(bar(0, items.length), starPill())}
    <div class="prompt">${teach("sortHint")}</div>
    <div class="sortbox"></div>
    <div class="bins">${bins.map((u, k) => `<button class="bin" data-a="bin" data-k="${k}"><span class="big">${emo(u.icon)}</span>${bi2(esc(u.title), unitTitle(u))}</button>`).join("")}</div>`, {
    back: arcade,
    hear: () => { if (!busy) say(w.en); },
    bin: el => drop(+el.dataset.k),
  });
  const box = $app.querySelector(".sortbox"), binEls = [...$app.querySelectorAll(".bin")];
  function drop(k) {
    if (busy) return;
    busy = true;
    const ok = bins[k] === w.unit, goal = binEls[bins.indexOf(w.unit)], card = box.firstElementChild;
    beep(ok); mood(ok, ok ? "correct" : "");
    if (ok) right++; else binEls[k].classList.add("bad");
    goal.classList.add("good");
    // the picture slides into the basket where it belongs
    const from = card.getBoundingClientRect(), to = goal.getBoundingClientRect();
    card.style.transition = "transform .45s ease-in, opacity .45s ease-in";
    card.style.transform = `translate(${off[0] + to.left + to.width / 2 - from.left - from.width / 2}px, ${off[1] + to.top + to.height / 2 - from.top - from.height / 2}px) scale(.2)`;
    card.style.opacity = 0;
    later(() => { binEls.forEach(x => x.classList.remove("good", "bad")); next(); }, ok ? 700 : 1200);
  }
  function next() {
    if (++i >= items.length) return finish({ back: arcade, again: sortIt, right, total: items.length, best: "all:sort" });
    w = items[i]; busy = false; off = [0, 0]; mood();
    grow(i, items.length);
    box.innerHTML = `<button class="card sortcard" data-a="hear"><div class="pic">${pic(w.pic)}</div><div class="word small">${esc(w.en)}</div>${tr(T(w))}</button>`;
    // dragging: the picture follows the finger, and is dropped on whatever basket is under it
    const card = box.firstElementChild;
    let sx = null, sy, moved;
    card.onpointerdown = e => { if (busy) return; sx = e.clientX; sy = e.clientY; moved = false; try { card.setPointerCapture(e.pointerId); } catch {} };
    card.onpointermove = e => {
      if (sx == null || busy) return;
      off = [e.clientX - sx, e.clientY - sy];
      if (Math.hypot(...off) > 8) moved = true;
      if (moved) card.style.transform = `translate(${off[0]}px, ${off[1]}px)`;
    };
    card.onpointerup = card.onpointercancel = e => {
      if (sx == null) return;
      sx = null;
      if (!moved || busy) return void (off = [0, 0]);
      card.style.visibility = "hidden";
      const under = document.elementFromPoint(e.clientX, e.clientY), bin = under && under.closest(".bin");
      card.style.visibility = "";
      if (bin) drop(+bin.dataset.k); else { off = [0, 0]; card.style.transform = ""; }
    };
    say(w.en);
  }
  next();
}

// Find it: a big picture full of things. A word is spoken and shown; tap that thing in the picture.
const thingsOf = sc => sc.T || (sc.T = sc.things.map(t => ({ ...t, w: COURSE.units.find(u => u.id === t.w.split(":")[0]).W.find(x => x.en === t.w.split(":")[1]) })));
function findIt(sc) {
  const p = me(), things = thingsOf(sc), rounds = pick(things, Math.min(8, things.length));
  let i = -1, right = 0, miss = 0, busy = false, t;
  view(`
    ${topBar(bar(0, rounds.length), starPill())}
    <div class="prompt">${teach("findHint", `<div class="ask"></div>`)}</div>
    <div class="scene" style="background-image:url(${scenePic(sc.id)})">${things.map((x, k) =>
      `<button class="thing" data-a="thing" data-k="${k}" style="left:${x.x}%;top:${x.y}%;width:${x.s}%" aria-label="Thing ${k + 1}">${pic(x.w.pic)}</button>`).join("")}</div>
    <div class="cap"></div>`, {
    back: arcade,
    hear: () => say(t.w.en), slow: () => say(t.w.en, true),
    thing: el => {
      if (busy) return;
      const x = things[+el.dataset.k];
      // whatever was tapped, say what it is called
      $app.querySelector(".cap").innerHTML = `${pic(x.w.pic)} <b>${esc(x.w.en)}</b> · ${tr(T(x.w))}`;
      if (x !== t) {
        miss++; sfx("wrong"); mood(false, "tryAgain");
        el.classList.remove("no"); void el.offsetWidth; el.classList.add("no");
        if (miss >= 2) els[things.indexOf(t)].classList.add("hint");   // two misses: the right one starts to glow
        return;
      }
      busy = true; beep(true); say(t.w.en); mood(true, "correct");
      el.classList.remove("hint"); el.classList.add("found");
      if (!miss) right++;
      if (t.w.key in p.words) mark(t.w, !miss);
      later(next, 1500);
    },
  });
  const els = [...$app.querySelectorAll(".thing")];
  function next() {
    if (++i >= rounds.length) return finish({ back: arcade, again: () => findIt(sc), right, total: rounds.length, best: "find:" + sc.id });
    t = rounds[i]; miss = 0; busy = false; mood();
    els.forEach(e => e.classList.remove("found", "no", "hint"));
    grow(i, rounds.length);
    $app.querySelector(".ask").innerHTML = `<b class="word small">${esc(t.w.en)}</b>${SPEAK}`;
    $app.querySelector(".cap").innerHTML = "";
    say(t.w.en);
  }
  next();
}

// ---------- results ----------
// o = { back, again, right, total, lesson, best, cut, plain, stars, gain, score, top, daily }
//   lesson: the lesson that was just finished.  best: where to remember a game's best stars.
//   plain:  just looking through the cards. That earns one star and no score.
//   score, top: a game with points (the speed round), and where to remember the highest score.
//   daily:  the daily challenge, which gives a bonus sticker the first time it is finished each day.
function finish(o) {
  const p = me();
  const ratio = o.total ? o.right / o.total : 1, [hi, mid] = o.cut || [.9, .6];
  const stars = o.plain ? 0 : o.stars != null ? o.stars : ratio >= hi ? 3 : ratio >= mid ? 2 : 1;
  const gain = o.gain != null ? o.gain : o.plain ? 1 : o.right + 2;
  const had = stickerCount(p), level = levelOf(p), bonus = !!o.daily && p.daily !== today();
  if (o.daily) p.daily = today();
  if (bonus) p.bonus = (p.bonus || 0) + 1;
  addStars(gain);
  const won = STICKERS.slice(had, stickerCount(p));
  if (o.lesson) { p.done[o.lesson.id] = Math.max(p.done[o.lesson.id] || 0, stars); p.last = o.lesson.id; }
  if (o.best) p.best[o.best] = Math.max(p.best[o.best] || 0, stars);
  const tops = p.top = p.top || {}, record = !!o.top && o.score > (tops[o.top] || 0);
  if (record) tops[o.top] = o.score;
  save();
  const path = o.lesson ? pathOf(p) : [], nx = o.lesson && path[path.indexOf(o.lesson) + 1];
  view(`
    <div class="result card">
      <div class="hero"><div class="mascot">${mascot("cheer")}</div></div>
      ${o.plain ? "" : `<div class="starsBig">${stars3(stars)}</div>`}
      <h1>${bi("great")}</h1>
      ${o.top ? `<div class="points"><b>${o.score}</b>${bi("score")}</div>
        <div class="gain">${record ? `${emo("🎉")} ${line("newBest")}` : `${emo("🏆")} ${line("best")}: ${tops[o.top]}`}</div>` : ""}
      <div class="gain">+${gain} ${STAR} ${line("stars")}</div>
      ${won.length ? `<p class="won">${won.map(emo).join(" ")}</p>${bi(bonus ? "bonus" : "newSticker")}` : ""}
      ${levelOf(p) > level ? `<p>${emo("🏅")} ${bi("levelUp")} ${COURSE.ui.level} ${levelOf(p)}</p>` : ""}
    </div>
    ${nx ? `<button class="wide green" data-a="nx">${bi("nextLesson")}</button>` : ""}
    <div class="row">
      <button class="wide blue" data-a="back">${LEFT}</button>
      <button class="wide" data-a="again">${emo("🔁")}</button>
    </div>`, { back: o.back, again: o.again, nx: () => lesson(nx) });
  sfx("win"); if (won.length || levelOf(p) > level) sfx("prize");
  confetti(stars * 40 + 20 + (won.length ? 60 : 0));
}

function confetti(n) {
  if (calm.matches) return;
  const cv = document.getElementById("confetti"), x = cv.getContext("2d");
  cv.width = innerWidth; cv.height = innerHeight;
  const cols = ["#ffb703", "#fb8500", "#219ebc", "#52b788", "#ef476f", "#8ecae6"];
  const ps = Array.from({ length: n }, () => ({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * .5, vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 3, r: 4 + Math.random() * 5, c: oneOf(cols), a: Math.random() * 6 }));
  // It falls for 2.5 seconds and fades away over the last 0.4, so it never stops in mid-air.
  // The pieces move by the clock (k = how many sixtieths of a second went by), so they fall equally fast on every screen.
  const t0 = performance.now(), LONG = 2500, FADE = 400;
  let last = t0;
  const step = t => {
    const k = Math.max(0, Math.min(3, (t - last) / (1000 / 60))), left = LONG - (t - t0);
    last = t;
    x.clearRect(0, 0, cv.width, cv.height);
    if (left <= 0) return;
    x.globalAlpha = Math.min(1, left / FADE);
    ps.forEach(p => { p.x += p.vx * k; p.y += p.vy * k; p.a += .1 * k; x.fillStyle = p.c; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); x.restore(); });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Stickers: one for every 20 stars, and a bonus one for each finished daily challenge
const STICKERS = ["🐘", "🦋", "🌈", "🦄", "🐼", "🌺", "🚀", "🐬", "🍦", "🦁", "🎈", "🐢", "🌟", "🐙", "🍓", "🦜", "🏆", "🐨", "🎨", "👑",
  "🦊", "🌻", "🎸", "🐳", "🍉", "🦖", "🎠", "🐝", "🌙", "🍭", "🦉", "⚽", "🐞", "🎪", "🍩", "🦚", "🏰", "🐧", "💎", "🪐",
  "🐠", "🦩", "🌵", "🍒", "🚂", "🎡", "🐿️", "🍕", "🛸", "🦔", "🌴", "🧁", "🐊", "🎺", "🪂", "🦕", "🍇", "⛵", "🦢", "🎯",
  "🐹", "🌷", "🥁", "🦈", "🍍", "🚁", "🦒", "🎭", "🐌", "🍪", "🦀", "🏀", "🪅", "🐓", "🧸", "🦭", "🌋", "🍋", "🎹", "🐉"];

// ---------- start ----------
// The learner's language is shown in its own font (named in the language pack).
function setFont() { document.documentElement.style.setProperty("--tr-font", L().font || "inherit"); }
setFont();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
me() ? home() : profiles();
