# Updating

Updating Prism to the latest release keeps all of your family's data.

## From Settings (one click)

**Settings > About > Update now** updates Prism without opening a terminal. It needs a one-time setup on the computer Prism runs on, which must be Linux with systemd (most servers and a Raspberry Pi are):

```bash
cd prism
sudo ./scripts/install-updater.sh
```

This installs a small watcher on that computer. When a parent taps **Update now**, Prism writes an empty request file to `data/update/`; the watcher sees it and runs `scripts/update.sh` as the owner of the prism folder. Prism itself gets no access to Docker or the computer: the most it can do is ask for the official update to run. Prism goes offline for a few minutes while it rebuilds, then the page offers **Reload**. The output of the last update is in `data/update/last.log`.

To remove the watcher: `sudo ./scripts/install-updater.sh --uninstall`.

On Docker Desktop (Mac or Windows) or a NAS without systemd, the card shows the command below instead.

## From a terminal

```bash
cd prism
./scripts/update.sh
```

It pulls the latest code, then rebuilds and restarts the containers. An install made with `--prebuilt` downloads the new image instead of building it.

Your database, settings and uploaded files live in Docker volumes, so a rebuild keeps them. Database migrations (the changes a new version makes to the database) run on their own when the container starts, so you never need to run `drizzle-kit push` by hand.

## Home Assistant

The add-on updates in Home Assistant: **Settings > Add-ons > Prism > Update**. Turn on **Auto update** on that page to keep it current on its own.

## Trying a feature branch

Some features are built on a separate branch before they are merged into master. To try one, check out its branch:

```bash
cd prism
git fetch origin
git checkout feature/branch-name
docker compose up -d --build
```

To go back to the stable release, switch back to master:

```bash
git checkout master
docker compose up -d --build
```

Switching branches rebuilds the app and keeps your data. A feature branch may still have rough edges, so use one at your own risk.

## Major version notes

The [changelog](../CHANGELOG.md) has the notes for every major version. Anything you should know before upgrading is at the top of that release's entry.
