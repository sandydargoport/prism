# Prism vs. Skylight, DAKboard and MagicMirror²

A factual comparison for anyone evaluating a shared family display.

Skylight is the easiest because it comes with its own screen and works out of the box. DAKboard suits you if you already have a screen and don't mind a cloud service. MagicMirror² is great if you enjoy tinkering. Prism is free and made for touch. It runs on a computer in your house and you need to be comfortable with Docker or Home Assistant.

Prism's visual style is translucent, lightly blurred widget cards over a per-display wallpaper, designed to look at home on a kitchen wall display rather than read like a configuration screen.

---

## The matrix

| | **Prism** | **Skylight Calendar** | **DAKboard** | **MagicMirror²** |
|---|---|---|---|---|
| **License** | Free for personal use and the code is public ([PolyForm Noncommercial](https://polyformproject.org/licenses/noncommercial/1.0.0/)) | Closed, proprietary | Closed, proprietary | Open source (MIT) |
| **Hardware** | Bring your own (any browser + touch optional) | Its own screen only, about $150 to $630 depending on size | Bring your own (any browser) | Optimized for one-way mirror + Raspberry Pi |
| **Data storage** | On your own computer and in any services you connect | Their cloud | Their cloud (some self-host tiers) | Local on the Pi |
| **Subscription** | **$0/month, forever** | Optional: Plus at $79 a year | A free plan, Essential at $60 a year or Plus at $96 a year (billed yearly) | $0 |
| **Setup difficulty** | Docker Compose + ~15 min | Plug in, done | Sign up, done | Linux + JS modules + community plugins |
| **Touch UI** | ✅ Designed touch-first | ✅ | Partial (kiosk-mode-ish) | ❌ Display-only |
| **Multi-user PIN auth** | ✅ | Limited | ❌ | ❌ |
| **Custom layouts per display** | ✅ Per-display layouts + screensaver | Single layout | ✅ | ✅ Via config |
| **Mobile companion** | ✅ PWA + barcode scanner | Their app | Mobile control panel | ❌ |
| **Google Calendar** | ✅ OAuth + iCal | ✅ | ✅ | ✅ Via module |
| **Apple iCloud** | ✅ CalDAV (calendars + contacts→birthdays) | ✅ | ✅ | ✅ Via module |
| **Microsoft To Do** | ✅ | ❌ | Limited | ✅ Via module |
| **Chores with kid approval flow** | ✅ Built-in points + redemption | Chore chart included, rewards with Plus | ❌ | ❌ |
| **Meal planning + recipes** | ✅ Built-in (Paprika import, OCR) | With Plus | ❌ | Via module |
| **Photo screensaver** | ✅ OneDrive sync + slideshow | With Plus | ✅ | Via module |
| **Shopping with Kroger / Mariano's push** | ✅ One-click cart push | ❌ | ❌ | ❌ |
| **Home Assistant integration** | ✅ [Embed as a panel, REST sensors, + one-click add-on](home-assistant.md) | ❌ | Limited | ✅ Native HA card available |
| **Voice / Alexa skill** | ✅ Voice API foundation (v1.8) | ❌ | ❌ | Via module |
| **Vendor lock-in** | None: your data, your DB | High | Medium | None |
| **You own your data** | ✅ Always | ❌ Hosted by Skylight | ❌ Hosted by DAKboard | ✅ |
| **Works offline (your LAN)** | ✅ | ❌ | ❌ | ✅ |

---

## Where each one is actually the right choice

### Choose Skylight Calendar if…

- You want the simplest possible setup and don't mind paying $79 a year for meals, recipes, rewards and the photo screensaver
- You're not technical, don't want to manage a server, and don't have Docker experience
- The non-negotiable feature is the **dedicated, polished hardware** with a frame finish that looks nice on a kitchen wall
- You're OK with your family calendar living in someone else's cloud

### Choose DAKboard if…

- You already have a spare display you want to repurpose
- The free plan is enough or you're OK with a subscription for the convenience
- You don't need touch interactivity. DAKboard is primarily a display dashboard

### Choose MagicMirror² if…

- You enjoy tinkering with Raspberry Pi configs, YAML, and community modules
- You're building a smart mirror (literally, a two-way mirror over a display) and don't need touch
- You're comfortable being the IT department for your own dashboard

### Choose Prism if…

- You want a shared family display that actually feels like a product, not a hobbyist project
- The whole family needs to interact with it (touch, multi-user PINs, chore tracking, shopping list updates from your phone)
- You don't want to pay a yearly subscription
- You want your calendar, chores and photos **on your own computer** and in the services you choose to connect
- You're comfortable running `docker-compose up` (or are willing to learn: there's an installer)

---

## What Prism is honestly worse at

Being fair:

- **Hardware curation.** Skylight ships a beautiful purpose-built display. You have to source your own (a 27" 4K display + a small PC works great, but you have to pick it).
- **Onboarding friction.** Skylight is plug-and-play. Prism needs Docker + ~15 minutes of setup, though Prism now installs as a [Home Assistant add-on](home-assistant.md) for a much simpler path if you already run HA.
- **Mature ecosystem.** MagicMirror² has a community module for everything. Prism is younger; we're integration-rich but not module-exhaustive.

If those trade-offs are deal-breakers for your household, one of the others is the better fit. If they aren't, Prism is what you've been looking for.

---

## Pricing comparison over 5 years

| | Year 1 | 5 years in total | Notes |
|---|---|---|---|
| **Prism** | $0 | $0 | Free for personal use. A screen and mini PC cost about $300 if you need to buy them |
| **Skylight 15" with Plus** | $320 screen + $79 = $399 | $715 | $320 in total without Plus |
| **DAKboard Free** | $0 | $0 | Bring your own screen |
| **DAKboard Essential** | $60 | $300 | Bring your own screen |
| **DAKboard Plus** | $96 | $480 | Bring your own screen |
| **MagicMirror²** | $0–$60 (Raspberry Pi) | $0–$60 | Free. Bring your own screen |

These are regular prices in US dollars before any sale. Checked on December 25, 2026 on [Skylight's](https://myskylight.com/compare-calendars) and [DAKboard's](https://dakboard.com/pricing) own pages.
