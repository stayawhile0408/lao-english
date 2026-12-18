"""Runs inside the container (started by tools/make-audio.sh).
Makes a voice clip for every English word, phrase and conversation line in course/en.js that
does not have one yet (or for all of them, when make-audio.sh is run with "all").
The voice is Chatterbox-Turbo. Each new clip is played to a speech recognizer: if the recognizer
does not hear the right words, the clip is made again (another "take"); after a few takes the older
Kokoro voice is tried, and if that fails too the clip is left out (the app then uses the phone's own voice)."""
import os, re, sys, wave, json, zlib, difflib
import numpy as np

APP, TTS, OUT = "/app", "/tts", "/tts/wav"
os.makedirs(OUT, exist_ok=True)

def clip_id(text):
    """Same rule as clipId() in app.js: the file name for a piece of English."""
    if len(text) == 1: return "letter-" + text.lower()
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", text.lower()))

course = open(f"{APP}/course/en.js", encoding="utf-8").read()
texts = [json.loads('"' + t + '"') for t in re.findall(r'\["(?:[^"\\]|\\.)*",\s*"((?:[^"\\]|\\.)*)"\]', course)]
texts += [chr(c) for c in range(65, 91)]            # the letter names A to Z
want = {}
for t in texts: want.setdefault(clip_id(t), t)
# A clip already waiting in the work folder is not made again, so a run that was stopped can carry on.
ALL = os.environ.get("REMAKE") == "1"
ONLY = set(filter(None, os.environ.get("ONLY", "").split(",")))      # clip names to make again, whatever is there
todo = {i: t for i, t in want.items() if (ALL or i in ONLY or not os.path.exists(f"{APP}/audio/{i}.mp3")) and not os.path.exists(f"{OUT}/{i}.wav")}
if os.environ.get("LIMIT"): todo = dict(list(todo.items())[::max(1, len(todo) // int(os.environ["LIMIT"]))][:int(os.environ["LIMIT"])])
print(f"{len(want)} clips wanted, {len(todo)} to make", flush=True)
if not todo: sys.exit(0)

import torch
torch.set_num_threads(8)                       # this PC is not steady under very heavy load, so not all of its cores
from chatterbox.tts_turbo import ChatterboxTurboTTS
from faster_whisper import WhisperModel
main = ChatterboxTurboTTS.from_pretrained(device="cpu")
ears = WhisperModel("small.en", device="cpu", compute_type="int8", download_root=f"{TTS}/whisper", cpu_threads=8)
# Eight takes with the main voice (each number gives a different take), then the older voice as a stand-in.
TRIES = [("turbo", k) for k in range(1, 9)] + [("af_heart", 1.0), ("af_heart", 0.92)]
# A few letter names come out wrong when the voice is given the bare letter. A word that sounds exactly
# the same is tried too ("Why." for the letter Y), in the takes marked "as".
SAY_AS = {"R": "Are.", "Y": "Why."}
TRIES[5:8] = [("as", 1), ("as", 2), ("as", 3)]
old = None
def create(spoken, who, x, key):
    """One take of one clip: returns the sound and its sample rate."""
    global old
    if who == "turbo":
        torch.manual_seed(1000 * x + key)          # the same number every run, so a rerun gives the same clip
        with torch.inference_mode():
            return main.generate(spoken).squeeze().cpu().numpy().astype(np.float32), main.sr
    if old is None:
        from kokoro_onnx import Kokoro
        old = Kokoro(f"{TTS}/kokoro/kokoro-v1.0.onnx", f"{TTS}/kokoro/voices-v1.0.bin")
    return old.create(spoken, voice=who, speed=x, lang="en-us")

# Words that sound the same are fine: the recognizer cannot tell "eye" from "I".
SAME = [("eye", "i", "aye"), ("buy", "bye", "by"), ("meat", "meet"), ("sun", "son"), ("two", "too", "to", "2"), ("four", "for", "4"),
        ("eight", "ate", "8"), ("one", "won", "1"), ("right", "write"), ("sea", "see"), ("hour", "our"), ("know", "no"), ("week", "weak"),
        ("flower", "flour"), ("hair", "hare"), ("bear", "bare"), ("deer", "dear"), ("bee", "be"), ("ant", "aunt"), ("mail", "male"),
        ("sale", "sail"), ("wait", "weight"), ("pair", "pear"), ("there", "their"), ("here", "hear"), ("new", "knew"), ("road", "rode"),
        ("hi", "high"), ("whole", "hole"), ("wear", "where"), ("some", "sum"), ("gray", "grey"), ("check", "cheque"), ("ok", "okay"),
        ("three", "3"), ("five", "5"), ("six", "6"), ("seven", "7"), ("nine", "9"), ("ten", "10"), ("zero", "0"), ("tv", "t v"),
        ("eleven", "11"), ("twelve", "12"), ("thirteen", "13"), ("fourteen", "14"), ("fifteen", "15"), ("sixteen", "16"), ("seventeen", "17"),
        ("eighteen", "18"), ("nineteen", "19"), ("twenty", "20"), ("thirty", "30"), ("forty", "40"), ("fifty", "50"),
        ("one hundred", "100", "a hundred"), ("one thousand", "1000", "a thousand"), ("yo yo", "yoyo"), ("atm", "a t m"),
        ("sea", "see", "c"), ("bee", "be", "b"), ("tea", "tee", "t"), ("sell", "cell"), ("hire", "higher"), ("tailor", "taylor"),
        ("gym", "jim"), ("seller", "cellar"), ("oclock", "a clock"), ("calm", "com"), ("poor", "pour")]
# The recognizer writes numbers as digits ("$20"); turn them back into words before comparing.
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split()
def number(m):
    n = int(m.group())
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + (" " + ONES[n % 10] if n % 10 else "")
    if n < 1000 and n % 100 == 0: return ONES[n // 100] + " hundred"
    return "one thousand" if n == 1000 else m.group()
def words(s):
    s = re.sub(r"\$(\d+)", lambda m: m.group(1) + (" dollar" if m.group(1) == "1" else " dollars"), s)
    return norm(re.sub(r"\d+", number, s))
LETTERS = dict(a="a ay eh", b="b be bee", c="c see sea", d="d dee", e="e ee", f="f ef eff", g="g gee", h="h aitch", i="i eye aye", j="j jay",
               k="k kay", l="l el elle", m="m em", n="n en", o="o oh", p="p pee pea", q="q queue cue", r="r are ar", s="s es ess", t="t tee tea",
               u="u you", v="v vee", w="w double u doubleu", x="x ex", y="y why", z="z zee")
norm = lambda s: re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", "", s.lower().replace("-", " "))).strip()
def heard_right(text, heard):
    a, b = norm(text), norm(heard)
    if len(text) == 1: return b in LETTERS[text.lower()].split()
    if a.replace(" ", "") == b.replace(" ", ""): return True
    if any(a in group and b in group for group in SAME): return True
    if " " in a and words(text) == words(heard): return True
    return a.count(" ") >= 2 and difflib.SequenceMatcher(None, a, b).ratio() >= 0.8   # sentences: nearly the same is enough

def listen(a, rate):
    a16 = np.interp(np.linspace(0, len(a) - 1, int(len(a) * 16000 / rate)), np.arange(len(a)), a).astype(np.float32)
    segs, _ = ears.transcribe(a16, language="en", beam_size=5, initial_prompt="One English word or one short sentence.")
    return " ".join(s.text for s in segs).strip()

def tidy(a, rate, target_db=-18.5, peak=0.89):
    """Cut the silence at both ends, leave a short pause, and bring every clip to the same loudness."""
    a = np.asarray(a, dtype=np.float32).reshape(-1)
    a = a - a.mean()
    hop = int(rate * 0.01)
    frames = np.sqrt(np.array([np.mean(a[i:i + hop] ** 2) for i in range(0, max(1, len(a) - hop), hop)]) + 1e-12)
    loud = np.flatnonzero(frames > frames.max() * 10 ** (-38 / 20))      # the parts within 38 dB of the loudest part
    a = a[max(0, loud[0] * hop - int(.02 * rate)): min(len(a), (loud[-1] + 1) * hop + int(.04 * rate))]
    fade = int(.01 * rate)
    a[:fade] *= np.linspace(0, 1, fade); a[-fade:] *= np.linspace(1, 0, fade)
    a = a * (10 ** (target_db / 20) / (np.sqrt(np.mean(a ** 2)) + 1e-9))
    if np.abs(a).max() > peak: a = a * (peak / np.abs(a).max())
    return np.concatenate([np.zeros(int(.05 * rate), np.float32), a, np.zeros(int(.15 * rate), np.float32)])

made = retried = dropped = 0
with open(f"{TTS}/check.tsv", "a", encoding="utf-8") as rep:
    for n, (i, t) in enumerate(todo.items(), 1):
        spoken = t if re.search(r"[.?!]$", t) else t + "."
        result = None
        for k, (who, speed) in enumerate(TRIES):
            if who == "as" and t not in SAY_AS: who = "turbo"; speed += 5
            a, rate = create(SAY_AS[t] if who == "as" else spoken, "turbo" if who == "as" else who, speed, zlib.crc32(i.encode()) % 100000)
            heard = listen(a, rate)
            if k == 0: first = heard
            if heard_right(t, heard): result = (a, rate, k); break
        if result:
            a, rate, k = result
            with wave.open(f"{OUT}/{i}.wav", "wb") as wf:
                wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(rate)
                wf.writeframes((tidy(a, rate) * 32767).astype(np.int16).tobytes())
            made += 1; retried += k > 0
            rep.write(f"{'ok' if k == 0 else 'RETRY ' + TRIES[k][0] + ' ' + str(TRIES[k][1])}\t{i}\t{t}\t{first}\n")
        else:
            dropped += 1
            rep.write(f"DROPPED\t{i}\t{t}\t{first}\n")
        rep.flush()
        if n % 25 == 0: print(f"{n} of {len(todo)} done ({retried} needed a second try, {dropped} left out)", flush=True)
print(f"finished: {made} clips made, {retried} of them needed a second try, {dropped} left out", flush=True)
