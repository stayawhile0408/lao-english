#!/bin/bash
# Makes the voice clips in audio/ for any English in course/en.js that has no clip yet.
#   tools/make-audio.sh        only the missing clips (a minute or two for a few new words)
#   ONLY=poor,letter-r tools/make-audio.sh    just these clips again (the names of their files in audio/)
#   tools/make-audio.sh all    every clip again (about 3 hours). If it is stopped, run it again and it carries on.
# The voice is a computer voice, the same on every device: Chatterbox-Turbo by Resemble AI (MIT license,
# free to use in a paid app). Every clip is checked by a speech recognizer; see tools/speak.py.
# It runs at the lowest priority ("nice"), so the PC stays smooth for other things while it works.
# Needs podman and ffmpeg. The first run downloads the voices (about 9 GB) into ~/.cache/nongchang-tts.
set -e -o pipefail
cd "$(dirname "$0")/.."
TTS=~/.cache/nongchang-tts
IMG=docker.io/library/python:3.12-slim
mkdir -p "$TTS/wav" "$TTS/kokoro" audio
for f in kokoro-v1.0.onnx voices-v1.0.bin; do
  [ -s "$TTS/kokoro/$f" ] || curl -L -o "$TTS/kokoro/$f" "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$f"
done
[ -d "$TTS/pylib2" ] || podman run --rm -v "$TTS":/tts:Z $IMG pip install -q --root-user-action=ignore --target /tts/pylib2 kokoro-onnx faster-whisper
[ -d "$TTS/pylib-chatterbox/chatterbox" ] || podman run --rm -v "$TTS":/tts:Z $IMG pip install -q --root-user-action=ignore --target /tts/pylib-chatterbox \
  --extra-index-url https://download.pytorch.org/whl/cpu chatterbox-tts 'setuptools<81'
mkdir -p "$TTS/hf-chatterbox"
REMAKE=0; [ "$1" = all ] && REMAKE=1
podman run --rm --cpus=8 -v "$TTS":/tts:Z -v "$PWD":/app:ro,z -e PYTHONPATH=/tts/pylib-chatterbox:/tts/pylib2 -e HF_HOME=/tts/hf-chatterbox \
  -e OMP_NUM_THREADS=8 -e MKL_NUM_THREADS=8 -e NUMBA_CACHE_DIR=/tmp/numba -e PYTHONWARNINGS=ignore -e TQDM_DISABLE=1 -e REMAKE=$REMAKE -e ONLY="$ONLY" -e LIMIT="$LIMIT" $IMG nice -n 19 python /app/tools/speak.py 2>&1 | { grep -v -e "it/s" -e "Inference" -e Warning || true; }
# Save as small mp3 files.
for w in "$TTS"/wav/*.wav; do
  [ -e "$w" ] || continue
  ffmpeg -loglevel error -y -i "$w" -ac 1 -b:a 56k "audio/$(basename "$w" .wav).mp3"
done
rm -f "$TTS"/wav/*.wav
# The app reads this list to know which clips exist.
( printf 'window.AUDIO_CLIPS = new Set("'; ls audio | sed -n 's/\.mp3$//p' | tr '\n' ' ' | sed 's/ $//'; printf '".split(" "));\n' ) > audio/clips.js
echo "audio clips: $(ls audio/*.mp3 | wc -l)"
echo "left out (the app uses the phone's voice for these): $(grep -c '^DROPPED' "$TTS/check.tsv" || true). Full report: $TTS/check.tsv"
