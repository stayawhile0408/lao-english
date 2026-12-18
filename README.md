# Nong Chang English

A web app that teaches English to people who speak another language. The first language is Lao.
Live at https://stayawhile0408.github.io/lao-english/

It is a plain web page with no build step: open `index.html` through any web server.

## What is where

| File | What it holds |
| --- | --- |
| `course/en.js` | The English course: every unit, word, phrase and conversation, in teaching order. No translations. |
| `lang/lo.js` | The Lao language pack: the Lao for every line of the course and for the app's own buttons. |
| `app.js` | The app: screens, lessons, review, games, stars. |
| `pictures.js` | The drawn family scenes, the mascot, and the code that shows pictures. |
| `art.js` | Drawn pictures for words an emoji cannot show well: body parts, in/on/under, opposites, amounts. Used in the course as `"art:arm"`. |
| `pics/` | One picture file per emoji the course uses (Twemoji, CC-BY 4.0). |
| `audio/` | One voice clip per English word, phrase and conversation line. |
| `check.html` | A page where a native speaker can check and correct every translation. |
| `sw.js`, `manifest.json`, `icons/` | Make the app installable and usable without internet. |
| `tools/` | Scripts that fetch pictures and make voice clips. |

## How learning works

- Each person picks a level (kid, teen, adult). The level decides which units they get (`for: "kta"` in the course).
- A unit is split into short lessons: about six new words each, then its phrases, then its conversation.
- A lesson shows the new things on cards, then asks about each one twice. Wrong answers come back at the end.
- Every answer is remembered. A word answered right comes back for review after 1, 2, 4, 8, then 16 days;
  a word answered wrong comes back the same day. The Review button on the home screen shows how many are due.

## Adding words

1. Add a line to the unit in `course/en.js`: `["🐶", "dog"],`
2. Add its translation to the same unit in `lang/lo.js`: `"dog": "ໝາ",`
3. Run `tools/update.sh` (fetches the picture, makes the voice clip).
4. Bump `VERSION` in `sw.js`.

## Adding a language

1. Copy `lang/lo.js` to a new file, for example `lang/th.js`, and change `LANGS.lo` to `LANGS.th`.
2. Translate the right-hand side of every line. Set `name`, `english`, `font` and `appName` at the top.
3. Add `<script src="lang/th.js"></script>` under the Lao one in `index.html`, add the file to `FILES` in `sw.js`,
   and add the font to the Google Fonts link in `index.html` if the language needs one.
4. Open `check.html?lang=th` to see what is still missing. (Add the script line there too.)

The first screen then shows a "My language" choice. Pictures, voice clips, lessons and games are shared by all languages.

## Voice clips

`tools/make-audio.sh` makes the clips with Kokoro, a computer voice that may be used in paid apps.
Each clip is played to a speech recognizer; a clip that is not understood is made again, and left out if it
still fails. For a missing clip the app uses the phone's own voice. Needs `podman` and `ffmpeg`.
