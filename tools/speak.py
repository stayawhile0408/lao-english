"""Runs inside the container (started by tools/make-audio.sh).
Makes a voice clip for every English word, phrase and conversation line in course/en.js that
does not have one yet. Each new clip is then played to a speech recognizer: if the recognizer
does not hear the right words, the clip is made again a little differently, and if it still
fails it is left out (the app then uses the phone's own voice for that one)."""
import os, re, sys, wave, json, difflib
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
todo = {i: t for i, t in want.items() if not os.path.exists(f"{APP}/audio/{i}.mp3")}
print(f"{len(want)} clips wanted, {len(todo)} to make", flush=True)
if not todo: sys.exit(0)

from kokoro_onnx import Kokoro
from faster_whisper import WhisperModel
voice = Kokoro(f"{TTS}/kokoro/kokoro-v1.0.onnx", f"{TTS}/kokoro/voices-v1.0.bin")
ears = WhisperModel("small.en", device="cpu", compute_type="int8", download_root=f"{TTS}/whisper", cpu_threads=16)
# The main voice first; then small changes of speed, then a second voice, for clips that fail the check.
TRIES = [("af_heart", 1.0), ("af_heart", 0.92), ("af_heart", 1.08), ("af_bella", 1.0), ("af_bella", 0.92), ("af_sarah", 1.0), ("af_nova", 1.0)]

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
        ("gym", "jim"), ("oclock", "a clock"), ("calm", "com")]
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

def tidy(a, rate):
    """Cut the silence at both ends, leave a short pause, and bring every clip to the same loudness."""
    loud = np.flatnonzero(np.abs(a) > 0.02 * np.abs(a).max())
    a = a[max(0, loud[0] - int(.04 * rate)): loud[-1] + int(.06 * rate)]
    a = a / np.abs(a).max() * 0.85
    return np.concatenate([np.zeros(int(.05 * rate), np.float32), a, np.zeros(int(.15 * rate), np.float32)])

made = retried = dropped = 0
with open(f"{TTS}/check.tsv", "w", encoding="utf-8") as rep:
    for n, (i, t) in enumerate(todo.items(), 1):
        spoken = t if re.search(r"[.?!]$", t) else t + "."
        result = None
        for k, (who, speed) in enumerate(TRIES):
            a, rate = voice.create(spoken, voice=who, speed=speed, lang="en-us")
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
        if n % 100 == 0: print(f"{n} done ({retried} needed a second try, {dropped} left out)", flush=True)
print(f"finished: {made} clips made, {retried} of them needed a second try, {dropped} left out", flush=True)
