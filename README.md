# སམ་བྷོ་ཊ Sambhota Tutor

An **Open Education Resource** for learning the Tibetan script: the alphabet, vowel signs and numerals. Built in service of **Open Science** to make Tibetan language education accessible to learners of all ages worldwide.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Node](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)

## Overview

Sambhota Tutor is a free, interactive tutoring system for learning the Tibetan writing system. It is named after **Thonmi Sambhota** (ཐོན་མི་སམ་བྷོ་ཊ), the 7th-century scholar credited with creating the Tibetan script.

### Features

- **30 consonants** in the traditional ཀ་ཁ (ka-kha) chart order, each with its Wylie spelling, tone class (high or low), a pronunciation hint and an example word
- **4 vowel signs**, shown on ཨ and on ཀ, with their Tibetan names (གི་གུ, ཞབས་ཀྱུ, འགྲེང་བུ, ན་རོ)
- **Numerals ༠-༡༠** with the written number word, Wylie spelling and pronunciation
- **Tracing practice** for every consonant, vowel combination and numeral, with live green/red feedback, a score, undo, and a "from memory" mode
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

- **Fonts.** Tibetan text uses [Noto Serif Tibetan](https://fonts.google.com/noto/specimen/Noto+Serif+Tibetan), with [Jomolhari](https://fonts.google.com/specimen/Jomolhari) and system Tibetan fonts as fallbacks, loaded from Google Fonts. (Google Fonts has no "Noto Sans Tibetan"; requesting it silently loads nothing.)
- **Letter data** lives in [`public/data.js`](public/data.js):
  - `wylie` is the Extended Wylie transliteration (the spelling).
  - `phonetic` is an approximate Central (Lhasa) Tibetan pronunciation (how it is said).
  - `tone` is the traditional high/low tone class of each consonant.
  - Every example word contains its letter as the root letter. When another letter is written in front of it (a prefix, as in མཛེས་པ), the example includes a note.
- **Tests** in [`test/data.test.js`](test/data.test.js) check the data: the traditional letter order, code points, tone classes, that each example word contains its letter, vowel signs and numeral code points.

Corrections from native speakers and teachers are very welcome. Please [open an issue](https://github.com/sai-educ/Sambhota-Tutor/issues).

## Tracing practice

The tracing guide is the real letter drawn from the Tibetan font, so every letter, vowel combination and numeral has the correct shape. The learner's ink turns green on the letter and red outside it. **Check** scores two things:

- **Letter covered:** how much of the letter the learner traced.
- **On the letter:** how much of the learner's ink stayed on it.

**Hide letter** hides the guide so learners can write from memory between the head and base lines; Check then reveals the letter for comparison. Scoring and layout are pure functions in [`public/trace-core.js`](public/trace-core.js) with tests in [`test/trace-core.test.js`](test/trace-core.test.js).

## Using the AI Tutor

The AI tutor uses Google's Gemini API, which has a free tier.

1. Get a free key from [Google AI Studio](https://aistudio.google.com/app/apikey). The in-app [instructions page](public/instructions.html) walks through it.
2. Paste the key on the **AI Tutor** page (or on **Settings**).

**Privacy:** the key is saved only in the learner's browser (localStorage). Questions and the key go **directly from the browser to Google** (`generativelanguage.googleapis.com`). The Sambhota Tutor server never receives them.

The tutor uses the `gemini-flash-latest` model alias. If that alias is unavailable for a key, it lists the models the key can use and picks the newest stable Flash model. It keeps the last few messages so learners can ask follow-up questions.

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
│   ├── practice.html     # Tracing practice (tracing.js, trace-core.js)
│   ├── tutor.html        # AI tutor chat (tutor.js, gemini.js)
│   ├── settings.html     # API key and data settings (settings.js)
│   ├── instructions.html # How to get a Gemini API key
│   ├── about.html        # About the project
│   ├── data.js           # Tibetan letters, vowels and numerals
│   ├── app.js            # Learn page rendering
│   └── style.css         # Styles and Tibetan font setup
└── test/                 # node:test tests (npm test)
```

## Contributing

- **Native speakers and teachers:** check pronunciations, example words and tone notes in `public/data.js`.
- **Educators:** suggest pedagogical improvements.
- **Developers:** fix bugs and add features. Please run `npm test` before opening a pull request.
- **Translators:** help translate the interface.

## Technology Stack

- **Frontend:** vanilla HTML, CSS and JavaScript
- **Server:** Node.js and Express (static files only)
- **Fonts:** Noto Serif Tibetan, Jomolhari, Inter (Google Fonts)
- **AI:** Google Gemini API (optional, called from the browser)
- **Tests:** Node's built-in test runner

## License

MIT License. See [LICENSE](LICENSE).

## Acknowledgments

- **Thonmi Sambhota**, creator of the Tibetan script (7th century)
- **Google Noto** and **Christopher J. Fynn** (Jomolhari) for open Tibetan fonts
- The **open education community** for promoting accessible learning

---

བཀྲ་ཤིས་བདེ་ལེགས། **Tashi Delek!** May your learning be auspicious.
