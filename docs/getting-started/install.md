# Install

Install Prism on a computer that stays on at home. There are four ways to do it, and each takes a few minutes. They run the same Prism and get every release together, and you can [move from one to another](updating.md#moving-to-another-kind-of-install) later.

- If you have Docker, use the [one command](#one-command) below.
- If you already run Home Assistant, use the add-on (Option 3). You will not need a terminal or any certificates.
- If you want the database, the cache and the web server in containers of their own, or backups copied off-site, use Docker Compose with the pre-built image (Option 2).
- To change the code or build it yourself, clone it (Option 1).

When it is running, open **<http://localhost:3000>**. A fresh install opens the **setup wizard** (Welcome → Family → Household → Calendars → Look → Done), where you add each family member and choose their PIN. To look around with a made-up family first, put `PRISM_DEMO_SEED=true` in front of the install command, as in `PRISM_DEMO_SEED=true bash scripts/install.sh`. That skips the wizard, and every demo account uses the PIN `1234`.

---

## One command

Prism, its database and everything else it needs in one container. It works on a Raspberry Pi, a NAS or any amd64 or ARM64 computer with Docker.

```bash
docker run -d --name prism --restart unless-stopped \
  -p 3000:3000 -p 3443:443 -v prism-data:/data \
  ghcr.io/sandydargoport/prism:all-in-one
```

Open **<http://localhost:3000>**. The first start takes a few seconds longer because it creates the database.

- **Your data** is all in the `prism-data` volume (Docker's own storage area), so the container can be replaced without losing anything. Add `-v /path/to/folder:/data` in place of `-v prism-data:/data` to keep it in a folder you choose.
- **Backups** run every night at 3:00 and the last 7 days are kept. They are listed in **Settings > Backups & Data**, where you can download one to keep somewhere else.
- **https** is on port 3443, with a certificate Prism makes. Browsers show a warning for it, as explained under [The https:// address](#the-https-address).
- **To look around with a made-up family**, add `-e PRISM_DEMO_SEED=true` before the last line. It only works on a new install.

Settings go before the last line as `-e NAME=value`. `TZ` sets the time zone, as in `-e TZ=America/Chicago`, `BACKUP_HOUR` the hour of the nightly backup and `RETENTION_DAYS` how many days are kept. The keys for calendars and photos in [`.env.example`](https://github.com/sandydargoport/prism/blob/master/.env.example) work the same way. Leave out the database and Redis addresses and the three secrets, because Prism makes its own.

If you prefer a Compose file, save this as `docker-compose.yml` in an empty folder and run `docker compose up -d`:

```yaml
services:
  prism:
    image: ghcr.io/sandydargoport/prism:all-in-one
    container_name: prism
    restart: unless-stopped
    ports:
      - "3000:3000"
      - "3443:443"
    volumes:
      - prism-data:/data
volumes:
  prism-data:
    name: prism-data
```

---

## Option 1: Clone and build

### Clone and run

```bash
git clone https://github.com/sandydargoport/prism.git
cd prism
bash scripts/install.sh
```

!!! tip
    If you would like to run it as `./scripts/install.sh`, make it executable first with `chmod +x scripts/install.sh`.

---

## Option 2: Pull pre-built image

The image works on amd64 and ARM64, and Docker picks the right one for your machine on its own.

```bash
git clone --depth 1 https://github.com/sandydargoport/prism.git
cd prism
bash scripts/install.sh --prebuilt
```

You need git and Docker Compose 2.24 or newer (`docker compose version` shows yours). The folder holds the settings and the database setup that go with the image. The installer writes your passwords and keys to `.env`, downloads Prism and starts it.

`scripts/update.sh` and **Settings > About > Update now** then download each new release instead of building it. To stay on one version, add `PRISM_VERSION=1.37.0` to `.env`.

!!! note "Raspberry Pi"
    Prism has been tested on a Pi 4 with 4 GB of memory or more. The pre-built ARM64 image runs on it as is with nothing to compile.

### The https:// address

Options 1 and 2 also answer on `https://`, port `443`, through Nginx (a small web server in front of Prism). The installer makes the certificate it needs in `config/certs` and never replaces one that is already there. Browsers show a warning for it because it is self-signed.

The microphone, camera scanning, copy buttons and installing as an app only work over `https://`. For a certificate that every device trusts without a warning, follow [Using https at home](https.md).

If the installer stops with `address already in use` for port 80 or 443, another program on the computer has that port. Add free ones to `.env`, then run the installer again:

```bash
HTTP_PORT=8080
HTTPS_PORT=8443
```

Prism is then at `https://<server>:8443`. The plain `http://` address stays on port 3000.

If `prism-nginx` keeps restarting on an older install, run this in the prism folder:

```bash
bash scripts/make-certificate.sh
docker compose restart nginx
```

---

## Option 3: Home Assistant add-on

If you already run Home Assistant (OS or Supervised), Prism installs as an add-on, and you do not have to deal with Docker Compose, Nginx or certificates.

1. Go to **Settings > Add-ons > Add-on store**.
2. Open the **⋮** menu in the top right and choose **Repositories**.
3. Paste `https://github.com/sandydargoport/prism` and click **Add**.
4. Find **Prism** in the store and click **Install**.
5. On the **Info** tab, click **Start**. The add-on panel then links to the web UI on port 3000.

By default the add-on runs its own Postgres and Redis inside its container (`bundled_db: true`) and keeps everything under Home Assistant's `/data` volume, so add-on updates and Home Assistant snapshots keep your family's history. To use a Postgres you already have, set `bundled_db: false` and fill in `database_url`.

!!! note "Add-ons are not HACS"
    HACS (the Home Assistant Community Store) only carries integrations, dashboard cards and themes, so Prism does not appear there. Install it by adding the repository as shown above.

Every add-on option, the layout of `/data` and add-on troubleshooting are in [`ha-app/README.md`](https://github.com/sandydargoport/prism/blob/master/ha-app/README.md). If your add-on is only reachable on your home network and you want Google Calendar, follow [Google Calendar without a public URL](../features/CALENDAR.md#google-calendar-without-a-public-url-oauth-playground).

---

## First login

Open **<http://localhost:3000>**. On a fresh install this takes you to the **setup wizard**, where you add your family members and set a 4- or 6-digit PIN for each one. There is no default PIN to log in with because you choose every PIN here. The optional demo family is the only case with preset PINs, and it uses `1234` for everyone.

The next step is [first-time setup](first-time-setup.md).

## Troubleshooting

### Photo or avatar uploads return a 500

The app container runs as uid `1001` (the user ID inside the container). If the
`data/` folder mounted into it belongs to a different user, the app cannot save
photos or avatars, and uploads fail with a 500 (`docker logs prism-app` shows
`EACCES … mkdir '/app/data/...'`). The installer sets the owner for you. If you
made the folder yourself, fix it with:

```bash
docker run --rm -v "$PWD/data":/d alpine chown -R 1001:1001 /d
```

You do not need to restart the container, because the permissions are checked each time a file is written.

### Settings cannot create or delete a backup

Docker Compose installs from before 1.40.1 kept the app out of the `backups/` folder. The nightly backup was not affected. `scripts/update.sh` fixes it, or run this in the prism folder:

```bash
bash scripts/share-backups-folder.sh
```

The folder still belongs to you. Prism only gets permission to write there.

### Locked out: forgot a PIN

Each member picks their own 4- or 6-digit PIN in the setup wizard or under
**Settings > Security**. Someone who forgets their PIN can be locked out. You
can reset it from the server with the recovery script:

```bash
# List family members:
docker compose exec app node scripts/reset-pin.js --list

# Reset a member's PIN (must match that member's own PIN length):
docker compose exec app node scripts/reset-pin.js "Jordan" 1234
```

With the one-command install:

```bash
docker exec prism prism reset-pin --list
docker exec prism prism reset-pin "Jordan" 1234
```

The script stores the new PIN the same way the app does and changes only that
member. They can log in with the new PIN straight away without a restart.
