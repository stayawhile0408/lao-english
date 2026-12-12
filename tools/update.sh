#!/bin/bash
# Run this after adding or changing words in course/en.js.
# It downloads any new pictures and makes any new voice clips.
cd "$(dirname "$0")/.."
python3 tools/get-pictures.py
./tools/make-audio.sh
echo
echo "Now bump VERSION in sw.js, test, and publish."
