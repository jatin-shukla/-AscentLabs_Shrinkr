# Shrinkr — Desk

An Ascent Labs Level 2 · Task 4 project. A blue-and-green link dashboard with activity cards.

## Preview

![Desktop preview of the local app](assets/screenshot.jpg)

This screenshot was captured from the running local app. It is not a public deployment.

## What it does

- Accept an absolute HTTP or HTTPS destination and generate a unique short code.
- Optionally choose a custom code of 3–24 letters, numbers, hyphens or underscores.
- Redirect a public short URL to the saved destination using HTTP 302.
- Count GET visits on the server and show the created links and click totals.
- Reject invalid URLs and duplicate custom codes with helpful messages.
- Persist link mappings on disk locally; use PostgreSQL for durable deployed storage.
- Copy short links, refresh counts and keep browser-specific collection history.

## Run in VS Code

Install Node.js (22 or newer recommended). Extract the ZIP and open this folder in VS Code. Run:

```bash
npm ci
npm start
```

Open http://localhost:5700. No database or secrets are needed for local development. Links are stored automatically in `data/links.json` (ignored by Git). Stop the server with Ctrl+C.

```bash
npm test
```

Five automated HTTP integration tests passed during development, including redirects, click counting, persistence, validation and collision handling.

## How the code works

- `index.js`: Express app, HTTP endpoints, static frontend, and error handling.
- `validation.mjs`: URL validation, normalized custom codes and cryptographic random code generation.
- `store.mjs`: local JSON file store and optional PostgreSQL store.
- `public/`: HTML, CSS and JavaScript frontend using fetch with async/await.
- `tests/`: integration tests running a real local Express server.

| Route | Purpose |
| --- | --- |
| GET / | Dashboard |
| GET /api/links | List links owned by this browser |
| POST /api/links | Create a new link (JSON: url, optional customCode) |
| GET /s/:code | Count the visit and return a 302 redirect |
| GET /healthz | Check storage connectivity |

A short code maps to one destination. Generated codes use secure randomness, with collisions retried; a requested custom code that is taken returns 409. PostgreSQL uses a primary key and an atomic update for clicks. The local file is updated with an atomic rename; use one Node process with local storage, not multiple servers. A cookie identifies the browser's collection, but short URLs are public. Private windows and other devices can visit short URLs but will have separate lists.

## Sample output

In a fresh local instance, enter `https://example.com/` and custom code `study-notes`. The app returns:

```text
http://localhost:5700/s/study-notes
Clicks: 0
```

Open the short link in another tab or a private window and refresh the collection. Expected: the browser redirects to https://example.com/ and the click count becomes 1. Invalid URLs and an already-used custom code return clear errors. HEAD requests do not count as clicks.

## Deploy (Vercel + PostgreSQL)

A static host alone cannot run the Express backend. Vercel's Express deployment with a durable PostgreSQL database is one possible setup.

1. Create a public GitHub repository and push this folder's source (see SUBMISSION.md).
2. Create your own PostgreSQL database, for example in Neon. Copy its connection string (use the provider's pooled connection string with SSL).
3. In Vercel, import the GitHub repository. The Express application exports its app from `index.js` for Vercel; select Express if needed. Keep the default install/build configuration (no frontend build step).
4. In Project Settings → Environment Variables, add `DATABASE_URL` with the connection string. Do **not** commit the real value or a real .env file. The database user must be allowed to create the table/index. Choose a separate database for each deployed variant.
5. Deploy the project, visit `https://YOUR-SITE.vercel.app/healthz` and expect `{"status":"ok"}`.
6. Create a new link on the deployed dashboard. Open the full public short link in a private window, then on your phone. Refresh the dashboard and verify the click count and persistence after another deployment.

Official setup references:
- https://vercel.com/docs/frameworks/backend/express
- https://neon.com/docs/connect/connect-from-any-app

The local storage backend and HTTP routes were tested. The external PostgreSQL/Vercel configuration requires your own database and has not been live-tested. Local storage is intentionally not used on Vercel, because its function filesystem is not durable. Hosting and database free tiers have limits; check your account's plans before deploying.

## Notes

There is a 100-link limit per browser. The cookie is a lightweight collection identifier, not a login. A shortener is a public redirect service: do not create malicious links or use it for sensitive destinations. For a large public production service, add abuse monitoring, stronger rate limits and moderation.

## Submission

See [SUBMISSION.md](SUBMISSION.md) for GitHub steps, the deployment checklist, reflection prompts and a LinkedIn draft. The alternate design uses the same project logic with a distinct interface; describe your actual work and AI assistance accurately.
