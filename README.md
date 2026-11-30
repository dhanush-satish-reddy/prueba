# Prueba

**Rehearse difficult work conversations before they happen.**

Prueba (Spanish for "trial" or "rehearsal") lets you practise a tough professional conversation against a realistic AI counterpart, then get an honest debrief with scores and better phrasing.

Live: https://dhanush-satish-reddy.github.io/prueba

## What you can practise
- Negotiating a job offer
- Asking for a raise or promotion
- Handing in your notice
- Saying no to extra work or a scope change
- Giving critical feedback
- Handling a tough performance review

Choose who you are talking to (manager, HR, client, colleague, senior leader), how they behave (friendly, stubborn, defensive, evasive) and a difficulty from 1 to 5.

## Privacy
- No login, no cookies, no tracking.
- The conversation lives only in your browser tab and disappears when you close it.
- Messages are sent through a small Cloudflare Worker to the Groq API to generate replies. Prueba stores nothing.

## How it is built
| Part | Where |
|---|---|
| Website | GitHub Pages (this repository) |
| Backend | Cloudflare Worker `prueba-api` (holds the API key and all AI prompts) |
| AI | Groq API |

```
index.html            setup, chat and debrief screens
css/style.css         design
js/app.js             app logic (in-memory only)
js/api.js             calls the Worker
js/i18n.js            translations
data/scenarios.json   scenarios and which roles fit them
data/languages.json   languages and whether each one is launched
i18n/<code>.json      interface text per language
```

Add `?preview` to the address to see languages that are not launched yet.

Prueba is a practice tool, not professional or legal advice.
