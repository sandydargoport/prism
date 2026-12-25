# Prism in a browser tab

A copy of Prism a visitor can try with nothing installed and no server behind it. It is the real app: the same pages and the same `/api` code, running inside the visitor's own browser with a made-up family.

    npm ci
    npm run demo:build           # builds Prism for the demo's address, then writes browser-demo/out
    npm run demo:test            # opens it in Chromium and uses it
    npm run demo:test firefox    # or webkit, which runs at iPhone size

`browser-demo/out` is plain files. The Docs workflow (`.github/workflows/docs.yml`) tests it in all three browsers and publishes it with the docs, at `/prism/demo/`.

## How it works

- `worker.ts` is a service worker, a script the browser runs in the background for a site. It answers every request the pages make.
- `/api` requests go to Prism's own route handlers. Their database is [PGlite](https://github.com/electric-sql/pglite), which is Postgres compiled to run in a browser, filled by the repository's own schema, migrations and `seed.ts`. `build.mjs` makes the empty database ahead of time, which keeps the memory a phone needs down.
- `household.ts` adds a full day for the made-up family and signs in as Alex. Everyone's PIN is 1234.
- `shims/` stands in for what a browser has no version of: Redis, Next's request helpers and Node's crypto.
- Prism is built with `DEMO_BASE_PATH=/prism/demo`. Its pages still ask for some addresses from the root, such as `/api/chores`; the worker answers those too, and `bridge.js` corrects whole-page moves.
- Page loads are counted by the docs site's visit counter, without cookies. The test never loads it.
- Nothing under `src/` knows about the demo.

## Limits

- Changes stay in the visitor's browser and disappear when the browser puts the worker to sleep, soon after the last demo tab closes.
- Google, iCloud, Microsoft and the other connections do nothing here. Weather is made up.
- The first visit downloads about 14 MB.
- Maps ask tiles.openfreemap.org for their streets, as Prism itself does.
- It lives at the one path it was built for. To move it, change `DEMO_BASE_PATH` in the `demo:build` script and `BASE` in `build.mjs` and `demo.test.mjs`.
- A browser with service workers turned off, such as a private window in Firefox, cannot run it and says so.
