// Nong Chang English: Lao speakers learning English
const $app = document.getElementById("app");
const KEY = "nongchang-v1";
let S = load();
let H = {};      // click handlers for the current screen
let gen = 0;     // bumps on each new screen, so old timers do nothing
let rec = null;  // speech recognizer, if listening

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { return fresh(); }
}
function fresh() { return { profiles: [], current: null, sound: true }; }
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
const me = () => S.profiles.find(p => p.id === S.current);

// ---------- helpers ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const bi = (k, cls = "") => `<div class="bi ${cls}"><span class="en">${UI[k][0]}</span><span class="lo">${UI[k][1]}</span></div>`;
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, n) => shuffle(a).slice(0, n);
const oneOf = a => a[Math.random() * a.length | 0];
const today = (d = new Date()) => d.toLocaleDateString("en-CA");

const words = t => t.items.map(([pic, en, lo]) => ({ pic, en, lo, key: t.id + ":" + en, topic: t, sentence: !!t.sentences }));
const ALL = TOPICS.flatMap(words);
const ALL_WORDS = ALL.filter(w => !w.sentence);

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
let voice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
  voice = vs.find(v => /en[-_]US/i.test(v.lang) && /Samantha|Google|Natural|Aria|Jenny/i.test(v.name))
       || vs.find(v => /en[-_]US/i.test(v.lang)) || vs[0] || null;
}
if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function say(text, slow) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US"; if (voice) u.voice = voice;
  u.rate = slow ? 0.55 : 0.9;
  speechSynthesis.speak(u);
}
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
const levelOf = p => 1 + Math.floor(p.stars / 30);
const stickerCount = p => Math.min(STICKERS.length, Math.floor(p.stars / 20));
function mark(w, ok) {
  const p = me(); const s = p.words[w.key] || 0;
  p.words[w.key] = Math.max(0, Math.min(5, s + (ok ? 1 : -1)));
  save();
}
function addStars(n) {
  const p = me();
  const lv = levelOf(p), st = stickerCount(p);
  const d = today(), y = today(new Date(Date.now() - 864e5));
  if (p.lastDay !== d) { p.streak = p.lastDay === y ? p.streak + 1 : 1; p.lastDay = d; }
  p.stars += n; save();
  return { levelUp: levelOf(p) > lv, sticker: stickerCount(p) > st ? STICKERS[stickerCount(p) - 1] : null };
}
const topicPct = t => { const p = me(); const ws = words(t); return Math.round(100 * ws.filter(w => (p.words[w.key] || 0) >= 3).length / ws.length); };
const starPill = () => `<span class="pill">⭐ ${me().stars}</span>`;
const topBar = (mid, right = "") => `<div class="top"><button class="back" data-a="back" aria-label="Back">⬅</button><div class="title">${mid}</div>${right}</div>`;
const bar = (i, n) => `<div class="progress"><i style="width:${100 * i / n}%"></i></div>`;

// ---------- screens: people ----------
function profiles() {
  const tiles = S.profiles.map(p => `
    <button class="tile" data-a="choose" data-id="${p.id}">
      <span class="x" data-a="del" data-id="${p.id}" aria-label="Remove">✕</span>
      <span class="big">${p.avatar}</span><b>${esc(p.name)}</b><span>⭐ ${p.stars}</span>
    </button>`).join("");
  view(`
    <div class="hero"><div class="mascot">🐘</div><h1>Nong Chang English</h1><div class="lo">ນ້ອງຊ້າງ ຮຽນພາສາອັງກິດ</div></div>
    ${bi("who", "prompt")}
    <div class="grid">${tiles}<button class="tile add" data-a="add"><span class="big">➕</span>${bi("add")}</button></div>
    <button class="wide blue" data-a="sound">${S.sound ? "🔔" : "🔕"} ${UI.sound[0]} · <span class="lo">${UI.sound[1]}</span></button>`, {
    choose: el => { S.current = el.dataset.id; save(); home(); },
    del: (el, e) => {
      e.stopPropagation();
      const p = S.profiles.find(x => x.id === el.dataset.id);
      if (confirm(`${UI.remove[0]} ${p.name}? (${UI.remove[1]})`)) { S.profiles = S.profiles.filter(x => x !== p); save(); profiles(); }
    },
    add: addProfile,
    sound: () => { S.sound = !S.sound; save(); profiles(); },
  });
}

function addProfile() {
  const animals = ["🐘", "🐯", "🐼", "🐰", "🦊", "🐱", "🐶", "🦋", "🦄", "🐸", "🐵", "🐧"];
  let avatar = animals[0], age = "kid";
  const draw = () => view(`
    ${topBar(bi("add"))}
    <div class="form">
      <label>${UI.name[0]} · <span class="lo">${UI.name[1]}</span></label>
      <input id="nm" maxlength="20" autocomplete="off" value="${esc(document.getElementById("nm")?.value || "")}">
      <label>${UI.pickAnimal[0]} · <span class="lo">${UI.pickAnimal[1]}</span></label>
      <div class="pick">${animals.map(a => `<button class="${a === avatar ? "sel" : ""}" data-a="av" data-v="${a}">${a}</button>`).join("")}</div>
      <label>${UI.level[0]} · <span class="lo">${UI.level[1]}</span></label>
      <div class="pick levels">${["kid", "teen", "adult"].map(l => `<button class="${l === age ? "sel" : ""}" data-a="lv" data-v="${l}">${bi(l)}</button>`).join("")}</div>
      <button class="wide green" data-a="go">${bi("start")}</button>
    </div>`, {
    back: profiles,
    av: el => { avatar = el.dataset.v; draw(); },
    lv: el => { age = el.dataset.v; draw(); },
    go: () => {
      const name = document.getElementById("nm").value.trim();
      if (!name) return document.getElementById("nm").focus();
      const p = { id: Date.now().toString(36), name, avatar, age, stars: 0, streak: 0, lastDay: "", words: {}, best: {} };
      S.profiles.push(p); S.current = p.id; save(); home();
    },
  });
  draw();
}

// ---------- screens: home & lessons ----------
function home() {
  const p = me(); if (!p) return profiles();
  view(`
    <div class="top"><button class="back" data-a="back" aria-label="Change person">${p.avatar}</button>
      <div class="title"><b>${esc(p.name)}</b></div></div>
    <div class="stats">
      <span class="pill">⭐ ${p.stars} ${UI.stars[0]}</span>
      <span class="pill">🔥 ${p.streak} ${UI.streak[0]}</span>
      <span class="pill">🏅 ${UI.level[0]} ${levelOf(p)}</span>
    </div>
    <div class="row">
      <button class="wide" data-a="review">🎯 ${bi("review")}</button>
      <button class="wide blue" data-a="stickers">🌟 ${bi("stickers")}</button>
    </div>
    <h2>${bi("topics")}</h2>
    <div class="grid">${TOPICS.map((t, i) => `
      <button class="tile" data-a="topic" data-i="${i}">
        <span class="big">${t.icon}</span><div class="bi"><span class="en">${t.en}</span><span class="lo">${t.lo}</span></div>
        <span class="meter"><i style="width:${topicPct(t)}%"></i></span>
      </button>`).join("")}</div>`, {
    back: profiles,
    topic: el => topic(TOPICS[+el.dataset.i]),
    review,
    stickers,
  });
}

const ACTS = [
  ["learn", "📚"], ["quiz", "❓"], ["match", "🃏"], ["spell", "🔤"], ["build", "🧩"], ["say", "🎤"],
];
function topic(t) {
  const acts = ACTS.filter(([a]) => t.sentences ? a !== "spell" && a !== "match" : a !== "build");
  const best = me().best || {};
  view(`
    ${topBar(`<div class="bi"><span class="en">${t.icon} ${t.en}</span><span class="lo">${t.lo}</span></div>`, starPill())}
    <div class="grid">${acts.map(([a, ic]) => `
      <button class="tile" data-a="act" data-v="${a}">
        <span class="big">${ic}</span>${bi(a)}
        <span>${"⭐".repeat(best[t.id + ":" + a] || 0)}${"☆".repeat(3 - (best[t.id + ":" + a] || 0))}</span>
      </button>`).join("")}</div>`, {
    back: home,
    act: el => start(el.dataset.v, t),
  });
}

function start(act, t, list = words(t)) {
  const back = t ? () => topic(t) : home;
  const again = () => start(act, t, list);
  const pool = t && t.items.length >= 6 ? words(t) : (t && t.sentences ? list : ALL_WORDS);
  ({ learn, quiz, match, spell, say: sayIt, build })[act]({ t, act, list, pool, back, again });
}

function review() {
  const p = me();
  const seen = ALL_WORDS.filter(w => w.key in p.words);
  if (seen.length < 4) return toast(bi("needMore"));
  const weak = shuffle(seen).sort((a, b) => (p.words[a.key] || 0) - (p.words[b.key] || 0)).slice(0, 8);
  quiz({ t: null, act: "quiz", list: weak, pool: ALL_WORDS, back: home, again: review });
}

function stickers() {
  const p = me(), n = stickerCount(p);
  const next = n < STICKERS.length ? `⭐ ${20 * (n + 1) - p.stars} → ${STICKERS[n].replace(/./u, "❔")}` : "🏆";
  view(`
    ${topBar(bi("stickers"), starPill())}
    <div class="stickers">${STICKERS.map((s, i) => `<div class="${i < n ? "" : "locked"}">${s}</div>`).join("")}</div>
    <p class="prompt">${next}</p>`, { back: home });
}

// ---------- activities ----------
function learn(c) {
  // A deck of flash cards. data-pos says where each card sits: 0 = on top, 1 and 2 = peeking out behind, 3 = hidden.
  // Next sends the top card behind the deck; Back brings the last one forward again.
  const n = c.list.length;
  let i = 0;
  view(`
    ${topBar(bar(1, n), starPill())}
    <div class="deck">${c.list.map((w, k) => `
      <div class="card fc" data-k="${k}">
        <div class="pic">${w.pic}</div>
        <div class="word ${w.sentence ? "sentence" : ""}">${esc(w.en)}</div>
        <div class="lo">${esc(w.lo)}</div>
        <div class="speak"><button data-a="hear">🔊</button><button data-a="slow">🐢</button></div>
      </div>`).join("")}
    </div>
    <div class="row">
      <button class="wide blue" data-a="prev">⬅</button>
      <button class="wide" data-a="next"></button>
    </div>`, {
    back: c.back,
    hear: () => say(c.list[i].en), slow: () => say(c.list[i].en, true),
    prev: () => { if (i) { i--; place(); animate(i, "from-back"); } },
    next: () => {
      const w = c.list[i], p = me();
      if (!(w.key in p.words)) { p.words[w.key] = 0; save(); }
      if (i === n - 1) return finish(c, n, n);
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
    $app.querySelector("[data-a=next]").innerHTML = i < n - 1 ? "➡" : bi("done");
    say(c.list[i].en);
  }
  place();
}

function quiz(c) {
  const n = Math.min(8, Math.max(4, c.list.length));
  let qs = []; while (qs.length < n) qs = qs.concat(shuffle(c.list));
  qs = qs.slice(0, n);
  const types = me().age === "kid" ? ["listen", "listen", "read"] : ["listen", "read", "meaning"];
  let i = 0, right = 0;
  const ask = () => {
    if (i >= n) return finish(c, right, n);
    const w = qs[i], type = oneOf(types);
    const others = c.pool.filter(x => x.en !== w.en && x.pic !== w.pic && x.lo !== w.lo);
    const opts = shuffle([w, ...pick(others, 3)]);
    let answered = false;
    const speakBtns = `<div class="speak"><button data-a="hear">🔊</button><button data-a="slow">🐢</button></div>`;
    const prompt = type === "listen" ? `${bi("listenPick")}${speakBtns}`
      : type === "read" ? `<div class="card"><div class="pic">${w.pic}</div><div class="lo">${esc(w.lo)}</div></div>${bi("whichEn")}`
      : `<div class="card"><div class="word ${w.sentence ? "sentence" : ""}">${esc(w.en)}</div>${speakBtns}</div>${bi("whichLo")}`;
    const label = o => type === "listen" ? `<span class="big">${o.pic}</span><span class="lo">${esc(o.lo)}</span>`
      : type === "read" ? `<b>${esc(o.en)}</b>` : `<span class="lo">${esc(o.lo)}</span>`;
    view(`
      ${topBar(bar(i, n), starPill())}
      <div class="prompt">${prompt}</div>
      <div class="choices">${opts.map((o, k) => `<button class="choice" data-a="ans" data-k="${k}">${label(o)}</button>`).join("")}</div>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      ans: el => {
        if (answered) return; answered = true;
        const ok = opts[+el.dataset.k] === w;
        mark(w, ok); beep(ok); say(w.en);
        if (ok) right++; else el.classList.add("bad");
        $app.querySelectorAll(".choice")[opts.indexOf(w)].classList.add("good");
        i++; later(ask, ok ? 1100 : 2000);
      },
    });
    if (type !== "read") say(w.en);
  };
  ask();
}

function match(c) {
  const pairs = pick(c.list, me().age === "kid" ? 4 : 6);
  const cards = shuffle(pairs.flatMap((w, k) => [{ k, side: "en", w }, { k, side: "lo", w }]));
  let open = [], found = 0, tries = 0, busy = false;
  view(`
    ${topBar(bi("findPairs"), starPill())}
    <div class="memory">${cards.map((cd, i) => `<button class="mcard" data-a="flip" data-i="${i}" aria-label="Card ${i + 1}">
      <span class="mc-in"><span class="mc-face mc-back"></span><span class="mc-face mc-front">${cd.side === "en"
        ? `<span class="big">${cd.w.pic}</span><b>${esc(cd.w.en)}</b>` : `<span class="lo">${esc(cd.w.lo)}</span>`}</span></span>
    </button>`).join("")}</div>`, {
    back: c.back,
    flip: el => {
      const cd = cards[+el.dataset.i];
      if (busy || cd.done || open.includes(el)) return;
      el.classList.add("open");
      if (cd.side === "en") say(cd.w.en);
      open.push(el);
      if (open.length < 2) return;
      tries++;
      const [a, b] = open.map(x => cards[+x.dataset.i]);
      if (a.k === b.k) {
        a.done = b.done = true; found++;
        open.forEach(x => x.classList.add("found"));
        open = []; mark(a.w, true); beep(true); say(a.w.en);
        if (found === pairs.length) later(() => finish(c, pairs.length, tries), 900);
      } else {
        busy = true;
        later(() => { open.forEach(x => x.classList.remove("open")); open = []; busy = false; }, 1100);
      }
    },
  });
}

function spell(c) {
  const age = me().age, maxLen = { kid: 6, teen: 9, adult: 12 }[age];
  let list = c.list.filter(w => /^[a-z]+$/i.test(w.en) && w.en.length <= maxLen);
  if (list.length < 3) list = c.list.filter(w => /^[a-z]+$/i.test(w.en));
  const rounds = pick(list, 6);
  let i = 0, right = 0;
  const round = () => {
    if (i >= rounds.length) return finish(c, right, rounds.length);
    const w = rounds[i], target = w.en.toLowerCase();
    const extra = { kid: 0, teen: 1, adult: 2 }[age];
    const tiles = shuffle([...target, ...Array.from({ length: extra }, () => oneOf("abcdefghijklmnopqrstuvwxyz"))]);
    let typed = [], misses = 0;
    const paint = () => {
      $app.querySelector(".slots").innerHTML = [...target].map((_, k) => `<span class="slot">${typed[k] != null ? tiles[typed[k]] : ""}</span>`).join("");
      $app.querySelectorAll(".letter").forEach((b, k) => b.classList.toggle("used", typed.includes(k)));
    };
    view(`
      ${topBar(bar(i, rounds.length), starPill())}
      <div class="card"><div class="pic">${w.pic}</div><div class="lo">${esc(w.lo)}</div>
        <div class="speak"><button data-a="hear">🔊</button><button data-a="slow">🐢</button></div></div>
      ${bi("tapLetters", "prompt")}
      <div class="slots" data-a="undo"></div>
      <div class="tiles">${tiles.map((l, k) => `<button class="letter" data-a="tap" data-k="${k}">${l}</button>`).join("")}</div>
      <button class="wide blue" data-a="undo">⌫</button>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      undo: () => { typed.pop(); paint(); },
      tap: el => {
        const k = +el.dataset.k;
        if (typed.includes(k) || typed.length >= target.length) return;
        typed.push(k); paint();
        if (typed.length < target.length) return;
        const slots = $app.querySelector(".slots");
        if (typed.map(x => tiles[x]).join("") === target) {
          if (!misses) right++;
          mark(w, !misses); beep(true); say(w.en);
          slots.classList.add("good"); i++; later(round, 1200);
        } else {
          beep(false); misses++; slots.classList.add("bad");
          if (misses >= 2) {
            mark(w, false);
            later(() => { typed = []; [...target].forEach(ch => typed.push(tiles.findIndex((t, k) => t === ch && !typed.includes(k)))); paint(); slots.classList.remove("bad"); say(w.en); i++; later(round, 2200); }, 500);
          } else later(() => { typed = []; slots.classList.remove("bad"); paint(); }, 600);
        }
      },
    });
    paint(); say(w.en);
  };
  round();
}

function build(c) {
  const rounds = pick(c.list, 6);
  let i = 0, right = 0;
  const round = () => {
    if (i >= rounds.length) return finish(c, right, rounds.length);
    const w = rounds[i];
    const end = (w.en.match(/[.?!]$/) || [""])[0];
    const target = w.en.replace(/[.?!]$/, "").split(" ");
    const tiles = shuffle(target.map((t, k) => ({ t, k })));
    let typed = [], misses = 0;
    const paint = () => {
      $app.querySelector(".slots").innerHTML = typed.map((x, n) => `<button class="letter" data-a="remove" data-n="${n}">${esc(tiles[x].t)}</button>`).join(" ") + (typed.length === target.length ? `<span class="slot">${end}</span>` : "");
      $app.querySelectorAll(".tiles .letter").forEach((b, k) => b.classList.toggle("used", typed.includes(k)));
    };
    view(`
      ${topBar(bar(i, rounds.length), starPill())}
      <div class="card"><div class="pic">${w.pic}</div><div class="lo">${esc(w.lo)}</div>
        <div class="speak"><button data-a="hear">🔊</button><button data-a="slow">🐢</button></div></div>
      ${bi("tapWords", "prompt")}
      <div class="slots"></div>
      <div class="tiles">${tiles.map((x, k) => `<button class="letter" data-a="tap" data-k="${k}">${esc(x.t)}</button>`).join("")}</div>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      remove: el => { typed.splice(+el.dataset.n, 1); paint(); },
      tap: el => {
        const k = +el.dataset.k;
        if (typed.includes(k)) return;
        typed.push(k); paint();
        if (typed.length < target.length) return;
        const slots = $app.querySelector(".slots");
        if (typed.map(x => tiles[x].t).join(" ") === target.join(" ")) {
          if (!misses) right++;
          mark(w, !misses); beep(true); say(w.en);
          slots.classList.add("good"); i++; later(round, 1800);
        } else {
          beep(false); misses++; slots.classList.add("bad");
          if (misses >= 2) {
            mark(w, false);
            later(() => { typed = target.map((_, n) => tiles.findIndex(x => x.k === n)); paint(); slots.classList.remove("bad"); say(w.en); i++; later(round, 2600); }, 500);
          } else later(() => { typed = []; slots.classList.remove("bad"); paint(); }, 600);
        }
      },
    });
    paint();
  };
  round();
}

function sayIt(c) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast(bi("noMic"), 3500);
  const rounds = pick(c.list, 5);
  const NUM = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten" };
  const norm = s => s.toLowerCase().replace(/\d+/g, d => NUM[d] || d).replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
  let i = 0, right = 0;
  const round = () => {
    if (i >= rounds.length) return finish(c, right, rounds.length);
    const w = rounds[i];
    let tries = 0;
    view(`
      ${topBar(bar(i, rounds.length), starPill())}
      ${bi("pressMic", "prompt")}
      <div class="card"><div class="pic">${w.pic}</div>
        <div class="word ${w.sentence ? "sentence" : ""}">${esc(w.en)}</div><div class="lo">${esc(w.lo)}</div>
        <div class="speak"><button data-a="hear">🔊</button><button data-a="slow">🐢</button></div></div>
      <button class="mic" data-a="mic" aria-label="Microphone">🎤</button>
      <div class="feedback"></div>
      <button class="wide blue" data-a="skip">${bi("skip")}</button>`, {
      back: c.back,
      hear: () => say(w.en), slow: () => say(w.en, true),
      skip: () => { i++; round(); },
      mic: btn => {
        // Tapping again while listening stops it, so the button can never get stuck.
        if (rec) return rec.quit("");
        if ("speechSynthesis" in window) speechSynthesis.cancel();
        const fb = $app.querySelector(".feedback"), g = gen, r = new SR();
        let heard = false, began = false, msg = "";
        rec = r; r.lang = "en-US"; r.maxAlternatives = 5; r.interimResults = false;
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
            fb.innerHTML = `${bi("correct")} 🎉`; i++; later(round, 1400);
          } else {
            beep(false);
            fb.innerHTML = `<div class="bi"><span class="en">${UI.heard[0]}: "${esc(alts[0])}"</span><span class="lo">${UI.tryAgain[1]} · ${UI.tryAgain[0]}</span></div>`;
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
function finish(c, right, total) {
  const ratio = total ? right / total : 1;
  const stars = c.act === "match" ? (ratio >= .75 ? 3 : ratio >= .5 ? 2 : 1) : (ratio >= .9 ? 3 : ratio >= .6 ? 2 : 1);
  const gain = right + 2;
  const r = addStars(gain);
  if (c.t) { const p = me(); p.best = p.best || {}; const k = c.t.id + ":" + c.act; p.best[k] = Math.max(p.best[k] || 0, stars); save(); }
  view(`
    <div class="result card">
      <div class="hero"><div class="mascot">🐘</div></div>
      <div class="starsBig">${"⭐".repeat(stars)}${"☆".repeat(3 - stars)}</div>
      <h1>${bi("great")}</h1>
      <div class="gain">+${gain} ⭐ ${UI.stars[0]} · <span class="lo">${UI.stars[1]}</span></div>
      ${r.sticker ? `<p style="font-size:64px;margin:10px 0 0">${r.sticker}</p>${bi("newSticker")}` : ""}
      ${r.levelUp ? `<p>🏅 ${bi("levelUp")} ${UI.level[0]} ${levelOf(me())}</p>` : ""}
    </div>
    <div class="row">
      <button class="wide blue" data-a="back">⬅</button>
      <button class="wide" data-a="again">🔁</button>
    </div>`, { back: c.back, again: c.again });
  beep(true); confetti(stars * 40 + (r.sticker ? 60 : 0));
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

// ---------- start ----------
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
me() ? home() : profiles();
