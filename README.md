<p align="center">
  <a href="https://sandydargoport.github.io/prism/"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/hero-dark.svg">
    <img src="docs/assets/readme/hero-light.svg" width="900" alt="Chaos in. Clarity out. A tangle of family plans goes into a prism and comes out as one color per person.">
  </picture></a>
</p>

<h1 align="center">Prism</h1>

<p align="center"><b>Your family's day on the wall.</b><br>
A free self-hosted wall calendar and dashboard for your family's calendars, chores, meals and shopping. No subscription and no account. It runs on a computer in your house and works with the Google and iCloud calendars you already use.</p>

<p align="center">
  <a href="https://sandydargoport.github.io/prism/"><img src="docs/assets/readme/button-website.svg" width="270" alt="See the website"></a>
  <a href="https://sandydargoport.github.io/prism/demo/"><img src="docs/assets/readme/button-demo.svg" width="270" alt="Try it in a browser"></a>
</p>

<p align="center">
  <a href="https://sandydargoport.github.io/prism/getting-started/install/">Install</a> ·
  <a href="https://sandydargoport.github.io/prism/screenshots/">Screenshots</a> ·
  <a href="https://sandydargoport.github.io/prism/CHANGELOG/">Changelog</a> ·
  <a href="https://github.com/sandydargoport/prism/discussions">Discussions</a>
</p>

<p align="center">
  <a href="https://github.com/sandydargoport/prism/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/sandydargoport/prism?style=flat-square&color=ffb224"></a>
  <a href="https://github.com/sandydargoport/prism/releases"><img alt="Release" src="https://img.shields.io/github/v/release/sandydargoport/prism?style=flat-square&color=1fc793"></a>
  <a href="#home-assistant-add-on"><img alt="Home Assistant add-on" src="https://img.shields.io/badge/Home_Assistant-add--on-5b9bff?style=flat-square&logo=homeassistant&logoColor=white"></a>
  <a href="https://github.com/sandydargoport/prism/pkgs/container/prism"><img alt="Docker amd64 and arm64" src="https://img.shields.io/badge/docker-amd64_%7C_arm64-ff6fb5?style=flat-square&logo=docker&logoColor=white"></a>
  <a href="LICENSE"><img alt="License: PolyForm Noncommercial" src="https://img.shields.io/badge/license-PolyForm_NC_1.0-ff7d68?style=flat-square"></a>
</p>

<p align="center"><sub>Wall, tablet and phone · Raspberry Pi 4 or newer · English and German · PIN sign-in with no accounts · one anonymous update check you can switch off</sub></p>

## One day, five people

Tap **Split** and one crowded day becomes a column for each person in their own color.

<p align="center">
  <a href="https://sandydargoport.github.io/prism/"><img src="docs/demos/front/split.jpg" width="900" alt="One day in Prism's calendar split into five columns: the family, Alex, Jordan, Emma and Sophie, each in their own color"></a>
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/readme/emma.svg" alt="Emma">
      <p>empties the dishwasher, taps it done on the wall and gets points toward her allowance.</p>
      <a href="https://sandydargoport.github.io/prism/#emma"><img src="docs/demos/front/chores.jpg" alt="The Chores page with each person's chores in a list of their own"></a>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/readme/alex.svg" alt="Alex">
      <p>picks spaghetti for dinner and sends its ingredients to the grocery list.</p>
      <a href="https://sandydargoport.github.io/prism/#alex"><img src="docs/demos/front/recipe.jpg" alt="A spaghetti recipe with a button that adds its ingredients to a shopping list"></a>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/readme/sophie.svg" alt="Sophie">
      <p>doesn't read the whole calendar. She looks for yellow.</p>
      <a href="https://sandydargoport.github.io/prism/#sophie"><img src="docs/demos/front/sophie.jpg" alt="The week in Prism's calendar with one color per person"></a>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/readme/jordan.svg" alt="Jordan">
      <p>checks off the last thing at the hardware store and gets a very small parade.</p>
      <a href="https://sandydargoport.github.io/prism/#jordan"><img src="docs/demos/front/cart.jpg" alt="A finished shopping list: a small cart rolls past with confetti"></a>
    </td>
  </tr>
</table>

<p align="center"><sub>The family is made up. Tap a picture to see it move on the <a href="https://sandydargoport.github.io/prism/">website</a>.</sub></p>

## On the wall and in your pocket

<table>
  <tr>
    <td width="78%" valign="top"><a href="https://sandydargoport.github.io/prism/#everyone"><img src="docs/demos/front/wall.jpg" alt="Prism on a wall display: the family's day in five colored columns, tonight's dinner and the kids' points"></a></td>
    <td width="22%" valign="top"><img src="docs/demos/front/phone.jpg" alt="The same calendar on a phone as a list of what is coming up"></td>
  </tr>
</table>

A screen in the kitchen shows what is on today and turns into a photo frame when nobody is using it. Everyone in the house can install the app on their phone and get the same calendar, chores and lists.

## What it replaces

| Instead of | Prism gives you |
|---|---|
| A paid wall-calendar subscription | Google, iCloud and iCal calendars on a screen you already own |
| A chore chart app | Chores and reminders with points that add up to goals |
| A shopping list app | Shared lists grouped by category, a barcode scanner and a push to your Kroger-family store cart |
| A digital photo frame | Your OneDrive or uploaded photos behind the day and a photo slideshow when idle |

## Quick start

Each of these gets every release, so pick the one that suits you.

<details id="home-assistant-add-on">
<summary><b>Home Assistant add-on</b> (no terminal)</summary>

In Home Assistant, go to **Settings → Add-ons → Add-on store**, open the **⋮** menu in the top right, choose **Repositories** and paste:

```
https://github.com/sandydargoport/prism
```

Find **Prism** in the store, click **Install**, then click **Start** on the Info tab. The add-on brings its own Postgres and Redis and keeps everything under Home Assistant's `/data`, so updates and snapshots keep your history. The add-on's options and troubleshooting are in [`ha-app/README.md`](ha-app/README.md).

</details>

<details open>
<summary><b>One command with Docker</b> (any computer, NAS or Raspberry Pi)</summary>

```bash
docker run -d --name prism --restart unless-stopped \
  -p 3000:3000 -p 3443:443 -v prism-data:/data \
  ghcr.io/sandydargoport/prism:all-in-one
```

This starts Prism with its database, nightly backups and https in one container. Your data stays in the `prism-data` volume when you [update](https://sandydargoport.github.io/prism/getting-started/updating/).

</details>

<details>
<summary><b>Docker Compose</b> (the database and web server in their own containers)</summary>

```bash
git clone --depth 1 https://github.com/sandydargoport/prism.git
cd prism
bash scripts/install.sh --prebuilt
```

This needs git and Docker Compose 2.24 or newer. It downloads the published image, so nothing is compiled on your machine.

</details>

<details>
<summary><b>Build it yourself</b></summary>

```bash
git clone https://github.com/sandydargoport/prism.git
cd prism
bash scripts/install.sh
```

</details>

Then open **<http://localhost:3000>** (on Home Assistant, use the port 3000 link in the add-on panel). The setup wizard walks you through adding your family, giving each person a PIN, adding a calendar and picking a look. If you would like to try it with a made-up family first, put `PRISM_DEMO_SEED=true` in front of the install command, as in `PRISM_DEMO_SEED=true bash scripts/install.sh`, or add `-e PRISM_DEMO_SEED=true` after `docker run`. It only works on a new install. Every demo account uses the PIN `1234`.

The [install guide](https://sandydargoport.github.io/prism/getting-started/install/) covers HTTPS, the Raspberry Pi and troubleshooting.

## Before you install

- **What does it cost?** Nothing. There is no paid tier and you never make an account.
- **What is the licence?** Prism is free for personal and non-commercial use under the [PolyForm Noncommercial 1.0.0](LICENSE) licence. You can run it, change it and share it; you cannot sell it or run it as a paid service.
- **Where does the data live?** It lives on your own machine in a Postgres database next to the app. You can export it from **Settings → Backup**.
- **What does it contact?** It talks to the services you switch on (calendars, photos, weather, grocery) and makes one anonymous update check a week that you can turn off. The [telemetry page](https://sandydargoport.github.io/prism/features/TELEMETRY/) lists exactly what that check sends.
- **What if the project stops?** Your install keeps working because it does not depend on any server of ours.
- **What screen do I need?** Anything with a web browser will do: a TV or monitor on the wall, a tablet or a phone.

## Documentation

- [Get started](https://sandydargoport.github.io/prism/getting-started/install/) covers installing, first-time setup and updating.
- The [user guide](https://sandydargoport.github.io/prism/HELP/) has a page for each feature: calendar, chores, shopping, recipes, photos and the phone app, among others.
- [Integrations](https://sandydargoport.github.io/prism/home-assistant/) explains Home Assistant, iCloud, Kroger and the voice API.
- The [changelog](https://sandydargoport.github.io/prism/CHANGELOG/) lists every release.

## Behind the project

Prism started as one family's wall display. It connects to the calendars and apps the family already used and costs nothing per month.

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to start. Ideas and questions go to [Discussions](https://github.com/sandydargoport/prism/discussions). Security problems are covered in [SECURITY.md](SECURITY.md).

<sub>[![Test Install](https://github.com/sandydargoport/prism/actions/workflows/test-install.yml/badge.svg)](https://github.com/sandydargoport/prism/actions/workflows/test-install.yml)</sub>

## Acknowledgments

Built with Claude Code.
