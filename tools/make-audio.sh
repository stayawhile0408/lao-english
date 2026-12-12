#!/bin/bash
# Makes the voice clips in audio/ for any English in course/en.js that has no clip yet.
# The voice is a computer voice (Kokoro, free to use in a paid app), the same on every device.
# Every clip is checked by a speech recognizer; see tools/speak.py.
# Needs podman and ffmpeg. The first run downloads the voice (about 350 MB) into ~/.cache/nongchang-tts.
set -e
cd "$(dirname "$0")/.."
TTS=~/.cache/nongchang-tts
IMG=docker.io/library/python:3.12-slim
mkdir -p "$TTS/wav" "$TTS/kokoro" audio
for f in kokoro-v1.0.onnx voices-v1.0.bin; do
  [ -s "$TTS/kokoro/$f" ] || curl -L -o "$TTS/kokoro/$f" "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$f"
done
[ -d "$TTS/pylib2" ] || podman run --rm -v "$TTS":/tts:Z $IMG pip install -q --root-user-action=ignore --target /tts/pylib2 kokoro-onnx faster-whisper
rm -f "$TTS"/wav/*.wav
podman run --rm -v "$TTS":/tts:Z -v "$PWD":/app:ro,z -e PYTHONPATH=/tts/pylib2 -e PYTHONWARNINGS=ignore $IMG python /app/tools/speak.py
# Save as small mp3 files.
for w in "$TTS"/wav/*.wav; do
  [ -e "$w" ] || continue
  ffmpeg -loglevel error -y -i "$w" -ac 1 -b:a 48k "audio/$(basename "$w" .wav).mp3"
done
rm -f "$TTS"/wav/*.wav
# The app reads this list to know which clips exist.
( printf 'window.AUDIO_CLIPS = new Set("'; ls audio | sed -n 's/\.mp3$//p' | tr '\n' ' ' | sed 's/ $//'; printf '".split(" "));\n' ) > audio/clips.js
echo "audio clips: $(ls audio/*.mp3 | wc -l)"
echo "left out (the app uses the phone's voice for these): $(grep -c '^DROPPED' "$TTS/check.tsv" || true). Full report: $TTS/check.tsv"
