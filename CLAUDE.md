# CLAUDE.md — Shieldwall Games Web Project

## Read this first

This repository is the **studio** website, **shieldwallgames.co.uk**. Vitus has
its own website, **brothervitus.co.uk** (`brothervitus.com` redirects to it at
DNS), in the separate **VitusSite** repository, which has its own `CLAUDE.md`
holding the Vitus commercial model, plans, credits and feature rules. Do not
rebuild Vitus pages here; link to brothervitus.co.uk.

**Owner decisions (these override anything below that disagrees):**

- **Built means available.** If a feature is built in the app, label it "Available".
- **No "alpha" in public copy.** Release names, shared with the app coordinator and marketing
  (owner, 4 December 2026): **closed beta** (now: testers only, nothing for sale), **public beta**
  (the launch, with live payments: paid plans and packs on sale from launch day, and always a free
  plan), **1.0** (6 to 12 months after the public beta) and **after 1.0**. Never show V-numbers.
- **Legal pages are published** without solicitor review. Keep them in step with the
  app repo's drafts and the app's code.
- **Credits and allowances: the app's code is the source of truth.**
- **Never use the retired names "Mimir" or "Lorekeeper"** anywhere public. The
  product is "Vitus"; the Vitus website is brothervitus.co.uk.
- **Do not deploy or merge** without the owner's approval.
- **The third game's title is "Ashborn: Saga’s Tavern"**, with a colon, never a dash (20 November 2026).
- **No OpenAI in the legal pages.** Picture generation is on hold, so Vitus AI runs on Anthropic only (20 November 2026).

If this file conflicts with a new explicit instruction from the owner, follow the
instruction and update this file.

---

## Company, theme and products

**Shieldwall Games Ltd** is a small independent studio in Kent, UK (company number
12655497). Theme: **"One world, many games."** Belief: **creativity should never be
held back**, which is why the studio releases its tools before its games.

### Studio roadmap (targets, not guarantees)

1. **Vitus**: in closed beta with testers now (Windows); the public beta opens next;
   Vitus 1.0 follows 6 to 12 months after it, targeted for 2027. The app repo's `docs/deployment/vitus-feature-list.md`
   (on `main`; closed beta wording since commit `7c47aade`, 4 December 2026) is the single source
   of truth for what Vitus does and its roadmap.
2. **Ashborn CCG**: a historically grounded Viking Age collectible card game, in
   development alongside Vitus and built with it. Targeting late 2027.
3. **Ashborn: Saga’s Tavern**, a standalone, GM-led RPG simulator with major Vitus
   integration. Follows Ashborn CCG. No date set.

At least two narrative trilogies are planned for future games. Say no more than
that until the owner shares details.

### Vitus on this site

Keep Vitus copy here short and link to brothervitus.co.uk. Safe facts: local-first
worldbuilding platform for writers, Game Masters and game developers; worlds are
connected entries kept as ordinary Markdown files on the user's computer; trees,
maps, calendars, timelines, story/quest/dialogue planning and simulation; hosted
Campaigns, the Writers' Room and Vitus AI; the free Core plan has unlimited local
worlds and entries. For anything about plans, prices, credits or tiers, follow the
VitusSite `CLAUDE.md` and the app repo's `docs/commercial-model.md`, and prefer not
to repeat them here.

Never describe live engine integration, round-tripping, MCP or BYOK as available.

---

## Website architecture

```text
/
├── index.html                  # Studio homepage (Stage 10B)
├── llms.txt                    # Plain-text studio summary for AI search crawlers
├── privacy.html terms.html refunds.html eula.html subprocessors.html support.html
├── 404.html
├── download.html               # Redirect to https://brothervitus.co.uk/download.html
├── robots.txt sitemap.xml CNAME
├── styles/
│   ├── main.css                # Fonts, reset, tokens, skip link, reveal, cookie banner
│   ├── studio.css              # Homepage (approved Stage 10B prototype, ported)
│   ├── home.css                # Legal + 404 layout
│   └── shieldwall.css          # Legal text styles (sw-legal)
├── scripts/
│   ├── main.js
│   ├── track.js                # Website analytics (off in public until switch-on)
│   └── consent.js
├── assets/
│   ├── images/                 # Web images only (no PNG masters)
│   │   ├── landscapes/         # Responsive AVIF/WebP crops for the homepage
│   │   └── vitus/              # Homepage Vitus screenshot (real capture, cropped)
│   ├── og/shieldwall.jpg
│   ├── fonts/ icons/ logos/
├── ashborn/
│   ├── index.html
│   └── styles/ashborn.css
├── vitus/ mimir/               # Redirect stubs only (noindex)
├── docs/design-handover/       # Approved design handovers (not published)
├── tools/build-legal-pages.ts
├── .github/workflows/deploy.yml
├── README.md
└── CLAUDE.md
```

### Redirects

The old `/vitus/*.html` and `/mimir/*.html` pages are redirect-only stubs (meta
refresh, `location.replace` keeping the `#hash`, canonical link, `noindex`, visible
link) to the same page on brothervitus.co.uk. Exceptions: `index.html` goes to the
root, `mimir-ai.html` to `vitus-ai.html`, and `move-to-mimir.html` to
`move-to-vitus.html`. Root `download.html` redirects too, because the app links to
it. Keep the stubs; the deploy check expects `vitus/index.html`.

---

## Design rules (Stage 10B, approved)

- **The approved prototype is the source of truth for the homepage:**
  `docs/design-handover/2026-11-vitus-shieldwall-complete/02_SHIELDWALL_APPROVED/Shieldwall_Games_Stage10B_Alive_Landscape_Mockup.html`
  plus `SHIELDWALL_SECTION_SPEC.md` beside it. Match its composition, section order, tokens and
  interactions; do not reskin an older layout. Only the studio homepage has an
  approved design; the legal pages and 404 keep their existing layout. The handover is
  implemented and live; it stays as the visual reference only.
- `styles/studio.css` is the scoped port of the prototype's CSS (`body.s10`).
- Landscape-led storytelling: full-bleed artwork behind each section, softened with
  layered fades; immersive dark styling; studio-first positioning; a simple
  roadmap; newsletter placement; "One world, many games".
- It must feel alive, imaginative and distinctly Shieldwall, not corporate and not
  like another Vitus website. Do not turn it into a product catalogue.
- Motion is the prototype's: scroll reveals (24px rise, 0.8s), nav underline on
  hover, button lift. Everything shows at once with `prefers-reduced-motion: reduce`.
- Vanilla HTML/CSS/JS, no framework, no build step. Semantic HTML, WCAG AA,
  keyboard access, mobile layouts.
- Use the repository's Shieldwall logo (`assets/logos/shieldwall-logo-*.png`, mark
  at `shieldwall-mark-light-96.webp`), never the design package's preview logo.
- Fonts: Njord (display), Inter (body), Source Serif 4 and JetBrains Mono are loaded
  by `main.css`.
- No placeholder labels ("ARTWORK SLOT") or design commentary in public pages.
- Current homepage art is existing site artwork until the owner supplies
  replacements. Replace by regenerating the same file names (see README).
- Screenshots must be genuine captures from the app. Never fabricate one, and never
  show the old "Mimir" branding.

---

## Email capture

Provider: **MailerLite**. Account ID `2430389`. Vitus form `data-form="x3uRLn"`,
Ashborn form `data-form="rvVjbn"`. Sending domain `shieldwallgames.co.uk`. Do not
reintroduce Buttondown. The homepage newsletter box switches between the two real
forms ("Choose a list"); there is no studio-wide list yet. The forms' wording is set
in the MailerLite dashboard (the Vitus form still needed its old-name copy updated
as of 15 November 2026).

## Cookie consent

- `scripts/consent.js` and the "Cookie consent" block in `styles/main.css` run the
  banner on every page. Include `consent.js` (deferred) before `</body>` on any new
  page.
- Two equal buttons only: **Reject all** and **Accept all**, one short sentence and a
  "Cookie notice" link to `/privacy.html#cookies`. No "Choose" layer.
- Every footer carries `<a href="#" data-cookie-settings>Cookie settings</a>`.
- Optional scripts are held as `<script type="text/plain" data-consent="forms|analytics">`.
  Keep MailerLite's full loader in one held script.
- Each MailerLite form sits in `<div data-consent-placeholder="forms">`.
- The choice is kept in `localStorage` (`sw-consent`) for 12 months. Bump `VERSION`
  in `consent.js` when the optional purposes change. VitusSite has its own copy.
- Website analytics is our own `scripts/track.js` (see below); no third-party analytics.

## Website analytics (`scripts/track.js`)

Built 12 December 2026 to the app repo's `docs/specs/website-analytics.md`; the event shape MUST MATCH
`workers/analytics/webEventSchema.mts` there. **Switched on 19 December 2026** (Alex): `var LIVE = true` at
the top of `track.js`, so both public sites send to `https://analytics.brothervitus.co.uk/e`, and the
local previews (127.0.0.1:8765 Shieldwall, :8766 Vitus) send to `https://test-analytics.brothervitus.co.uk/e`.
The same day the legal pages (Privacy section 2.9, Cookie Notice, Subprocessors) began describing it and
consent `VERSION` went to 3 on both sites, so every visitor was asked again. Any change to what is
recorded needs the spec, the legal wording and Alex's approval first.

- The same `track.js` and test script are in both repositories (`scripts/track.js`; tests
  `build/test-track.mjs` in VitusSite, `tools/test-track.mjs` here). Keep the copies identical.
- Load it with `defer` on every page **before** `consent.js`, which announces the choice with a
  `sw-consent` event (actions ready, shown, settings, accepted, rejected, forms).
- Layer 1 (everyone) stores nothing on the device. Layer 2 (Accept all, never with Global Privacy
  Control) adds `sw-visit` (session storage) and `sw-returning` (local storage, 12 months); Reject all
  deletes both. Nothing is sent before a human signal (pointer movement, touch, key, wheel).
- Every page `<section>` carries `data-track-section` (time in view). Name new boxes by their id.
  Sign-up form slots carry `data-track-form`. Put `data-track="name"` on any control whose key must stay
  stable when its wording changes; otherwise clicks are keyed `section/role:label`.
- Both collector hosts are in every page's CSP `connect-src`.
- Run the tests after any change to pages, `consent.js` or `track.js`; the port must be free.

## Privacy and legal copy

Vitus is local-first, but never claim Shieldwall can never receive world data:
local editing stays on the device; Vitus AI sends relevant context to an AI
provider; hosting and collaboration store what the user chooses to host; account
services process account, entitlement, credit, usage and security metadata.

The legal pages (`privacy`, `terms`, `refunds`, `eula`, `subprocessors`, `support`)
are built from the app repo's drafts (`docs/legal/*.md`, `docs/website/support.md`)
with `tools/build-legal-pages.ts`, run with the app repo's `npx tsx`. The script
holds the page template, fills company number 12655497 and the registered office,
removes DRAFT lines and `[[...]]` notes, and applies fixes where the app's code
disagrees with a draft. Both websites (shieldwallgames.co.uk and
brothervitus.co.uk) are named as GitHub Pages sites. Shieldwall is on the ICO data
protection register, reference **ZC303122** (confirmed 16 November 2026). The build script
fills it into the privacy page (`ICO_REGISTRATION`). Never publish the ICO security number
or the ICO:000… contact references. Do not add promises the owner has not approved. The build script writes plan names plainly (Core, Apprentice, Worldsmith,
Loremaster, never the drafts' "CORE" or "APPRENTICE+"), and every legal page shows a "Last updated"
date: change a page's date only when its text changes (owner, 4 December 2026).

---

## Security (audit 18 November 2026)

- **Content Security Policy** as a `<meta http-equiv>` tag first in `<head>` (GitHub Pages
  cannot send headers), plus `<meta name="referrer" content="strict-origin-when-cross-origin">`.
  Pages with a MailerLite form (`index.html`, `ashborn/index.html`) allow `'unsafe-inline'`
  scripts because MailerLite's form injects its own; every other page allows only this
  site's files and MailerLite's hosts. The legal pages get it from `tools/build-legal-pages.ts`.
  Redirect stubs have no policy (no content). New third-party hosts must be added to the policy.
- **No inline JavaScript.** Page behaviour lives in `scripts/main.js`; the MailerLite loader is
  `scripts/mailerlite.js`, held by `<script type="text/plain" data-consent="forms" data-src>`.
- **Fonts are self-hosted** (`assets/fonts/`, latin and latin-ext only, declared in
  `styles/main.css`). Never load Google Fonts or other third-party files before consent: before
  consent the site makes no requests to other servers.
- The deploy workflow pins each action to a commit SHA and checks out without persisted
  credentials. Keep it that way when updating an action.

## Domains and deployment

- Studio: **shieldwallgames.co.uk** (this repo, `CNAME`).
- Vitus: **brothervitus.co.uk**, with brothervitus.com redirecting at DNS (VitusSite repo).
- GitHub Pages deploys on pushes to `main`. The workflow publishes a copy without
  `*.md`, `*.docx`, `.github/`, `tools/` and `docs/`.
- `robots.txt` and `sitemap.xml` list only real canonical studio pages (root,
  `ashborn/`, legal pages). Redirect stubs are not in the sitemap.
- Structured data stays conservative: no fake ratings, launch dates or offers.
- Never add pages, text or instructions only crawlers can see. `llms.txt` is a
  plain-text studio summary; update it with any roadmap change.

## Social media

- Facebook: `https://www.facebook.com/share/18PW3HCR6m/`
- Instagram: `https://www.instagram.com/shieldwall_games`
- YouTube: `https://youtube.com/@shieldwallgames`
- Twitter/X: `https://twitter.com/ShieldwallG`

## Files to review after a roadmap or studio change

1. `index.html`
2. `ashborn/index.html`
3. `llms.txt`
4. `README.md` and `CLAUDE.md`
5. The VitusSite roadmap (`roadmap-data.json`) if Vitus dates change

---

*Last updated: 15 November 2026. Vitus moved to brothervitus.co.uk; Mimir removed;
Stage 10B homepage. Human owner: Shieldwall Games Ltd.*
