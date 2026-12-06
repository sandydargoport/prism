# Contributing to Prism

## Getting Started

1. Fork the repository and clone your fork
2. Copy `.env.example` to `.env` and configure your environment
3. Run `docker-compose up -d` to start all services
4. Run `npm install` for local development

## Development Workflow

1. Create a feature branch from `master`
2. Make your changes following the conventions below
3. Run the quality checks (see below)
4. Submit a pull request

**Not sure what to work on?** Open issues are ranked with `P1`, `P2` and `P3` labels: [P1 is what's next](https://github.com/sandydargoport/prism/issues?q=is%3Aissue+is%3Aopen+label%3AP1). Internal planning, the untracked backlog, and the engineering-reference docs are all indexed in [`docs/planning.md`](docs/planning.md).

## Quality Standards

All pull requests must meet the following Lighthouse score thresholds:

| Category | Dashboard (`/`) | Subpages |
|---|---|---|
| Performance | Monitored* | 85% |
| Accessibility | 90% | 95% |
| Best Practices | 90% | 95% |
| SEO | 90% | 95% |

*\*Dashboard performance is monitored but not gated. The dashboard loads 8+ real-time data sources on mount and Next.js framework hydration adds ~650ms TBT — this is structural to the architecture. PRs should not regress performance below 65%. Target is 75+.*

**PRs that degrade any category by more than 5 points from the current baseline will not be merged.**

### Running Lighthouse

```bash
# Build and start the app
docker-compose up -d

# Run Lighthouse via Chrome DevTools or CLI
npx lighthouse http://localhost:3000 --output=json --output=html
```

### Other Checks

```bash
# TypeScript type checking
npx tsc --noEmit

# Linting
npx next lint

# Unit tests
npx jest

# E2E tests: against a production build, so build first
npm run build
npx playwright test
```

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
- **Styling**: Tailwind CSS only — no inline styles or CSS modules
- **Components**: Keep under 250 lines; extract hooks or sub-components if larger
- **API Routes**: Use `withAuth` middleware, add Redis cache invalidation on mutations
- **Accessibility**: All interactive elements need accessible names; maintain WCAG 2.1 AA contrast ratios
- **Touch targets**: Minimum 44px (Apple HIG)

## Test data and examples

Prism is a family dashboard, so almost every fixture, screenshot and doc example
is shaped like a real household. Use the standing cast rather than inventing new
names, and never use a real person, address, school or network:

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
something, describe it rather than quoting it.

Screenshots in `docs/demos/` are generated by CI from a seeded database
(`.github/workflows/refresh-screenshots.yml`). Do not commit screenshots taken
by hand; `scripts/capture-screenshots.ts` refuses to run without
`E2E_HAS_TEST_DB=1` for that reason.

## Commit Messages

Write descriptive commit messages that explain the "why" rather than the "what".

Sign off your commits with `git commit -s`. The `Signed-off-by:` line
certifies the [Developer Certificate of Origin](https://developercertificate.org/)
— that you wrote the change or otherwise have the right to submit it under the
project's license.

## Licensing of Contributions

By submitting a contribution (pull request, patch, or commit) to Prism, you
agree that:

- Your contribution is licensed under the **PolyForm Noncommercial License
  1.0.0**, together with Prism's **Hosting Exception** — the same terms as
  Prism itself — so it stays free for families to self-host, including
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
sustain the project — without ever removing the free noncommercial edition. For
code and documentation contributions, we also ask you to sign the
[Contributor License Agreement](CLA.md), which records this grant.
