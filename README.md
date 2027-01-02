# སམ་བྷོ་ཊ Sambhota Tutor

An **[Open Education Resource](https://www.library.umass.edu/open-educational-resources/)** for learning the Tibetan script: the alphabet, vowel signs and numerals. Built in service of **Open Science** and **Open Education** to make Tibetan language education accessible to learners of all ages worldwide.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Node](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)

## Overview

Sambhota Tutor is a free, interactive tutoring system for learning the Tibetan writing system. It is named after **Thonmi Sambhota** (ཐོན་མི་སམ་བྷོ་ཊ), the 7th-century scholar credited with creating the Tibetan script.

### Features

- **Letters in 3D**: every consonant is built as a solid object from its real strokes. Watch it being written, turn it by hand, and take it apart on the home page
- **30 consonants** in the traditional ཀ་ཁ (ka-kha) chart order, each with its Wylie spelling, tone class (high or low), a pronunciation hint and an example word
- **4 vowel signs**, shown on ཨ and on ཀ, with their Tibetan names (གི་གུ, ཞབས་ཀྱུ, འགྲེང་བུ, ན་རོ)
- **Numerals ༠-༡༠** with the written number word, Wylie spelling and pronunciation
- **Writing practice in three steps**: watch a letter being written, trace it stroke by stroke with a check after every stroke, then write it from memory
- **Writing from memory**: the app checks the shape rather than the size, marks what is missing, and tells you if it looks more like a different letter
- **Today's practice**: a short daily session that brings letters back just before they are forgotten and adds one new row at a time
- **AI tutor** (optional) powered by Google Gemini, using the learner's own free API key
- **Mobile friendly** and **no account required**

## Quick Start

Requires Node.js 18 or newer.

```bash
git clone https://github.com/sai-educ/Sambhota-Tutor.git
cd Sambhota-Tutor
npm install
npm start
```

Open `http://localhost:3000`.

Run the tests:

```bash
npm test
```

## How the Tibetan text is handled

- **Fonts.** Tibetan text uses [Noto Serif Tibetan](https://fonts.google.com/noto/specimen/Noto+Serif+Tibetan), with [Jomolhari](https://fonts.google.com/specimen/Jomolhari) and system Tibetan fonts as fallbacks, loaded from Google Fonts. (Google Fonts has no "Noto Sans Tibetan"; requesting it silently loads nothing.) The complete font is over 700 KB, so [`public/fonts.js`](public/fonts.js) requests only the characters the app uses (about 130 KB); the AI tutor page loads complete fonts because answers can contain any Tibetan. If you add a Tibetan character that is not in the list, `npm test` tells you.
- **Letter data** lives in [`public/data.js`](public/data.js):
  - `wylie` is the Extended Wylie transliteration (the spelling).
  - `phonetic` is an approximate Central (Lhasa) Tibetan pronunciation (how it is said).
  - `tone` is the traditional high/low tone class of each consonant.
  - Every example word contains its letter as the root letter. When another letter is written in front of it (a prefix, as in མཛེས་པ), the example includes a note.
- **Tests** in [`test/data.test.js`](test/data.test.js) check the data: the traditional letter order, code points, tone classes, that each example word contains its letter, vowel signs and numeral code points.

Corrections from native speakers and teachers are very welcome. Please [open an issue](https://github.com/sai-educ/Sambhota-Tutor/issues).

## Writing practice

Each character goes through three steps, and the help fades as you go:

1. **Watch.** The letter is written stroke by stroke. Numbers show where each stroke starts.
2. **Trace.** Every stroke is checked when the pen lifts. A good stroke snaps into the shape of the real letter; a stroke in the wrong direction or place fades away with a short explanation. After two misses the app shows the stroke. A stroke may be written in several parts, and two or three may be joined.
3. **From memory.** The letter is hidden. The learner writes it at any comfortable size, and **Check** lays the real letter over the writing. Peek shows the letter for a moment, at the cost of a star.

**Today's practice** is a short session: letters that are due for review, then the next row of the ཀ་ཁ chart. A letter written from memory comes back after 1 day, then 3, 7, 16 and 35. A forgotten letter returns at the end of the session, and sooner than planned after that. The plan and the best stars are saved in the browser only.

### Stroke order

The strokes in [`public/stroke-paths.js`](public/stroke-paths.js) were drawn for this project on the shapes of Noto Serif Tibetan. Their order follows the usual rules for uchen (head line first, then left to right and top to bottom). It was compared with the Tibetan Language Institute's [calligraphy guide](https://www.tibetanlanguage.org/wp-content/uploads/2021/09/Tibetan-Alphabet-Calligraphy-Guide-PDF.pdf) (ཀ to ཉ) and the step-by-step letters in [Write Tibetan](https://github.com/R-S-W/Write-Tibetan) (all consonants and vowel signs). The two sources differ on ཇ.

**A Tibetan teacher has not reviewed them yet.** Teachers also differ on some letters, so the app accepts another order and only mentions the usual one. Numerals are traced freely, because we have no reliable source for their stroke order. If something is wrong, please [open an issue](https://github.com/sai-educ/Sambhota-Tutor/issues).

### How writing is scored

The guide is the real letter drawn from the Tibetan font. Ink is smoothed and is wider across than down, like the broad pen used for uchen; a stylus also responds to pressure, and a palm resting on the screen is ignored.

Writing from memory and tracing numerals are scored on two things:

- **Letter written:** how much of the letter is there, measured along the middle of each stroke, so one pass is enough for thin and thick strokes alike.
- **On the letter:** how much of the ink stayed on it (within 3.5% of the canvas width).

Three stars need 85% on both; two stars need 60% written and 70% on the letter. Missed parts are marked in orange. Tracing with stroke order earns three stars when every stroke is right the first time.

Writing from memory is moved and resized to fit the letter first, because the shape matters rather than the exact size or place. It is also compared with every similar character: writing that clearly looks more like another one earns one star and a message such as "This looks more like པ (pa)". A scribble that merely covers the letter also earns one star. All of this was tuned on simulated handwriting made from the font's own letters, so reports from real learners are very welcome.

How it works (pure functions, tested in Node):

| File | Role |
| --- | --- |
| [`glyph-geometry.js`](public/glyph-geometry.js) | Finds the middle line and thickness of each stroke, and the distance to the letter |
| [`trace-core.js`](public/trace-core.js) | Layout, scoring and feedback messages |
| [`shape-match.js`](public/shape-match.js) | Fits writing to a letter and recognises look-alikes |
| [`stroke-paths.js`](public/stroke-paths.js) | The strokes of each letter, in order |
| [`stroke-guide.js`](public/stroke-guide.js) | Judges each stroke: place, direction and order |
| [`review.js`](public/review.js) | Plans today's practice and when each letter comes back |
| [`ink.js`](public/ink.js) | Smooth curves and pen width |

## Letters in 3D

The home page and the letter pages show each consonant as a solid object, drawn with [three.js](https://threejs.org). Nothing in it is a separate model or an imitation:

- The shape comes from the Tibetan font, and it is cut into strokes along the paths in [`stroke-paths.js`](public/stroke-paths.js).
- **Look inside a letter** on the home page pulls the strokes apart, shows the line the pen follows, and then checks a sample of unfinished writing. The number of check points and the share that is covered come from the same code that scores a learner's writing.

The 3D view is an extra. It loads after the page, only if the browser supports WebGL 2, and draws only while it is on screen and something moves. Without it, the printed letter is shown. It follows the system setting for reduced motion and can be turned with the arrow keys. A second after it is let go, the letter turns back to the front, the way it is written.

| File | Role |
| --- | --- |
| [`glyph-outline.js`](public/glyph-outline.js) | Cuts the picture of a letter into strokes and finds their outlines |
| [`writing-sample.js`](public/writing-sample.js) | The sample writing that is checked on the home page |
| [`3d/letter.js`](public/3d/letter.js) | Builds the solid letter: ink, glass, pen lines and numbers |
| [`3d/stage.js`](public/3d/stage.js) | Light, camera, shadow, and turning by mouse, touch or keyboard |
| [`3d/writer.js`](public/3d/writer.js) | A letter that is written stroke by stroke |
| [`3d/inside.js`](public/3d/inside.js) | "Look inside a letter" |

three.js is kept in [`public/vendor`](public/vendor), cut down to the parts the app uses, because the security policy allows only the site's own scripts. To update it, or to use another part of it, edit [`scripts/three-entry.js`](scripts/three-entry.js) and run:

```bash
npm run build:three
```

## Using the AI Tutor

The AI tutor uses Google's Gemini API, which has a free tier.

1. Get a free key from [Google AI Studio](https://aistudio.google.com/app/apikey). The in-app [instructions page](public/instructions.html) walks through it.
2. Paste the key on the **AI Tutor** page (or on **Settings**). Both current keys (starting with `AQ.`) and older ones (starting with `AIza`) work. A new key can take a minute to start working.

**Privacy:** the key is saved only in the learner's browser (localStorage). Questions and the key go **directly from the browser to Google** (`generativelanguage.googleapis.com`). The Sambhota Tutor server never receives them.

The tutor uses the `gemini-flash-latest` model alias. If that alias is unavailable for a key, it lists the models the key can use and picks the newest stable Flash model. Answers appear as they are written. It keeps the last few messages so learners can ask follow-up questions.

## Deploying

`npm start` runs [`server.js`](server.js), a small Express server that serves `public/` and adds security headers (including a Content Security Policy). Any Node.js host works.

The public site, https://sambhota-tutor.vercel.app, runs on Vercel's free Hobby plan. The Vercel project serves the `public/` folder, so [`public/vercel.json`](public/vercel.json) sets the security headers there; the root [`vercel.json`](vercel.json) does the same for a deployment from the repository root. Tests check that both send the same headers as `server.js`. Because the site needs no server-side API, it can also be hosted as static files from `public/` (for example on GitHub Pages or Netlify). In that case, set the security headers from `server.js` in your host's configuration.

## Project Structure

```
Sambhota-Tutor/
├── server.js             # Static file server with security headers
├── vercel.json           # Vercel deployment config
├── public/
│   ├── index.html        # Home page
│   ├── learn.html        # Alphabet chart, vowels and numerals
│   ├── alphabet.html     # Letter detail page (letter.js)
│   ├── practice.html     # Writing practice (the files below; styles in practice.css)
│   ├── tutor.html        # AI tutor chat (tutor.js, gemini.js)
│   ├── settings.html     # API key and data settings (settings.js)
│   ├── instructions.html # How to get a Gemini API key
│   ├── history.html      # History of the script, in English and Tibetan (history.js, history.css)
│   ├── about.html        # About the project
│   ├── data.js           # Tibetan letters, vowels and numerals
│   ├── app.js            # Learn page rendering
│   ├── fonts.js          # Loads the web fonts (small subset, not render-blocking)
│   ├── glyph-geometry.js # Writing engine: stroke middle lines and distances
│   ├── shape-match.js    # Writing engine: fitting and recognising letters
│   ├── trace-core.js     # Writing engine: layout, scoring, feedback
│   ├── ink.js            # Writing engine: smooth ink and pen width
│   ├── stroke-paths.js   # The strokes of each letter, in order
│   ├── stroke-guide.js   # Judges each stroke as it is written
│   ├── stroke-view.js    # Draws and animates strokes
│   ├── letter-shapes.js  # Measures font letters and draws the guide
│   ├── tracing.js        # Practice page: canvas, ink and state
│   ├── practice-steps.js # Practice page: watch, trace, from memory
│   ├── practice-check.js # Practice page: scoring and saving results
│   ├── practice-session.js # Practice page: today's practice
│   ├── picker.js         # Practice page: choosing a character
│   ├── review.js         # When each letter comes back, saved in the browser
│   ├── progress.js       # Best stars, saved in the browser
│   ├── glyph-outline.js  # Cuts a letter into strokes for the 3D view
│   ├── writing-sample.js # Sample writing for "Look inside a letter"
│   ├── 3d/               # The letters in 3D (see "Letters in 3D")
│   ├── vendor/           # three.js, cut down to what the app uses
│   ├── images/           # Photos, as WebP
│   ├── style.css         # Shared styles: colours, menu, buttons, tiles
│   └── home.css, learn.css, practice.css, tutor.css, history.css, about.css  # Styles of single pages
├── scripts/              # Builds the three.js file
└── test/                 # node:test tests (npm test)
```

## Contributing

- **Native speakers and teachers:** check pronunciations, example words and tone notes in `public/data.js`, and above all the stroke order in `public/stroke-paths.js`.
- **Educators:** suggest pedagogical improvements.
- **Developers:** fix bugs and add features. Please run `npm test` before opening a pull request.
- **Translators:** help translate the interface.

## Technology Stack

- **Frontend:** vanilla HTML, CSS and JavaScript
- **Server:** Node.js and Express (static files only)
- **3D:** three.js
- **Fonts:** Noto Serif Tibetan, Jomolhari, Inter (Google Fonts)
- **AI:** Google Gemini API (optional, called from the browser)
- **Tests:** Node's built-in test runner

## Authors

- **Sai Gattupalli, Ph.D.**, Culturally-responsive Learning Technology
- **Rinchen Khar**, Doctoral Candidate, Early Childhood Education

## License

MIT License. See [LICENSE](LICENSE). three.js is also under the MIT License; see [its license](public/vendor/three.LICENSE.txt).

## Acknowledgments

- **Thonmi Sambhota**, creator of the Tibetan script (7th century)
- **Google Noto** and **Christopher J. Fynn** (Jomolhari) for open Tibetan fonts
- The **three.js authors** for their open 3D library
- **[Hanzi Writer](https://github.com/chanind/hanzi-writer)** and **[Inkstone](https://github.com/skishore/inkstone)**, whose stroke-by-stroke checks and fading help inspired the writing practice (ideas only; no code was copied)
- The **open education community** for promoting accessible learning

---

བཀྲ་ཤིས་བདེ་ལེགས། **Tashi Delek!** May your learning be auspicious.
