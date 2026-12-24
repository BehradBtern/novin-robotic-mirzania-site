# Academy — Courses page + Admin panel

Status: **live in production — public page linked from the main site's closing call to action,
admin panel protected by server-side authentication.** The main site's former studio credit is
replaced by a **"See what's in session"** link to `academy/courses.html` (copy in `content.js`
`footer.coursesCta` / `footer.coursesHref`; rendered in the desktop logo stage and the phone
footer). No other main-site change: navigation, sitemap and 404 page are untouched. The admin
panel is a local-first editor at `/academy/admin/` (data stays in the browser under `noindex`),
gated on the server by a signed, HttpOnly session cookie; unauthenticated visitors are redirected
to the public sign-in page at `/academy/admin/login`. Internal asset, data and page paths in both
academy pages are root-absolute (`/academy/...`, `/assets/...`) so the clean URLs
`/academy/courses`, `/academy/admin` and `/academy/admin/login` resolve their CSS, scripts and
seed data with or without a trailing slash.

## What is being built

| Piece | Route (local `node server.js`) | Route (Vercel) | Owner |
| --- | --- | --- | --- |
| Public "Currently running courses" page | `/academy/courses.html` | `/academy/courses` | Pixel |
| Admin panel (manage courses) | `/academy/admin/index.html` | `/academy/admin` | Lin |
| Admin sign-in page | `/academy/admin/login.html` | `/academy/admin/login` | Lin |
| Admin auth API (`login`, `logout`, `session`, `status`) | `/api/auth/*`, `/api/admin/status` | same | MausBot |
| Routing Middleware gate | shared `lib/admin-server.mjs` in `server.js` | `middleware.js` | MausBot |
| Seed data (single source until a backend exists) | `/academy/data/courses.json` | same | shared |
| Design + data contract | `academy/SPEC.md` | — | shared |
| README (how to open, how to edit) | `academy/README.md` | — | MausBot |

Out of scope for this build: course database/shared persistence and deploying over the production
homepage. Server-side authentication is now **in scope** and implemented (see **Admin
authentication** below). Existing-site changes remain limited to the closing "See what's in
session" call to action that replaced the studio credit.

## Data contract — `academy/data/courses.json`

```jsonc
{
  "version": 1,
  "updatedAt": "2026-12-17T09:00:00.000Z",
  "institute": "Novin Robotic Mirzania",
  "demo": true,                  // sample content until real courses are entered
  "courses": [
    {
      "id": "crs_applied-robotics-foundations",   // unique, stable, ^crs_[a-z0-9-]+$
      "title": "Applied Robotics Foundations",
      "category": "Foundations",                  // free text, short
      "level": "Beginner",                        // Beginner | Intermediate | Advanced | All levels
      "summary": "One or two lines shown on the card (<= 240 chars).",
      "description": "Longer paragraph shown when a card is expanded.",
      "instructor": "Dr. N. Farhadi",
      "schedule": {
        "days": ["Sat", "Mon"],                   // non-empty, Sat..Fri
        "time": "16:00–18:00",                    // en dash, 24h, Tehran time
        "timezone": "Asia/Tehran"
      },
      "startDate": "2026-11-21",                  // YYYY-MM-DD
      "endDate": "2027-01-27",                    // YYYY-MM-DD, >= startDate
      "sessions": { "planned": 12, "completed": 4 },
      "capacity": 18,                             // >= 1
      "enrolled": 15,                             // 0..capacity
      "format": "onsite",                         // onsite | online | hybrid
      "location": "Mirzania Lab, Tehran",
      "language": "English",
      "fee": "12,000,000 toman",                  // free text, may be "" for free courses
      "syllabus": ["Topic one", "Topic two"],     // 0..12 items
      "status": "running",                        // draft | upcoming | running | ended
      "published": true,                          // only published+running appears publicly
      "featured": true,                           // optional emphasis on the public page
      "updatedAt": "2026-12-16T14:20:00.000Z"
    }
  ]
}
```

Public visibility rule: a course is shown on `courses.html` **only if `published === true` and
`status === "running"`**. Everything else (upcoming, ended, draft) stays off the public page.

### Rules
- Admin/public browser code uses no frameworks, no build step and no external network requests
  (fonts are the repo's own in `assets/fonts/`). Vanilla HTML + CSS + ES2019 JS. The server side
  runs on Node 22+ and uses `@vercel/functions` for Vercel Routing Middleware; `puppeteer-core` is
  dev-only QA tooling.
- Render all content with DOM APIs / `textContent`. Never inject user-entered strings with
  `innerHTML`. Escape anything that must become markup.
- The admin panel persists to `localStorage` under key `nrm.academy.courses.v1`; if storage is
  unavailable it keeps working in memory and says so. Export downloads a `courses.json` in the
  exact shape above (same `version`/`courses` envelope) that can replace the seed file later.
- Dates are displayed as people read them (`21 Nov 2026`), never as raw ISO. Times are Tehran
  time (`Asia/Tehran`).
- Sample data in `academy/data/courses.json` is placeholder content marked `"demo": true`
  (fictional instructors and schedules) — real courses are entered in the admin panel later.

## Design language (must match the live site)

Tokens come from `assets/css/style.css` / `content.js`:

| Token | Value | Use |
| --- | --- | --- |
| stage | `#17191B` | page background |
| surface | `#1F2225` | cards, inputs |
| hairline | `#2E3338` | dividers, card borders |
| border-strong | `#3E464B` | input borders, hover borders |
| ink-1 | `#F2F5F5` | headings, primary text |
| ink-2 | `#B8C4C6` | body copy |
| ink-3 | `#9BA8AA` | captions, meta (still >= 4.5:1 on stage) |
| accent | `#56C1C9` | links, focus-relevant highlights, active states |
| accent-hover | `#7AD3D9` | hover |
| accent-active | `#3FA6AE` | pressed |
| focus | `#7AD3D9` | 2px visible focus outline, offset 2px |

- Type: **Cormorant Garamond** everywhere (variable woff2 `assets/fonts/cormorant-garamond-var-latin.woff2`),
  weights 400-700, `font-size-adjust: 0.40` like the main site, body leading ~1.5 - except the
  cards' micro-labels ("Instructor", "Schedule", "Term", "Format", "Fee"), which are **Inter 600 at
  10px** (`font-size-adjust: none`, tracking 0.1em, uppercase, `ink-3`) using the main site's
  self-hosted `assets/fonts/inter-var.woff2` (preloaded on the courses page) so they stay crisp
  instead of reading as fine print. Generous display
  sizes for headings (clamp), small caps-free kickers with letter-spacing. The closing **"See
  available courses"** link replaces the studio credit everywhere it used to sit: on the main site
  the same label links (in Cormorant Garamond 600, the page's only face) to `academy/courses.html`
  from the logo stage on desktop (revealed as the scroll sequence docks,
  `clamp(2.75rem, 1.1rem + 5vw, 6.9rem)`, tracking `-0.01em`, hidden until live) and from the
  footer on phones (`1.1875rem`); on the sign-in page and the admin footer it is a quiet link to
  `/academy/courses.html`. On the public courses page itself that label would point at the page
  you are reading, so its footer instead closes with **"Enquire about a course →"** in the same
  Cormorant Garamond 600, `clamp(1.1875rem, .95rem + .8vw, 1.75rem)`, tracking `0`, linking to the
  main site contact section (`/index.html#contact` on desktop, `/index.html#m-contact` on phones)
  — the same next step as each card's Enquire link. No studio credit or Hangout type remains.
- Mood: dark stage, restrained teal glow, cinematic calm, lots of space, hairline borders, no
  loud gradients, no rounded-pill clutter (8–12px radius max outside the Liquid Glass course cards
  below), no generic drop-shadow stacks. The main site is a scroll-driven showpiece; these pages
  are quieter siblings: editorial, legible, calm.
- Subtle motion only (fade/rise on load or hover, <= 250ms), all disabled under
  `prefers-reduced-motion: reduce`. No canvas / parallax required.
- Brand assets: `assets/logo/logo-wordmark.svg`, `assets/logo/logo-mark.svg`, `assets/favicon.svg`.
- Shared stylesheet for the public page: `academy/css/academy.css`; admin has its own
  `academy/admin/admin.css` (it may re-declare the tokens; do not import site `style.css` — it is
  written for the one-pager and would leak layout rules).

## Public page — `academy/courses.html` (Pixel)

Must deliver:
1. Header with the wordmark (links quietly to `../index.html`), kicker "Novin Robotic Mirzania —
   Institute for Applied Robotics", page heading e.g. "Courses in session" and one line of
   orientation copy ("What is running right now at the institute…").
2. Live summary line driven by the data: number of running courses and the current term window
   (e.g. "5 courses in session · Dec 2026 – Feb 2027").
3. Card grid (1 column phone, 2 tablet, 3 desktop max or 2 wide editorial cards) rendered from
   `/academy/data/courses.json`, filtered to `published && status === "running"`, `featured` first then by
   start date. Only the lead card is featured (in the sample data only card 01): it takes two
   columns on desktop and a full row on tablet so the five cards fill their rows without holes.
   Each card: category + level, title, summary, then the facts — instructor as a quiet 15px
   `ink-2` byline, and the four key facts **Schedule** (days + 24h time, Tehran time),
   **Term** (date range with non-breaking spaces inside each date so it wraps only at the dash),
   **Format** (format/location) and optional **Fee** — laid out as a 2x2 grid at 17px `ink-1`
   (16px on phones, weight 500) under Inter 600 10px `ink-3` labels. Below them: session progress
   ("Session N of M" with an accessible progress bar), seats state at 16px ("3 seats left" /
   "Full — enquire" when enrolled >= capacity; never show a negative number; no waitlist is
   promised), and an expandable "Details & syllabus" (`<details>` or a button with
   `aria-expanded`) holding the description and syllabus list. One quiet "Enquire about this
   course →" link per card to the main site contact section: `/index.html#contact` on desktop
   (>= 1024px), `/index.html#m-contact` on phones.
   **Progress semantics:** "Session N of M" is the session now in progress,
   `N = min(planned, completed + 1)`; the visible label, bar fill width, `aria-valuenow` and
   `aria-valuetext` all use that same N. Dates that do not exist on the calendar (e.g. 2026-02-30)
   render as the raw string, never rolled over by `Date`.
4. Filter chips (`All` + facet values) with `aria-pressed` that filter the cards, and an empty
   state if a filter has no matches. **Facet rule:** use category chips when at least two
   categories each hold two or more running courses; otherwise use level chips in the order
   `Beginner`, `Intermediate`, `Advanced`, `All levels`. Category values are trimmed and compared
   as plain strings (Map, never object keys — `__proto__` is a valid category). The timezone
   note lives once in the ledger ("All times Tehran (UTC+3:30)", right-aligned on wide screens,
   stacked left under the count on phones); the toolbar status line stays hidden on All and reads
   "Showing N of M — <facet>" only while a filter is active. The catalogue sits close under the
   ledger and the grid close under the chips (about 23px / 16px at 1440).
5. Whole-page empty state ("No courses are running at the moment — check back soon") when the
   running set is empty; a clear error state with a Retry button if the JSON cannot be loaded.
6. Footer: closing **"Enquire about a course →"** link as described above (replaces the former
   studio credit and never links back to this page); no "Not linked from the main site yet" note
   is needed on the page itself.
7. Works without JS errors, no horizontal overflow at 390 / 768 / 1440, keyboard-operable
   filters/details, visible focus, heading order h1 -> h2 -> h3, `lang="en"`, meta description,
   theme-color `#17191B`. Linked from the main site, so indexable (no `robots noindex`).

### Glass course cards (the supplied recipe, transparent pane)

The course cards use the glass recipe supplied for the cards (`academy/css/academy.css`, `.card`),
with the fill set to `transparent` in the follow-up "it has white tint. make it transparent."
Every other token is unchanged:

```css
width: 420px;
height: 280px;
border-radius: 40px;
background: transparent;
backdrop-filter: blur(1px) url(#lg-filter) blur(2px) saturate(1.5) brightness(1.1);
-webkit-backdrop-filter: blur(8px) saturate(1.8) brightness(1.15) contrast(1.05);
box-shadow:
  inset 0 0 0 1px rgba(255, 255, 255, 0.15),
  inset 1.5px 1.5px 0 rgba(255, 255, 255, 0.5),
  inset 0 0 12px rgba(255, 255, 255, 0.2),
  0 8px 32px rgba(0, 0, 0, 0.2);
```

- **Deviation — size only**: no fixed `width: 420px` / `height: 280px`; the card takes the
  responsive grid column width and `min-height: 280px` (natural height; featured 792x480.7,
  regular 384x600.2 at 1440; 420px would overflow a 390px phone and 280px would clip the course
  facts and open syllabus). `align-items: start` on the grid is kept; `min-width: 0`.
- **Material on `.card` directly**: `position: relative; display: flex; flex-direction: column;
  padding: clamp(20px, 2.4vw, 28px); border: 0; border-radius: 40px; background: transparent;
  backdrop-filter: blur(1px) url(#lg-filter) blur(2px) saturate(1.5) brightness(1.1);
  -webkit-backdrop-filter: blur(8px) saturate(1.8) brightness(1.15) contrast(1.05); box-shadow:
  inset 0 0 0 1px rgba(255,255,255,0.15), inset 1.5px 1.5px 0 rgba(255,255,255,0.5), inset 0 0 12px
  rgba(255,255,255,0.2), 0 8px 32px rgba(0,0,0,0.2); transition: transform 120ms var(--ease)`.
- **`#lg-filter`** (inline SVG, `academy/courses.html`, hidden, `aria-hidden`):
  `feTurbulence type="fractalNoise" baseFrequency="0.008 0.008" numOctaves="2" seed="92"
  result="noise"` → `feGaussianBlur in="noise" stdDeviation="2" result="blurred"` →
  `feDisplacementMap in="SourceGraphic" in2="blurred" scale="70" xChannelSelector="R"
  yChannelSelector="G"`, `color-interpolation-filters="sRGB"`, with the filter region pinned to
  the card box (`x="0" y="0" width="100%" height="100%"`). The brief did not define the filter
  body; this is the canonical liquid-glass chain.
- **Performance tuning (v1.6.141)**: only two render-cost changes, no visual recipe change - the
  filter region is pinned to the card box (no 10% bleed rasterised per frame) and the hover lift
  transition is 120ms instead of 300ms (fewer frames re-rendering the SVG filter while a card
  moves). Idle and scroll were already at display rate; the pointer sweep recovers from ~124 to
  ~140 fps at 1440 DPR1 (and ~119 to ~136 at DPR1.5; phone stays 144) on the Intel UHD test machine.
- **Transparent fill**: `background` changed from `rgba(255,255,255,0.12)` to `transparent` after
  the owner saw the 12% white tint ("it has white tint. make it transparent."). The backdrop blur,
  displacement filter, rim highlights and outer shadow are unchanged.
- **Computed in Chromium**: `CSS.supports('-webkit-backdrop-filter', 'blur(8px)')` is false; every
  card computes `backdrop-filter: blur(1px) url("#lg-filter") blur(2px) saturate(1.5)
  brightness(1.1)` (the unprefixed line is the active one, the `-webkit-` line is kept verbatim
  for Safari-style engines) and the four-layer shadow in order: inset 1px white .15, inset 1.5px
  top-left white .5, inset 12px white .2, 0 8px 32px black .2. No border.
- **Removed**: `.card__lens`, `.card__tint`, `.card::before`, `.card::after`, `@property --lg-x/
  --lg-y`, `.card--lit`, `--card-radius` / `--glass-*` / `--lens-*` tokens, `corner-shape`, the
  pointer tracking block in `academy/js/courses.js`, and the `liquid-glass-lens.png` asset and its
  generator. `.card--in` entrance animation and the hairline dividers (`rgba(255,255,255,0.07)`)
  are unchanged.
- **Interaction**: `@media (hover: hover) { .card:hover { transform: translateY(-3px) } }` over
  120ms; `.card:focus-within { outline: 2px solid var(--focus); outline-offset: 3px }`; reduced
  motion removes lift and zeroes transition duration. `.card--featured` has no material overrides.
- **Ink on glass**: `.card` sets `--ink-1: #FFFFFF; --ink-2: #FFFFFF; --ink-3: #FCFDFD; --accent:
  #B4F4F8` locally. G5 samples the real rendered material (children hidden, the pane lives on
  `.card`, warm-up frame) at 1440 / 768 / 390 over all 5 cards: 288 / 288 nodes pass WCAG AA.
  The pane background is `transparent` (no white tint); the rim highlights and outer shadow are
  kept from the supplied recipe.
- **Fallbacks**: `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter:
  blur(1px)))` → `.card` `background: linear-gradient(160deg, #232E33 0%, #1B2429 52%, #151B1F
  100%)`; `prefers-reduced-transparency: reduce` → `linear-gradient(160deg, #222A2E 0%,
  var(--surface) 46%, #191E21 100%)`, both backdrop properties `none`; `prefers-contrast: more` →
  `background: #12171A; box-shadow: inset 0 0 0 1px #93B0B5`, both `none`; `forced-colors: active`
  → `background: Canvas; border: 1px solid CanvasText; box-shadow: none`, both `none`.
- QA: `qa/academy-qa.mjs` G1–G5 lock the recipe verbatim, the `#lg-filter` chain, computed styles,
  hover/focus/reduced-motion, fallbacks and pixel contrast; evidence in
  `qa/evidence/academy/liquid-glass-audit.json`. `qa/liquid-glass-fidelity.py` (see
  `qa/liquid-glass-fidelity.md`) scores supplied-recipe conformance: 100 / 100. Performance
  (`qa/perf-liquid-glass.mjs`): 144 fps idle / 144 scroll / 125 pointer, p95 13.9 ms, 0 long frames
  (blur-only `webkit-only` variant 144 / 144); the SVG displacement stage is active in Chrome.

## Admin authentication

- **Server-enforced** by Vercel Routing Middleware (`middleware.js`, matcher `['/(.*)']` with
  percent-decoded, canonicalised path checks) and by Vercel Functions (`api/auth/login.js`,
  `logout.js`, `session.js`, `api/admin/status.js`). The local preview server (`server.js`) and the
  QA server share the same gate in `lib/admin-server.mjs` / `lib/admin-auth.mjs` / `lib/admin-api.mjs`.
- **Credentials from the environment only**: `ADMIN_USERNAME`, a PBKDF2-SHA256
  `ADMIN_PASSWORD_HASH` (`pbkdf2_sha256$<iterations>$<salt>$<hash>`, 100,000–1,000,000 iterations),
  `ADMIN_SESSION_SECRET` (≥32 chars), optional `ADMIN_SESSION_TTL_SECONDS` (300–86,400; default
  28,800 = 8h), `ADMIN_ORIGIN`, `ADMIN_COOKIE_SECURE`. Missing/invalid required settings fail
  closed (`503` on sign-in, locked admin). No plaintext credentials or secrets in git; local-only
  records (`.env.local`, `.admin-credentials.local.txt`) are git-ignored and Vercel-ignored.
- **Session cookie** `nrm_admin_session`: HMAC-SHA256 signed payload (`sub`, `iat`, `exp`, `jti`),
  `Path=/; HttpOnly; SameSite=Strict; Max-Age=…; Expires=…`, plus `Secure` on HTTPS/Vercel.
  Tampered, expired, wrong-secret or wrong-subject tokens are rejected. Client code never reads
  the cookie (not accessible to JS) and stores no auth flag in `sessionStorage`/`localStorage`.
- **Flow**: unauthenticated document navigation to `/academy/admin*` → `302` to
  `/academy/admin/login?next=…`; unauthenticated admin assets and `/api/admin/*` → `401` (JSON for
  API, with `WWW-Authenticate`). Sign-in page + its `login.js`/`login.css` are the only public admin
  assets; a signed-in visit to the sign-in page redirects to `/academy/admin/`. `POST
  /api/auth/login` accepts JSON only (4 KB cap), enforces same-origin `Origin`/`Sec-Fetch-Site`
  (cross-site `403`), returns the same generic `401` for wrong user or password, and sets the
  cookie only on success. `GET /api/auth/session` reports `{ authenticated, user, expiresAt }`.
  Sign out posts `/api/auth/logout` and emits a cleared cookie (`Max-Age=0`), then returns to the
  sign-in page.
- **Rate limiting**: 5 failed sign-ins per client IP + username, and 30 per IP, lock for 15 minutes
  → `429` + `Retry-After`. In-memory per warm serverless instance (not distributed/durable).
- **Stateless sessions**: logout clears the browser cookie; a copied token stays valid until
  `exp`. Adjust TTL to trade usability against that window.
- **Repo-only files return 404**: middleware blocks `/lib/*`, `/qa/*`, `/tools/*`, dotfiles
  (`.env.local`, `.admin-credentials.local.txt`, …), `server.js`, config, QA and agent files;
  the local and QA servers block the same paths before static file lookup. `.vercelignore`
  additionally keeps repo-only files out of the deployment.
- **Caching/headers**: admin and API responses are `no-store`; admin tree is `private, no-store` +
  `X-Robots-Tag: noindex, nofollow`; hosting adds `nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Permissions-Policy`.
- **QA credentials**: `qa/lib.mjs` generates ephemeral in-memory test credentials per run
  (`qa-admin` + random password, 100k iterations, 1h TTL), overriding `ADMIN_*` only inside the QA
  process; it never reads deployed secrets.

## Admin panel — `academy/admin/index.html` (Lin)

Single-page local-first admin. Must deliver:
1. Server-backed sign-in (see **Admin authentication**): the admin document is never served to an
   unauthenticated request. The page verifies `GET /api/auth/session` on load and redirects to
   `/academy/admin/login` if the session is gone; the sign-in page at `/academy/admin/login`
   accepts username + password, shows inline generic errors, and redirects to `safeAdminNext(next)`
   (admin-only, same-origin) or `/academy/admin/` after success. Sign out button clears the
   server cookie via `POST /api/auth/logout`.
2. Top bar: mark + "Course admin", link "View public page" (`/academy/courses.html`, opens in same tab),
   data-state chip ("Sample data" when untouched seed, "Edited — saved in this browser" otherwise).
3. Overview tiles computed live (six): total courses, running (published), upcoming, drafts, ended,
   and total enrolled / seats across running courses.
4. Toolbar: search (title, instructor, category, level, format, location, language, id, summary),
   status filter (All / Running / Upcoming / Draft / Ended), visibility filter (All / Public /
   Not public), sort by (Default order, Title, Start date, Recently updated, Fullest, Fewest seats
   left) with a direction toggle that updates its aria-label, "New course" primary button, Export
   JSON, Copy JSON, Import JSON, Reset to sample data. Sort and filters combine; the list line
   reads "Showing N of M courses · Sorted by …" and an inline "Clear filters" link appears while
   any filter is active (the empty state also offers Clear search & filters). Changing the sort
   key resets the direction to that key's default.
5. Course list: table above 1220px (selection checkbox, Title + category, Status + published chip,
   Schedule, Dates, Enrollment "13 / 16" with bar, actions) and stacked cards at ≤1220px (each
   card has its own checkbox). A running, published course collapses to one "Running · published"
   badge; every other combination keeps a second chip only when it adds information. Dates sit
   on two lines (start, then end), never splitting a year. Row actions: Edit, Duplicate,
   Publish / Hide (one-click toggle, labelled for the next state), Feature / Unfeature (one-click
   toggle), Delete (in-page confirmation). Status (Running / Upcoming / Draft / Ended) changes
   only through Edit or the bulk status select, keeping validation in one place. Ticking rows
   updates the bulk bar ("N courses selected"): status select + Apply status, Publish, Hide,
   Feature, Unfeature, Delete (confirm names the count and courses), Clear, and a "Select all
   shown" checkbox kept in sync with the header select-all (indeterminate on partial selection).
   Bulk actions apply to the ticked courses, keep the selection, and report the count in a toast.
   The 500-course cap is enforced on save and duplicate so the stored envelope can never become
   unreadable on reload. Import accepts up to 8 MB; Export falls back to compact JSON above that
   size. Skip link targets the course list (`#course-list`).
6. Create/Edit dialog (native `<dialog>` or a focus-trapped modal): every field in the contract —
   title, category, level (select), summary (max 240 with counter), description, instructor,
   schedule days (checkboxes Sat..Fri), schedule time, startDate, endDate (date inputs),
   sessions planned/completed, capacity, enrolled, format (select), location, language, fee,
   syllabus (one topic per line), status (select), published (toggle), featured (toggle). Inline
   validation messages tied to inputs with `aria-describedby`/`aria-invalid`; focus moves to the
   first invalid field; Cancel/Esc closes, with an unsaved-changes confirm when dirty; focus
   returns to the triggering button. New courses get `id` from a unique slug (`crs_<slug>`, `-2`
   suffix on collision) and `updatedAt` set on each save.
7. Persistence: `localStorage` key `nrm.academy.courses.v1` storing the full envelope; graceful
   in-memory fallback with a notice. Saved changes survive reload. Export downloads
   `courses.json` (the envelope); Copy JSON puts the same pretty envelope on the clipboard (with a
   hidden-textarea fallback when the Clipboard API is unavailable or refused). Import reads a
   chosen JSON file, validates shape and every course (reports what is wrong instead of
   half-importing), then replaces the store after confirmation. Reset restores the seed from
   `/academy/data/courses.json` after confirmation.
   Single-level Undo: create, edit, duplicate, delete, quick toggles, every bulk action, import
   and reset show an Undo bar naming what can be undone and stating it stays available until the
   next change or reload. Undo (never offered across a reload) restores the previous envelope,
   the edited flag/chip, the selection and localStorage (or removes the key when the untouched
   sample data was restored), then clears itself. Deleting, bulk deleting and resetting explain
   that Undo is available right after rather than claiming the action can't be undone.
8. Toasts (polite `aria-live`) for saved / duplicated / deleted / published / featured / bulk
   updates / imported / reset / export / copy / undo. All destructive actions confirm in-page
   (never `window.confirm`). Render everything with DOM APIs; user strings never via `innerHTML`.
   Keyboard shortcuts: `/` focuses search, `N` opens New course (ignored while typing in a field
   or when a dialog is open), `Ctrl/⌘+S` or `Ctrl/⌘+Enter` saves the course editor, `Esc` closes
   the open dialog or cancels a confirmation; the footer "Keyboard shortcuts" button opens a
   dialog listing them (focus returns to the button on close).
9. Background plane: the sign-in page and admin panel load the public site's animated ASCII
   gradient plane (`/assets/js/bg-gradient-ascii.js` filling `#page-bg`: fixed, full-viewport,
   inert, aria-hidden, a 2D canvas drawing monospace ASCII glyphs whose density and teal tint
   follow the same swirl/wave luminance field as the original WebGL shader in
   `/assets/js/bg-gradient.js`). Since v1.6.137 the field and the glyph lookup are evaluated on
   the GPU (offscreen WebGL2, two passes) and the finished frame is copied onto that 2D canvas
   once per frame; when WebGL2 is unavailable or the context is lost the script falls back to
   evaluating the field per cell in JavaScript (`?bg=cpu` forces the fallback). The visible
   canvas stays 2D.
   The sign-in card is a frosted pane over it; admin tiles, bars, table, cards and states are
   translucent panes over the wash, with a dark veil keeping text at 4.5:1 or better even over
   the brightest frame. Reduced motion draws one static frame; `?bg=0` keeps the flat stage
   colour and `?bg=gl` swaps the plane back to the original WebGL shader.
10. Responsive 390 → 1440 with no horizontal page overflow; all controls labelled; focus visible;
   modal keyboard-operable; contrast >= 4.5:1 for body text; reduced-motion respected. Below
   620px the course editor fills the screen (100vw × 100dvh, no outline gap) with its own
   scrolling body and pinned footer.

## Acceptance checklist (Rigel / Ada use this)

- [ ] Existing site untouched beyond the approved closing CTA wiring; server/auth additions live in `middleware.js`, `lib/`, `api/`, `academy/admin/` and the QA/config files.
- [ ] `node server.js` → `/academy/courses.html` renders exactly the published running courses from seed (5 of 8 in the sample), none of draft/upcoming/ended.
- [ ] Filter chips (category when the running set supports it, otherwise level), Enquire links, details expander, progress bars and empty/error/retry states work.
- [ ] Auth: unauthenticated `/academy/admin/` redirects to `/academy/admin/login`; admin assets/APIs return 401 (including encoded/dot-segment variants); wrong credentials and unknown users both get the same generic 401 without a cookie; valid credentials set an HttpOnly, SameSite=Strict session cookie (Secure on HTTPS); tampered/expired/forged tokens are refused; cross-origin login/logout get 403; five failures lock sign-in (429 + Retry-After); sign out clears the cookie and revisiting redirects to sign-in.
- [ ] `/academy/admin/` (signed in): create → edit → duplicate → delete round-trips; validation errors are announced and block saving; state survives reload; export contains the edited set; import rejects malformed files and accepts a valid export; reset restores seed.
- [ ] `/academy/admin/` controls: search (all fields), status + visibility filters, six sort keys with direction toggle, one-click Publish/Hide and Feature/Unfeature, row + header + bulk-bar selection, bulk status/Publish/Hide/Feature/Unfeature/Delete/Clear, single-level Undo for every mutation, Copy JSON, Keyboard shortcuts dialog, `/` `N` `Ctrl+S` `Enter` `Esc`; focus returns after every dialog and Undo; the animated shader plane runs behind the sign-in card and admin panels (one static frame under reduced motion, `?bg=0` opts out).
- [ ] No console errors or failed requests on either page at 390 and 1440; no horizontal overflow; keyboard-only path works for every control; focus returns after dialogs close.
- [ ] Contrast audit passes for text/controls; reduced-motion leaves pages static.
- [ ] Screenshots captured for Lens at 1440x900 and 390x844 for both pages.
