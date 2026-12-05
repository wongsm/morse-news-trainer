# Morse News Trainer

Practise copying Morse code. The app takes text from current news headlines, plays it as Morse code, and checks what you typed against the real text.

## Features
- **News text** from public RSS feeds (BBC, NPR, The Guardian, Al Jazeera). Built-in passages are used if the feeds can't be reached.
- **Character sets:** letters only; letters and numbers; or letters, numbers and punctuation.
- **Number of words:** 5 to 100.
- **Speed:** character speed and overall speed in WPM, with Farnsworth spacing (ARRL formula) when the overall speed is lower.
- **Two typing modes:**
  - *Free typing:* the whole text plays and you type along.
  - *Letter by letter:* the app waits for your key after each character.
- **Results:** a character-by-character comparison (edit-distance alignment), character and word accuracy, and the characters you got wrong most.
- **Pitch, volume, flashing light,** keyboard shortcuts, and settings and history saved in your browser.

## Run locally
```
npm run dev     # http://localhost:3000
npm test
```
To try the static news files locally, run `node scripts/fetch-news.js` first.
No dependencies are needed (Node 18 or later).

## Hosting (GitHub Pages)
The workflow in `.github/workflows/pages.yml` runs the tests, fetches the news feeds with `scripts/fetch-news.js` into `public/news/*.json`, and publishes `public/` to GitHub Pages. It runs on every push to `main` and once a day (22:23 UTC) to refresh the news and practice texts. To run it now, use **Actions → Build and deploy to GitHub Pages → Run workflow**.

It can also be deployed on Vercel: import the repository with framework preset "Other" and no build command. There the app uses the `api/news.js` function instead.

## Structure
```
public/   index.html, style.css, app.js (UI), morse.js (codes + timing),
          audio.js (Web Audio player), practice.js (typing modes),
          compare.js (scoring), text.js (clean-up + word picking), fallback.js
api/      news.js – fetches and cleans RSS feeds (cached for 10 min)
scripts/  fetch-news.js – writes the feeds to public/news/ for GitHub Pages
.github/  workflow that tests, fetches news and deploys to GitHub Pages
test/     unit tests (node --test)
```
