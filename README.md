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
No dependencies are needed (Node 18 or later).

## Deploy (Vercel)
Import the repository into Vercel. Leave the framework preset as "Other" with no build command. Vercel serves the `public/` folder and runs `api/news.js` as a serverless function.

## Structure
```
public/   index.html, style.css, app.js (UI), morse.js (codes + timing),
          audio.js (Web Audio player), practice.js (typing modes),
          compare.js (scoring), text.js (clean-up + word picking), fallback.js
api/      news.js – fetches and cleans RSS feeds (cached for 10 min)
test/     unit tests (node --test)
```
