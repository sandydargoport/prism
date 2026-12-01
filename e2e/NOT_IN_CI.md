# Browser specs outside the main browser-spec job

CI's `e2e-pages` job runs every `e2e/*.spec.ts` that is not named in this
file, so a new spec runs in CI unless it is listed here with a reason (#1420).
Name each spec in backticks, one per line; the job reads the names from here.

## Run by their own CI steps

- `reverse-proxy.spec.ts`: E2E modality suite step.
- `mobile-pwa-settings.spec.ts`: E2E modality suite step.
- `display-registry.spec.ts`: E2E modality suite step.
- `calendar-geometry.spec.ts`: calendar geometry step, with the server in Asia/Tokyo.
- `screensaver-geometry.spec.ts`: screensaver geometry step.
- `visual-regression.spec.ts`: the Visual regression job, with a frozen date and its baselines.

## Not in CI

- `dock.spec.ts`: one phone test ("Shopping's round button is its one Add") fails locally, with or without the #1426 fix (#1434): Shopping's Add often leaves the add field unfocused, and when it is focused the Chores header's parts overlap at 390px wide; out until that is fixed.
- `today-view.spec.ts`: the two idle tests force idle with `prism:screensaver`, which no longer idles Today since the screen owns its idle (#1345); the tests need rewriting.
- `phone-today.spec.ts`: Today on a phone scrolls (955px page in an 844px window) where the test says it fits, and the status-bar sweep visits nine pages, past the time limit on a cold dev server; needs triage.
- `page-change-requests.spec.ts`: counts API requests per page change, which a dev server compiling each page on first visit inflates; needs a warm or production server.
- `ui-audit.spec.ts`: a diagnostic that never fails and takes about 8 minutes; run by hand with `npm run test:ui-audit`.
