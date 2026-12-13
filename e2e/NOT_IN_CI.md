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

Only the diagnostic below. A test that cannot pass yet is marked `test.fixme`
with an issue number inside a spec that runs; a whole file is never kept out
for a few of its tests (#1521). A jest test holds this list to the one name.

- `ui-audit.spec.ts`: a diagnostic that never fails and takes about 8 minutes; run by hand with `npm run test:ui-audit`.
