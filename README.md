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
| `pictures.js` | The code that shows pictures. |
| `art.js` | The list of the app's own 3D pictures (family, body parts, in/on/under, opposites, amounts, the mascot). Written by `tools/make-art.sh`. Used in the course as `"art:arm"`. |
| `pics/` | One picture file per emoji the course uses (Fluent Emoji 3D by Microsoft, MIT license: see `pics/LICENSE`), plus the app's own pictures (`art-*.webp`), the Find It backgrounds (`scene-*.webp`) and the jungle behind the app (`bg-*.webp`). |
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

## The games

On every unit's page: Learn (cards), Quiz, Pop the Balloon, Memory Match, Spell It, Build a Sentence,
Fill the Gap, Role Play (for units with a conversation) and Say It. A unit only shows the games its words allow.

On the home screen:
- **Daily Challenge**: eight questions on words already learned. Finishing it gives a bonus sticker, once a day.
- **Games**: the game room. Speed Round (one minute, best score kept), Pop the Balloon and Sort It use the words
  the person has met so far; Find It has big pictures with things to tap.

To add a Find It scene: add it under `scenes` in `course/en.js` (each thing is a word of the course and a place
in the picture), its title under `scenes` in `lang/lo.js`, and its background in `tools/blender/render.py`
(look for `backdrop`), then run `tools/make-art.sh scene-name`. Which units Sort It may use is the `sort` list
in `course/en.js`. The small grammar words Fill the Gap knows (am / is / are...) are the `GAPS` list in `app.js`.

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

## The app's own pictures

Words that no emoji shows well have their own 3D pictures, made with Blender so they match the emoji.
`tools/make-art.sh` renders them all (`tools/blender/render.py` holds the models: people, a face, a hand,
a box and a ball...), puts a soft shadow under the things that stand on the ground and a yellow glow around
the part the word is about (`tools/blender/glow.py`), builds a few more from emoji pictures
(`tools/blender/compose.py`), makes the backgrounds of the Find It scenes (`pics/scene-*.webp`) and the jungle
behind the app (`pics/bg-*.webp`), remakes the app icons from the elephant's head, and rewrites `art.js`.
To change or add one, edit `render.py` and run `tools/make-art.sh name` (or with no name for all of them;
a jungle piece is called `bg-far`, `bg-left`, `bg-right` or `bg-vines`).
Needs Blender (flatpak) and Python with Pillow. Every picture is rendered twice as large as it is saved,
with soft light, so all of them take about a minute each on a slow PC (well over an hour in total)
and a few minutes on a fast one. `glow.py` names any picture that touches the edge of its frame.

**Nong Chang, the teacher.** The mascot is the elephant standing up like a person, in a red jumper and round
glasses (`teacher()` in `render.py`). There are seven pictures: `mascot-teach` (pointing with a stick, an open book
resting on his other hand), `mascot-cheer`, `mascot-wave`, `mascot-oops` (hands on his cheeks, for a wrong answer),
`mascot-head`, and `mascot-writing` and `mascot-erasing` (seen from
behind, his trunk held up with a piece of chalk or the board eraser in it). In the app, `mascot()`
(the teaching one), `mascot("cheer")` and so on in `pictures.js` show them. He has round hands with no
fingers, so he can only hold what rests on a hand or goes through it: a shut book looked stuck to his fist.

The last two are moving pictures. Each is rendered 8 times (`mascot-writing.f0` to `.f7`), a little further
on in his movement each time: in one round he takes two steps, makes two strokes with his trunk (up and down
with the chalk, to and fro with the eraser), and his tail swings once. `glow.py` puts the 8 side by side into
one long picture, and the app shows one of them at a time (`.reel` in `style.css`). The 8th leads back to
the 1st, so the round can repeat for as long as he works.

**The chalkboard.** The cards at the start of a lesson are written on a chalkboard by Nong Chang (`deck()` in
`app.js`, `.board` in `style.css`). On Next he turns his back, wipes the board from right to left and writes
the next card from left to right. The writing appears and disappears exactly under the chalk or the eraser in
his trunk, and a picture is stuck on (or plucked off) as it passes. The newest bit of writing has a soft end.
The eraser leaves a pale smear and small clouds of dust, and the smear goes away again under the chalk as he
writes the next card (`lay()` and `.smear`). While he writes, a few grains of chalk fall from under the
writing (`puff()`): never among the letters, where a dot could be read as a Lao mark. When the last letter is
written the word is spoken, he steps back to his place at the right and turns round on the spot. He only walks as far as the writing goes,
and a tap while he is busy makes him carry on from where he is. Phones set to "reduce motion" get a plain
fade with the teacher standing still. The chalk look of the English words comes from the small `<svg>` filter
in `index.html`.

He writes with his trunk and not with a hand for a reason: the trunk is above the middle of him, so he can
reach both ends of the board without stepping off the side of a phone screen. If the two pictures are ever
rendered again with a different camera, two numbers in `style.css` must be measured again: `--chalk-x` (where
the chalk is in him, sideways) and the `1.305` (how much bigger those two pictures are than the others).
If a moving picture gets a new shape (more pictures in the row, say), give it a new name too: phones keep
pictures by name, and an old one would be shown in place of the new.

**The teacher asks the questions.** On every question of a lesson, quiz or review he stands beside the
question and asks it in a speech bubble (`teach()` in `app.js`, `.teach` in `style.css`). `mood()` makes him
answer what the learner did: he cheers and says "Correct!" for a right answer, and puts his hands on his
cheeks for a wrong one ("Try again" where there is a second try). The practice games have him too (balloons,
speed round, sorting, Find It, memory match, speaking, role play): each calls `teach()` for its hint and
`mood()` when an answer comes. In the speed round only his face changes, because there is no time to read
new words. The screen where a conversation is first listened to (`playTalk()`) has him as well. On short screens the cards give up a little height for him ("Short screens" in `style.css`).

**The jungle.** Four pictures lie behind every screen (`.jungle` in `index.html` and `style.css`): far hills,
palms and tree tops along the bottom (`bg-far`, which repeats sideways), bamboo and big leaves in the bottom
left corner, a palm and wide leaves in the bottom right, and hanging leaves in the top corners on wide
screens. The corner plants sway slowly; phones set to "reduce motion" keep them still.

**How things move.** The chalkboard is the one big piece of movement. Everything else is small and has a job:

- *Buttons answer the finger.* A button with a ledge under it sinks into the ledge while it is pressed; a flat
  one shrinks a little ("Every button answers the finger" in `style.css`).
- *A new question arrives.* Its picture card and its answers come up into place, the answers one after the
  other, and the teacher's speech bubble opens from his side. The top bar and the teacher do not move. The
  progress bar grows from where it stood before (`view()` and `grow()` in `app.js` remember the last value).
- *Right and wrong.* The right answer swells once, a wrong one shakes, and a wrongly spelled word also turns
  red. These rules come after the "arrives" rules in `style.css` on purpose, so that they win over them.
- *Tiles fly.* A letter or word that is tapped flies from the tiles to its place (`fly()`).
- *Conversations.* Only the newest line opens, from its speaker's corner.
- *The end of a lesson.* The card comes up, Nong Chang hops, and the stars land one after the other in time
  with the notes of the "win" sound. The confetti falls by the clock and fades away at the end.

Phones set to "reduce motion" get none of this except the button press and the growing progress bar: things
are simply there, and the colors say what happened (the block "less movement" at the end of `style.css`,
and `calm` in `app.js`). When adding a movement, add it to that block too. Two movements must never share a
name: the later `@keyframes` silently replaces the earlier one everywhere.

## Voice clips

`tools/make-audio.sh` makes the clips with Chatterbox-Turbo (by Resemble AI, MIT license), a computer voice
that may be used in paid apps. Each clip is played to a speech recognizer; a clip that is not understood is
made again (up to five takes), then tried with the older Kokoro voice, and left out if it still fails. For a
missing clip the app uses the phone's own voice. `tools/make-audio.sh all` makes every clip again (about two
hours; if it is stopped, run it again and it carries on). Needs `podman` and `ffmpeg`.
