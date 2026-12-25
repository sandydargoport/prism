# Maintaining Prism

How Prism is run day to day: sorting issues, reviewing changes and making releases. Prism is in active development, and this page is for anyone who wants to help run it. If you had to ask how something works, add the answer here.

For writing code, see [CONTRIBUTING.md](CONTRIBUTING.md).

## What does not change

- **Prism is free** for families to run at home. The [license](LICENSE) allows noncommercial use only.
- **A home's data stays in that home.** Prism sends one weekly anonymous check-in, described in [Telemetry](docs/features/TELEMETRY.md), and one switch turns it off.
- **The wall screen comes first.** It has to be easy for the person in the house who did not set it up. A simple screen with settings one level down is better than a powerful screen that needs explaining.
- **An update never costs a home its data.** Upgrades work from old versions, and nobody has to edit the database by hand.

A change that breaks one of these needs a discussion first.

## A normal week

1. Answer whatever has the [`needs-reply`](https://github.com/sandydargoport/prism/issues?q=is%3Aopen+label%3Aneeds-reply) label.
2. Give each new issue a priority.
3. Review open pull requests, oldest first.
4. Look at the Dependabot pull requests that did not merge on their own.
5. On Monday, check that [Test Fresh Install](https://github.com/sandydargoport/prism/actions/workflows/test-install.yml) passed. If it failed, new homes may be unable to install Prism, so it goes ahead of everything else.

## Issues

| Label | Meaning |
| --- | --- |
| `P1` | Do next |
| `P2` | After the P1 queue |
| `P3` | Backlog, not scheduled |
| `P4` | Parked, not planned |
| `good first issue` | Small, clear, and needs little knowledge of Prism |
| `needs-reply` | Someone outside the project is waiting. Added and removed automatically |

`bash scripts/next.sh` prints the queue in order, and lists open issues nobody has ranked.

- **Something broken for many homes is P1:** installing, updating, signing in, losing data, or a blank wall screen.
- **A feature request starts at P3** unless several people ask for it.
- **One pull request closes one whole issue.** Split a big issue into smaller ones before the work starts.
- Issues with no activity for 90 days are marked stale, then closed 14 days later. `P1`, `P2`, `P3`, `bug` and `enhancement` are never closed this way.
- Tell a reporter about a fix after the release that contains it, so they can try it.

## Reviewing a pull request

Changes reach `master` only through a pull request, and the required checks have to pass. They cover types, unit tests, database upgrades, browser tests, screenshots, the contributor agreement, and passwords or keys left in the code. The checks cannot judge these, so look for them yourself:

- [ ] It does what the issue asked, and no more.
- [ ] A fix or feature has a test that fails without the change.
- [ ] You tried it, or looked at a screenshot, if it changes what people see.
- [ ] The in-app Help and the matching page in `docs/` changed with it.
- [ ] No real names, addresses, network details or photos, in the code or in the text around it.
- [ ] A database change adds a migration and leaves existing data alone.
- [ ] Anything that fetches an address a user typed goes through `src/lib/utils/safeFetch.ts`.
- [ ] A new API route has the right sign-in level ([API auth levels](docs/api-auth-levels.md)).

**Read a change from outside before you run it.** Try it with a separate copy of Prism and made-up data, never on the one your household uses.

If a contribution is close but not finished, ask for the change or add a commit to their branch. Keep their name on the work.

Nobody can approve their own pull request on GitHub. Do not turn on required approvals: the owner's own changes could not merge.

## Dependencies

- Minor and patch updates from Dependabot merge on their own once the checks pass. Major versions, and any update to Next.js, React or Drizzle, wait for a person.
- No npm version less than 14 days old is merged. That gives others time to notice a bad release. Repo hygiene enforces it, and lets a checked security fix through.
- The `age-gate-override` label skips the 14 days. Use it only after reading what changed in the package.

## Making a release

Release when there is something worth having. A fix for a broken install or lost data should not wait for other work.

You need Node 24 and the `gh` command line tool. In these steps, replace `1.38.0` with the new version.

1. Check that `docs/CHANGELOG.md` describes every change under **Unreleased**, in words a family would understand.
2. Prepare the version. This updates the version numbers and the changelog:

    ```bash
    git checkout master && git pull
    git checkout -b chore/release-1.38.0
    bash scripts/release.sh 1.38.0
    git add -A && git commit -m "chore(release): 1.38.0"
    git push -u origin chore/release-1.38.0
    gh pr create --base master --title "chore(release): 1.38.0"
    ```

3. Tag that commit **before** merging. Home Assistant offers the new version as soon as `master` names it, so its images have to exist first:

    ```bash
    git tag -a v1.38.0 -m "Release 1.38.0"
    git push origin v1.38.0
    ```

4. Wait for **Release HA addon** to finish. Type-check & lint fails until then, so run the failed job again, and merge with a merge commit once everything is green.
5. Publish the release. `scripts/release.sh` prints the exact command.
6. Wait for **Build & Publish Docker Image**. **The release is not finished until it is green.** Then check that the new version downloads:

    ```bash
    docker pull ghcr.io/sandydargoport/prism:1.38.0
    ```

**If a release has no Docker image,** open Actions, choose **Build & Publish Docker Image**, then **Run workflow**, and enter the version. Tick **latest** only for the newest release.

**If a release is bad,** fix it and release the next patch version. Do not move or reuse a tag, because homes may already have it.

## Layouts and themes from the community

People submit these from inside Prism, which opens an issue. A workflow checks the submission and opens a pull request. Look at the result for anything unsuitable, then merge it. It appears in every home's gallery without a release.

## Security reports

Reports arrive privately under the repository's **Security** tab. [SECURITY.md](SECURITY.md) promises an answer within 48 hours. Keep the details out of issues, pull requests and commit messages until a release with the fix is out.

## Personal data

Prism holds a family's names, calendar and photos, so examples are always made up. Use the names in [CONTRIBUTING.md](CONTRIBUTING.md#test-data-and-examples).

If real data is published by mistake:

1. Do not describe the value anywhere public, including in the fix.
2. Take it out everywhere it appears. Editing an issue or pull request is not enough, because GitHub keeps the old text: open the **edited** menu and delete that version.
3. Treat it as seen. Copies of the project may already have it, so change any password or key.

## Who can do what

| Job | What it needs |
| --- | --- |
| Sort issues, review, merge, tag, release | Collaborator access to this repository |
| Change repository settings, required checks and secrets | The repository owner |
| Docker and Home Assistant images | Published by GitHub Actions under the owner's account |
| Documentation site | Published by GitHub Actions from `master` |
| Install counter ([collector](collector/README.md)) | The owner's Cloudflare account |

### Good to know as the team grows

- **Collaborators can merge.** Prism is in a personal GitHub account, which has one kind of collaborator. Narrower roles, such as only sorting issues, need a GitHub organization.
- **Homes download from `ghcr.io/sandydargoport/prism`.** That address has to keep working, whatever else changes.
- **The install counter also tells homes about new versions.** Prism works without it, but the "update available" line stops.
- **The `needs-reply` label** only recognizes the repository owner. A reply from anyone else adds the label, so remove it by hand.

## Becoming a maintainer

More hands mean more gets built. Nobody has to take on all of this: looking after one area, such as calendars, translations or Home Assistant, helps a lot.

1. **Contribute.** Fix a few issues, or help people in the issues and discussions.
2. **Look after an area.** Sort its issues and review its pull requests. A maintainer still merges.
3. **Merge and release.** After a couple of months of that, you get collaborator access. Make your first release together with another maintainer.

Interested? Say so in a [discussion](https://github.com/sandydargoport/prism/discussions).
