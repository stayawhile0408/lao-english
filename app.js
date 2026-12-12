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
let gen = 0;     // bumps on each new screen, so old timers do nothing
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
  p.words = p.words || {}; p.due = p.due || {}; p.best = p.best || {};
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
}
function later(fn, ms) { const g = gen; setTimeout(() => { if (g === gen) fn(); }, ms); }
$app.addEventListener("click", e => {
  const el = e.target.closest("[data-a]");
  if (!el || el.disabled) return;
  const f = H[el.dataset.a];
  if (f) f(el, e);
});

function toast(html, ms = 2200) {
  const d = document.createElement("div");
  d.className = "toast"; d.innerHTML = html;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), ms);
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
function phoneSay(text, slow, done) {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = COURSE.speech; if (voice) u.voice = voice;
  u.rate = slow ? 0.55 : 0.9; u.onend = done;
  speechSynthesis.speak(u);
}
function stopVoice() { sayGen++; player.pause(); if ("speechSynthesis" in window) speechSynthesis.cancel(); }
let actx;
function beep(good) {
  if (!S.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    (good ? [523, 659, 784] : [260, 196]).forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.09;
      o.type = good ? "sine" : "triangle"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.3);
    });
  } catch {}
}

// ---------- progress ----------
const GOAL = 20;                       // stars to earn each day
const GAP = [0, 1, 2, 4, 8, 16];       // days until a word comes back for review, by how well it is known (0 to 5)
const levelOf = p => 1 + Math.floor(p.stars / 30);
const stickerCount = p => Math.min(STICKERS.length, Math.floor(p.stars / 20));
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
  const lv = levelOf(p), st = stickerCount(p);
  const d = today(), y = today(new Date(Date.now() - 864e5));
  if (p.lastDay !== d) { p.streak = p.lastDay === y ? p.streak + 1 : 1; p.lastDay = d; }
  p.day = { d, n: starsToday(p) + n };
  p.stars += n; save();
  return { levelUp: levelOf(p) > lv, sticker: stickerCount(p) > st ? STICKERS[stickerCount(p) - 1] : null };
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
const STAR = emo("⭐"), LEFT = emo("⬅️"), RIGHT = emo("➡️");
const SPEAK = `<div class="speak"><button data-a="hear" aria-label="Listen">${emo("🔊")}</button><button data-a="slow" aria-label="Listen slowly">${emo("🐢")}</button></div>`;
const stars3 = n => `<span class="st3">${STAR.repeat(n)}<span class="off">${STAR.repeat(3 - n)}</span></span>`;
const starPill = () => `<span class="pill">${STAR} ${me().stars}</span>`;
const topBar = (mid, right = "") => `<div class="top"><button class="back" data-a="back" aria-label="Back">${LEFT}</button><div class="title">${mid}</div>${right}</div>`;
const bar = (i, n) => `<div class="progress"><i style="width:${100 * i / n}%"></i></div>`;
const glyph = w => `<span class="glyph">${w.letter.toUpperCase()}${w.letter}</span>`;

// ---------- screens: people ----------
function profiles() {
  const tiles = S.profiles.map(p => `
    <button class="tile" data-a="choose" data-id="${p.id}">
      <span class="x" data-a="del" data-id="${p.id}" aria-label="Remove">✕</span>
      <span class="big">${emo(p.avatar)}</span><b>${esc(p.name)}</b><span>${STAR} ${p.stars}</span>
    </button>`).join("");
  const langs = Object.keys(LANGS);
  view(`
    <div class="hero"><div class="mascot">${mascot()}</div><h1>Nong Chang English</h1>${tr(L().appName || "")}</div>
    ${bi("who", "prompt")}
    <div class="grid">${tiles}<button class="tile add" data-a="add"><span class="big">${emo("➕")}</span>${bi("add")}</button></div>
    ${langs.length > 1 ? `<h2>${bi("language")}</h2><div class="pick levels">${langs.map(k =>
      `<button class="${k === S.lang ? "sel" : ""}" data-a="lang" data-v="${k}"><span class="tr" lang="${k}">${esc(LANGS[k].name)}</span></button>`).join("")}</div>` : ""}
    <div class="row">
      <button class="wide blue" data-a="sound">${emo(S.sound ? "🔔" : "🔕")} ${bi("sound")}</button>
      <button class="wide blue" data-a="voice">${emo("🗣️")} ${bi(S.voice === "phone" ? "voicePhone" : "voiceApp")}</button>
    </div>
    <p class="about">Pictures: <a href="https://github.com/jdecked/twemoji" target="_blank" rel="noopener">Twemoji</a> (CC-BY 4.0) · <a href="check.html">Check the translations</a></p>`, {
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
      const p = { id: Date.now().toString(36), name, avatar, age, stars: 0, streak: 0, lastDay: "", words: {}, due: {}, best: {}, done: {} };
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
    ${stages}`, {
    back: profiles,
    go: () => lesson(nx),
    unit: el => unit(COURSE.units.find(u => u.id === el.dataset.id)),
    review,
    stickers,
  });
}

const GAMES = { learn: "📚", quiz: "❓", match: "🃏", spell: "🔤", build: "🧩", say: "🎤" };
function gamesFor(u) {
  if (u.kind === "letters") return ["learn", "quiz", "match"];
  if (u.kind === "sounds") return ["learn", "quiz", "say"];
  // Spell needs single words ("wake up" cannot be spelled with letter tiles); Build needs sentences of three words or more.
  const spellable = u.W.filter(w => /^[a-z]+$/i.test(w.en)).length >= 3, buildable = u.P.filter(canBuild).length >= 3;
  return ["learn", "quiz", ...(u.W.length ? ["match"] : []), ...(spellable ? ["spell"] : []), ...(buildable ? ["build"] : []), "say"];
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
    <p class="prompt">${n < STICKERS.length ? `${STAR} ${20 * (n + 1) - p.stars} ${RIGHT} ${emo("🎁")}` : emo("🏆")}</p>`, { back: home });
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
// One question about one item. pass 1 = recognize it, pass 2 = produce it, pass 0 = a mix (for quizzes and review).
function stepFor(w, pass) {
  const kid = me().age === "kid";
  if (!pass) pass = oneOf([1, 2]);
  if (w.kind === "letter") return { type: pass === 1 ? "letter" : "first", w };
  if (w.twin) return { type: "pair", w };
  if (w.kind === "phrase") return { type: pass === 2 && canBuild(w) ? "build" : kid ? "listen" : oneOf(["listen", "meaning"]), w };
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
    <div class="word small">${pic(w.pic)} <u>${esc(w.en[0])}</u>${esc(w.en.slice(1))}</div>
    ${tr(T(w))}${SPEAK}` };
  return { say: w.en, items: [w], html: `
    <div class="pic">${pic(w.pic)}</div>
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
// A stack of flash cards. data-pos says where each card sits: 0 = on top, 1 and 2 = peeking out behind, 3 = hidden.
// Next sends the top card behind the stack; Back brings the last one forward again.
function deck(o) {
  const n = o.cards.length;
  let i = 0;
  view(`
    ${topBar(bar(1, n), starPill())}
    <div class="deck">${o.cards.map((c, k) => `<div class="card fc" data-k="${k}">${c.html}</div>`).join("")}</div>
    <div class="row">
      <button class="wide blue" data-a="prev">${LEFT}</button>
      <button class="wide" data-a="next"></button>
    </div>`, {
    back: o.back,
    hear: el => say(el.dataset.v || o.cards[i].say), slow: () => say(o.cards[i].say, true),
    prev: () => { if (i) { i--; place(); animate(i, "from-back"); } },
    next: () => {
      const p = me();
      for (const w of o.cards[i].items) if (!(w.key in p.words)) p.words[w.key] = 0;
      save();
      if (i === n - 1) return o.done();
      animate(i, "to-back"); i++; place();
    },
  });
  const cards = [...$app.querySelectorAll(".fc")];
  function animate(k, cls) {
    const el = cards[k];
    el.classList.remove("to-back", "from-back");
    void el.offsetWidth; // restart the animation if it was already running
    el.classList.add(cls);
    el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
  }
  function place() {
    cards.forEach((el, k) => { el.dataset.pos = k < i ? 3 : Math.min(k - i, 3); });
    $app.querySelector(".top .title").innerHTML = bar(i + 1, n);
    $app.querySelector("[data-a=prev]").disabled = !i;
    $app.querySelector("[data-a=next]").innerHTML = i < n - 1 ? RIGHT : bi("done");
    say(o.cards[i].say);
  }
  place();
}

// A conversation: the lines appear one at a time, like a chat. Tap a line to hear it again.
function playTalk(l, o) {
  const lines = l.items;
  let shown = 0;
  const draw = () => {
    view(`
      ${topBar(bi("listenTalk"), starPill())}
      <div class="chat">${lines.slice(0, shown + 1).map((ln, k) => `
        <button class="bubble ${ln.who === "B" ? "me" : ""}" data-a="line" data-k="${k}">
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
function optionsFor(w, n = 3) {
  const fits = x => x !== w && x.en !== w.en && x.pic !== w.pic && (T(x) !== T(w) || !T(w));
  let pool = (w.kind === "phrase" ? w.unit.P : w.unit.W).filter(fits);
  if (pool.length < n) pool = itemsFor(me()).filter(x => x.kind === w.kind && fits(x));
  // No two answers may look the same: not the same English, and not the same translation.
  const seen = new Set(), out = [];
  for (const x of shuffle(pool)) if (!seen.has(x.en) && !seen.has(T(x) || x.en) && out.length < n) { seen.add(x.en); seen.add(T(x) || x.en); out.push(x); }
  return shuffle([w, ...out]);
}
// A question with buttons to choose from. q = { prompt, opts: [{ html, ok }], say, auto, w, one }
function choice(c, q, done) {
  let answered = false;
  view(`
    ${c.head}
    <div class="prompt">${q.prompt}</div>
    <div class="choices ${q.one ? "one" : ""}">${q.opts.map((o, k) => `<button class="choice" data-a="ans" data-k="${k}">${o.html}</button>`).join("")}</div>`, {
    back: c.back,
    hear: () => say(q.auto || q.say), slow: () => say(q.auto || q.say, true),
    ans: el => {
      if (answered) return; answered = true;
      const ok = !!q.opts[+el.dataset.k].ok;
      if (q.w) mark(q.w, ok);
      beep(ok); say(q.say);
      if (!ok) el.classList.add("bad");
      $app.querySelectorAll(".choice")[q.opts.findIndex(x => x.ok)].classList.add("good");
      later(() => done(ok), (ok ? 900 : 1800) + 45 * q.say.length);
    },
  });
  if (q.auto) say(q.auto);
}
const cardBox = inner => `<div class="card">${inner}</div>`;
const ASK = {
  // hear it, pick the picture (for a phrase: pick the meaning)
  listen(st, c, done) {
    const w = st.w, ph = w.kind === "phrase";
    choice(c, { w, say: w.en, auto: w.en, one: ph, prompt: bi("listenPick") + SPEAK,
      opts: optionsFor(w).map(o => ({ ok: o === w, html: ph ? tr(T(o)) : `<span class="big">${pic(o.pic)}</span>${tr(T(o))}` })) }, done);
  },
  // see the picture and the meaning, pick the English
  read(st, c, done) {
    const w = st.w;
    choice(c, { w, say: w.en, prompt: cardBox(`<div class="pic">${pic(w.pic)}</div>${tr(T(w))}`) + bi("whichEn"),
      opts: optionsFor(w).map(o => ({ ok: o === w, html: `<b>${esc(o.en)}</b>` })) }, done);
  },
  // see and hear the English, pick the meaning
  meaning(st, c, done) {
    const w = st.w, ph = w.kind === "phrase";
    choice(c, { w, say: w.en, auto: w.en, one: ph, prompt: cardBox(`<div class="word ${ph ? "sentence" : ""}">${esc(w.en)}</div>${SPEAK}`) + bi("whichLo"),
      opts: optionsFor(w).map(o => ({ ok: o === w, html: tr(T(o)) })) }, done);
  },
  // hear a letter's name, pick the letter
  letter(st, c, done) {
    const w = st.w, name = w.letter.toUpperCase();
    choice(c, { w, say: name, auto: name, prompt: bi("listenPick") + SPEAK,
      opts: optionsFor(w).map(o => ({ ok: o === w, html: glyph(o) })) }, done);
  },
  // see a picture and hear its word, pick the letter it starts with
  first(st, c, done) {
    const w = st.w;
    choice(c, { w, say: w.en, auto: w.en, prompt: cardBox(`<div class="pic">${pic(w.pic)}</div>${tr(T(w))}${SPEAK}`) + bi("firstLetter"),
      opts: optionsFor(w).map(o => ({ ok: o === w, html: glyph(o) })) }, done);
  },
  // hear one of two words that sound alike, pick which
  pair(st, c, done) {
    const w = st.w;
    choice(c, { w, say: w.en, auto: w.en, prompt: bi("listenPick") + SPEAK,
      opts: shuffle([w, w.twin]).map(o => ({ ok: o === w, html: `<span class="big">${pic(o.pic)}</span><b>${esc(o.en)}</b>${tr(T(o))}` })) }, done);
  },
  // in a conversation: hear what the other person says, pick the answer
  reply(st, c, done) {
    const wrong = pick(st.lines.filter(x => x !== st.w && x !== st.prev && x.en !== st.w.en), 2);
    choice(c, { say: st.w.en, auto: st.prev.en, one: true,
      prompt: `<div class="chat"><div class="bubble"><span class="who">${emo("🧑")}</span><span class="said"><b>${esc(st.prev.en)}</b>${tr(T(st.prev))}</span></div></div>${SPEAK}${bi("whatSay")}`,
      opts: shuffle([st.w, ...wrong]).map(o => ({ ok: o === st.w, html: `<b>${esc(o.en)}</b>` })) }, done);
  },
  // tap the letters to spell the word
  spell(st, c, done) {
    const w = st.w, age = me().age, target = w.en.toLowerCase();
    const extra = { kid: 0, teen: 1, adult: 2 }[age];
    const tiles = shuffle([...target, ...Array.from({ length: extra }, () => oneOf("abcdefghijklmnopqrstuvwxyz"))]);
    let typed = [], misses = 0, over = false;
    const paint = () => {
      $app.querySelector(".slots").innerHTML = [...target].map((_, k) => `<span class="slot">${typed[k] != null ? tiles[typed[k]] : ""}</span>`).join("");
      $app.querySelectorAll(".letter").forEach((b, k) => b.classList.toggle("used", typed.includes(k)));
    };
    view(`
      ${c.head}
      <div class="card"><div class="pic">${pic(w.pic)}</div>${tr(T(w))}${SPEAK}</div>
      ${bi("tapLetters", "prompt")}
      <div class="slots" data-a="undo"></div>
      <div class="tiles">${tiles.map((l, k) => `<button class="letter" data-a="tap" data-k="${k}">${l}</button>`).join("")}</div>
      <button class="wide blue" data-a="undo">⌫</button>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      undo: () => { if (!over) { typed.pop(); paint(); } },
      tap: el => {
        const k = +el.dataset.k;
        if (over || typed.includes(k) || typed.length >= target.length) return;
        typed.push(k); paint();
        if (typed.length < target.length) return;
        const slots = $app.querySelector(".slots");
        if (typed.map(x => tiles[x]).join("") === target) {
          over = true; mark(w, !misses); beep(true); say(w.en);
          slots.classList.add("good"); later(() => done(!misses), 1200);
        } else {
          beep(false); misses++; slots.classList.add("bad");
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
      ${bi("tapWords", "prompt")}
      <div class="slots"></div>
      <div class="tiles">${tiles.map((x, k) => `<button class="letter" data-a="tap" data-k="${k}">${esc(x.t)}</button>`).join("")}</div>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      remove: el => { if (!over) { typed.splice(+el.dataset.n, 1); paint(); } },
      tap: el => {
        const k = +el.dataset.k;
        if (over || typed.includes(k)) return;
        typed.push(k); paint();
        if (typed.length < target.length) return;
        const slots = $app.querySelector(".slots");
        if (typed.map(x => tiles[x].t).join(" ") === target.join(" ")) {
          over = true; mark(w, !misses); beep(true); say(w.en);
          slots.classList.add("good"); later(() => done(!misses), 1000 + 60 * w.en.length);
        } else {
          beep(false); misses++; slots.classList.add("bad");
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
    ${topBar(bi("findPairs"), starPill())}
    <div class="memory">${cards.map((cd, i) => `<button class="mcard" data-a="flip" data-i="${i}" aria-label="Card ${i + 1}">
      <span class="mc-in"><span class="mc-face mc-back">${mascot()}</span><span class="mc-face mc-front">${face(cd)}</span></span>
    </button>`).join("")}</div>`, {
    back: c.back,
    flip: el => {
      const cd = cards[+el.dataset.i];
      if (busy || cd.done || open.includes(el)) return;
      el.classList.add("open");
      if (cd.side === "a") say(sound(cd.w));
      open.push(el);
      if (open.length < 2) return;
      tries++;
      const [a, b] = open.map(x => cards[+x.dataset.i]);
      if (a.k === b.k) {
        a.done = b.done = true; found++;
        open.forEach(x => x.classList.add("found"));
        open = []; mark(a.w, true); beep(true); say(sound(a.w));
        if (found === pairs.length) later(() => finish({ back: c.back, again: c.again, right: pairs.length, total: tries, best: c.u.id + ":match", cut: [.75, .5] }), 900);
      } else {
        busy = true;
        later(() => { open.forEach(x => x.classList.remove("open")); open = []; busy = false; }, 1100);
      }
    },
  });
}

function sayIt(c) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast(bi("noMic"), 3500);
  const rounds = pick([...c.u.W, ...c.u.P], 5);
  const NUM = { 0: "zero", 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten" };
  const norm = s => s.toLowerCase().replace(/\d+/g, d => NUM[d] || d).replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
  let i = 0, right = 0;
  const round = () => {
    if (i >= rounds.length) return c.end(right, rounds.length);
    const w = rounds[i];
    let tries = 0;
    view(`
      ${topBar(bar(i, rounds.length), starPill())}
      ${bi("pressMic", "prompt")}
      <div class="card"><div class="pic">${pic(w.pic)}</div>
        <div class="word ${w.kind === "phrase" ? "sentence" : ""}">${esc(w.en)}</div>${tr(T(w))}${SPEAK}</div>
      <button class="mic" data-a="mic" aria-label="Microphone">${emo("🎤")}</button>
      <div class="feedback"></div>
      <button class="wide blue" data-a="skip">${bi("skip")}</button>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      skip: () => { i++; round(); },
      mic: btn => {
        // Tapping again while listening stops it, so the button can never get stuck.
        if (rec) return rec.quit("");
        stopVoice();
        const fb = $app.querySelector(".feedback"), g = gen, r = new SR();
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
          if (g !== gen) return;
          const alts = [...e.results[0]].map(a => a.transcript);
          const ok = alts.some(a => norm(a).includes(norm(w.en)));
          tries++;
          if (ok) {
            if (tries === 1) right++;
            mark(w, true); beep(true);
            fb.innerHTML = `${bi("correct")}`; i++; later(round, 1400);
          } else {
            beep(false);
            fb.innerHTML = bi2(`${COURSE.ui.heard}: "${esc(alts[0])}"`, L().ui.tryAgain || "");
          }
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
      },
    });
    say(w.en);
  };
  round();
}

// ---------- results ----------
// o = { back, again, right, total, lesson, best, cut, plain }
//   lesson: the lesson that was just finished.  best: where to remember a game's best score.
//   plain:  just looking through the cards. That earns one star and no score.
function finish(o) {
  const p = me();
  const ratio = o.total ? o.right / o.total : 1, [hi, mid] = o.cut || [.9, .6];
  const stars = o.plain ? 0 : ratio >= hi ? 3 : ratio >= mid ? 2 : 1;
  const gain = o.plain ? 1 : o.right + 2;
  const r = addStars(gain);
  if (o.lesson) { p.done[o.lesson.id] = Math.max(p.done[o.lesson.id] || 0, stars); p.last = o.lesson.id; }
  if (o.best) p.best[o.best] = Math.max(p.best[o.best] || 0, stars);
  save();
  const path = o.lesson ? pathOf(p) : [], nx = o.lesson && path[path.indexOf(o.lesson) + 1];
  view(`
    <div class="result card">
      <div class="hero"><div class="mascot">${mascot()}</div></div>
      ${o.plain ? "" : `<div class="starsBig">${stars3(stars)}</div>`}
      <h1>${bi("great")}</h1>
      <div class="gain">+${gain} ${STAR} ${line("stars")}</div>
      ${r.sticker ? `<p class="won">${emo(r.sticker)}</p>${bi("newSticker")}` : ""}
      ${r.levelUp ? `<p>${emo("🏅")} ${bi("levelUp")} ${COURSE.ui.level} ${levelOf(p)}</p>` : ""}
    </div>
    ${nx ? `<button class="wide green" data-a="nx">${bi("nextLesson")}</button>` : ""}
    <div class="row">
      <button class="wide blue" data-a="back">${LEFT}</button>
      <button class="wide" data-a="again">${emo("🔁")}</button>
    </div>`, { back: o.back, again: o.again, nx: () => lesson(nx) });
  beep(true); confetti(stars * 40 + 20 + (r.sticker ? 60 : 0));
}

function confetti(n) {
  const cv = document.getElementById("confetti"), x = cv.getContext("2d");
  cv.width = innerWidth; cv.height = innerHeight;
  const cols = ["#ffb703", "#fb8500", "#219ebc", "#52b788", "#ef476f", "#8ecae6"];
  const ps = Array.from({ length: n }, () => ({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * .5, vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 3, r: 4 + Math.random() * 5, c: oneOf(cols), a: Math.random() * 6 }));
  const t0 = performance.now();
  const step = t => {
    x.clearRect(0, 0, cv.width, cv.height);
    ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.a += .1; x.fillStyle = p.c; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); x.restore(); });
    if (t - t0 < 2500) requestAnimationFrame(step); else x.clearRect(0, 0, cv.width, cv.height);
  };
  requestAnimationFrame(step);
}

// Stickers earned as you collect stars (one every 20 stars)
const STICKERS = ["🐘", "🦋", "🌈", "🦄", "🐼", "🌺", "🚀", "🐬", "🍦", "🦁", "🎈", "🐢", "🌟", "🐙", "🍓", "🦜", "🏆", "🐨", "🎨", "👑",
  "🦊", "🌻", "🎸", "🐳", "🍉", "🦖", "🎠", "🐝", "🌙", "🍭", "🦉", "⚽", "🐞", "🎪", "🍩", "🦚", "🏰", "🐧", "💎", "🪐"];

// ---------- start ----------
// The learner's language is shown in its own font (named in the language pack).
function setFont() { document.documentElement.style.setProperty("--tr-font", L().font || "inherit"); }
setFont();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
me() ? home() : profiles();
