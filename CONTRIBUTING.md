# Contributing to Prism

## Getting Started

You need Node 24, git and Docker.

1. Fork the repository and clone your fork.
2. Run `npm ci`.
3. Run `bash scripts/install.sh` to build and start Prism at <http://localhost:3000>. To load a made-up family, run `PRISM_DEMO_SEED=true bash scripts/install.sh` on a new install. If you already run Prism on this computer, use another one: a second copy uses the same ports and container names.

**Not sure what to work on?** Try a [good first issue](https://github.com/sandydargoport/prism/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). To take one, comment `/assign` on it, and `/unassign` gives it back. You can hold one at a time. After 14 days with no pull request a bot asks whether you are still on it, and it frees the issue a week later. Open issues are ranked `P1` (do next) to `P4` (parked). For anything big, comment on the issue before you start, so you do not build something that will not be merged.

Prism is a volunteer project and doesn't pay for contributions. Work offered with a price or payment terms won't be merged. Please don't post payment details in issues or pull requests.

Want to help look after Prism? See [MAINTAINING.md](MAINTAINING.md#becoming-a-maintainer).

## Development Workflow

1. Create a branch from `master`.
2. Make your change, with [a test](#every-fix-and-feature-comes-with-its-test) that fails without it.
3. If people will notice the change, update the in-app Help (`src/app/help/sections/`) and the matching page in `docs/`.
4. Commit it, then run `bash scripts/check-before-push.sh`. It checks types, lint and the related unit tests.
5. Open a pull request. One pull request closes one issue.

## Checks

GitHub runs these on every pull request, and the required ones must pass. You do not need to run them all yourself.

| Check | Run it yourself |
|---|---|
| Types | `npx tsc --noEmit` |
| Lint | `npm run lint` |
| Unit tests | `npx jest` |
| Database upgrades | `npm run test:migration-replay` |
| Browser tests and screenshots | `npm run build`, then `npx playwright test` |

New npm packages, and new versions of existing ones, must be at least 14 days old.

### Browser tests

E2E specs that seed or reset data need a test database and Redis, named
explicitly: `DATABASE_URL` and `REDIS_URL`, or `E2E_DB_CONTAINER` and
`E2E_REDIS_CONTAINER` for containers to `docker exec` into. There is no default,
so a run cannot reach the database of a Prism install on the same machine.
The test server runs on `E2E_PORT` (default 3000). A server already running
there is reused only with `E2E_REUSE_SERVER=1`; otherwise Playwright stops, so
a run never drives an install that holds the port.

Playwright runs `next start` on the last build, so rebuild after changing the
code. `E2E_SERVER=dev` runs the webpack dev server instead, which picks up
edits but compiles each page the first time a test opens it and holds about
4 GB over a full run. With the dev server on CI, Playwright first opens the
sign-in page, the dashboard, Calendar and Settings once, so no test waits on
their compile; `E2E_WARM_UP=1` does the same locally, `E2E_WARM_UP=0` skips it.

### Every fix and feature comes with its test

A `fix:` or `feat:` pull request includes a test that fails if the change is
reverted, so the behaviour cannot quietly come undone later. Check it bites:
run it once against the code before your change and watch it fail.

- Logic and API behaviour: a jest test.
- Layout, sizing and scrolling: a Playwright spec that measures the page
  (`getBoundingClientRect`), since jest cannot see layout.
- Genuinely nothing testable (copy, a config value): say so in one line in the
  PR body, `No regression test: <why>`.

The **Regression test** check enforces this. Dependency bumps are exempt, and
so is a `refactor:` that keeps behaviour the same: the existing tests are its
guard. A refactor that changes what users see is a `fix:` and needs its test.

## Code Conventions

- **TypeScript**: Strict mode, no `any` unless unavoidable
- **Styling**: Tailwind CSS only, no inline styles or CSS modules
- **Components**: Keep under 250 lines; extract hooks or sub-components if larger
- **API Routes**: Use `withAuth` middleware, add Redis cache invalidation on mutations
- **Accessibility**: All interactive elements need accessible names; maintain WCAG 2.1 AA contrast ratios
- **Touch targets**: Minimum 44px (Apple HIG)

## Test data and examples

Prism is a family dashboard, so almost every fixture, screenshot and doc example
is shaped like a real household. Use the names below, do not invent
new ones, and never use a real person, address, school or network:

| Kind | Use |
| --- | --- |
| Adults | Alex, Jordan |
| Children | Emma, Sophie |
| Surname | Parker |
| Emails | `name@example.com` (RFC 2606, reserved for documentation) |
| Phone numbers | `(555) 01xx` (reserved for fiction) |
| Address / city | Springfield, IL |
| Coordinates | A national park or city centre, never a residential precision |
| Hostnames | `prism.local`, `homeassistant.local`, `your-domain.com` |
| Private IPs | `192.168.x.x` with the octets masked, outside `src/` |

Two reasons this is a rule and not a preference. A name that reads as a person
is indistinguishable from a real one to any scanner, so the cast is effectively
an allowlist: an unfamiliar name stands out during review. And screenshots are
published to the docs site, where no scanner can read a pixel at all, so the
only control is that the data behind them was never real.

The same goes for anything you write around the code. A pull request body, an
issue comment and a commit message are as public as the diff, and a commit
message cannot be edited once it is pushed. Do not paste real addresses, real
network addresses, log excerpts from a live instance, or another person's email
into any of them, including your own. If a real value is needed to explain
something, describe it and leave the value out.

Screenshots in `docs/demos/`, and the front page's clips in
`docs/demos/front/`, are generated by CI from a seeded database
(`.github/workflows/refresh-screenshots.yml`). Do not commit ones taken by
hand; `scripts/capture-screenshots.ts` and `scripts/capture-front-page.ts`
refuse to run without `E2E_HAS_TEST_DB=1` for that reason.

## Commit Messages

Start with the kind of change and the area, as in `fix(calendar): all-day events stay on their day`. Common kinds are `feat`, `fix`, `docs`, `refactor`, `test`, `ci` and `chore`. Say why the change was needed.

Sign off your commits with `git commit -s`. The `Signed-off-by:` line
follows the [Developer Certificate of Origin](https://developercertificate.org/)
and says that you wrote the change, or otherwise have the right to submit it
under the project's license.

## Licensing of Contributions

By submitting a contribution (pull request, patch, or commit) to Prism, you
agree that:

- Your contribution is licensed under the **PolyForm Noncommercial License
  1.0.0**, together with Prism's **Hosting Exception**. Those are the same terms as
  Prism itself, so it stays free for families to self-host, including
  one-click deployment on managed hosting platforms for personal, noncommercial
  use.
- You have the right to license your contribution under those terms.
- Consistent with Prism's [`LICENSE`](LICENSE), **all commercial rights in the
  software, including in your contribution, are reserved to the project
  maintainer.** No third party may sell, sublicense, rebrand, or otherwise
  commercialize Prism or your contribution, and the maintainer retains the
  right to offer Prism under additional or commercial terms in the future.

This keeps Prism free for families forever and permits managed hosting for
personal, noncommercial use, while preserving the maintainer's ability to
sustain the project, without ever removing the free noncommercial edition. For
code and documentation contributions, we also ask you to sign the
[Contributor License Agreement](CLA.md), which records this grant.
