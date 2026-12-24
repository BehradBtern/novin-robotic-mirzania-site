# Academy — courses page + course admin

**Status: live in production — public page linked from the main site, admin panel behind real
server-side authentication.** The main site's former studio credit is a closing **"See what's in
session"** link to `academy/courses.html` (desktop logo stage and phone footer, copy in
`content.js`). On the courses page itself the footer closes with **"Enquire about a course →"**
to the main site contact section instead of linking back to the page you are on. Everything else
on the one-page site is untouched. The admin panel at `/academy/admin/` is a local-first editor
(data stays in the browser) protected on the server by a signed, HttpOnly session cookie — see
[Admin authentication & security model](#admin-authentication--security-model). Its sign-in page
is `/academy/admin/login`; the admin tree is `noindex` and never exposes its files to a request
without a valid session.

The pieces here are:

| Piece | File | What it does |
| --- | --- | --- |
| Public "Courses in session" page | `academy/courses.html` | Shows the courses running right now, read from `data/courses.json` |
| Course admin panel | `academy/admin/index.html` + `admin.js` / `admin.css` | Local-first editor for the same course list: create, edit, duplicate, delete, export, import, reset |
| Admin sign-in page | `academy/admin/login.html` + `login.js` / `login.css` | Username + password form served publicly at `/academy/admin/login` |
| Server auth + API | `middleware.js`, `lib/admin-auth.mjs`, `lib/admin-api.mjs`, `lib/admin-server.mjs`, `api/**` | Vercel Routing Middleware gate + serverless functions; shared with the local preview server |
| Seed / sample data | `academy/data/courses.json` | 8 sample courses, marked `"demo": true` |
| Design + data contract | `academy/SPEC.md` | Tokens, fields, visibility rules, acceptance checklist |
| Acceptance QA | `qa/academy-qa.mjs` | 56 automated checks in headless Chrome |

## Open it locally

From the repo root (Node.js 22 or newer):

```
npm install
npm run dev        # node server.js; loads .env.local, then http://localhost:8080/
```

`server.js` reads the `ADMIN_*` values from `.env.local` for local preview (see the table below).
That file and `.admin-credentials.local.txt` are git-ignored and Vercel-ignored — never commit them.
The operator keeps the current local/deployed username and password in
`.admin-credentials.local.txt`.

Then open:

- Public page — http://localhost:8080/academy/courses.html
- Admin panel — http://localhost:8080/academy/admin/ (unauthenticated visits redirect to `/academy/admin/login`)
- Sign-in page — http://localhost:8080/academy/admin/login

On Vercel the same files sit at `/academy/courses`, `/academy/admin` and `/academy/admin/login`
(clean URLs). The public page is linked from the main site's closing **"See what's in session"**
call to action (replacing the old studio credit).

## What the public page shows

- Only courses with `"published": true` **and** `"status": "running"`. Drafts, upcoming and ended
  courses never appear. With the sample data that is 5 of 8 courses.
- `featured` courses first, then by start date. Only the lead card is featured (card 01 in the
  sample data) and it spans two columns on desktop / a full row on tablet, so the five cards fill
  their rows without holes; the "In focus" label lives on that card alone.
- Each card: category, level, title, summary, then the card's facts — instructor as a quiet 15px
  `ink-2` byline, and the four key facts (**Schedule**, **Term**, **Format**, optional **Fee**) in
  a 2x2 grid at 17px `ink-1` (16px on phones) under 10px **Inter 600** micro-labels (`ink-3`,
  uppercase, tracked). Dates inside the key facts use non-breaking spaces (`21 Nov 2026`) so a
  range wraps only at its dash, never after the day. Below them: "Session N of M" with an
  accessible progress bar, seats state at 16px (`3 seats left` / `Full — enquire`, never
  negative), an expandable **Details & syllabus** (`<details>`), and one quiet **Enquire about
  this course →** link to the main site's contact section (`/index.html#contact` on desktop,
  `/index.html#m-contact` on phones).
- "Session N of M" is the session now in progress: `N = min(planned, completed + 1)`. The visible
  label, the bar fill, `aria-valuenow` and `aria-valuetext` all report the same N. There is no
  waitlist, so a full course says "Full — enquire" and the Enquire link is the next step.
- Filter chips with `aria-pressed`. The facet is chosen from the running set: category chips when at
  least two categories each hold two or more running courses, otherwise level chips
  (`Beginner`, `Intermediate`, `Advanced`, `All levels` in that order). With the sample data the
  categories are too thin, so the chips filter by level. The timezone note lives once in the
  ledger ("All times Tehran (UTC+3:30)", pushed to the right end on wide screens and stacked under
  the count on phones), so the All view shows only the chips; while a filter is active the toolbar
  prints a quiet status line "Showing N of M — <facet>". The catalogue sits close under the ledger
  (about 23px at 1440) and the cards close under the chips (about 16px).
- Whole-page empty state when nothing is running; an error state with a working **Retry** button if
  the JSON cannot be loaded.
- Same design language as the main site: dark stage `#17191B`, Cormorant Garamond, teal accent
  `#56C1C9`, hairline borders. Inter (the main site's self-hosted variable woff2) is used only for
  the cards' 10px micro-labels. Where the old studio credit used to sit, the footer closes with
  **Enquire about a course →** (Cormorant Garamond 600, 19–28px) to the main site's contact
  section — `/index.html#contact` on desktop, `/index.html#m-contact` on phones. Works at
  320 / 390 / 768 / 1440 with no horizontal overflow and no console errors. Card captions never
  collide with their values on phones, and the four key-fact labels sit above their values in a
  two-column grid at every width.
- Linked from the main site, so it is indexable (no `robots noindex`).

## Clear glass course cards (the main page's glass)

The course cards carry the same glass as the main page's phone edition — the grouped panels in
`assets/css/mobile.css` (`.m-stats`, `.m-medal`, `.m-contact__list`, `.m-flag`): a nearly clear,
neutral white wash over the ASCII field, a hairline edge with a 1px top highlight, one soft shadow,
round 22px corners, nothing magnified or tinted across the face, and teal only as a restrained accent
borrowed from the masthead Contact pill. (The desktop main page has no glass surfaces; its only
`backdrop-filter` is the lightbox blur.) One compositor-only backdrop-filter, no SVG filter, no
external lens image, no squircle, no conic rim.

- **Tokens copied verbatim** into `:root` (`academy/css/academy.css`): `--card-radius: 22px`
  (`--m-radius`), `--glass-rim: rgba(255,255,255,0.085)` (`--m-edge`), `--glass-highlight: inset 0 1px
  0 rgba(255,255,255,0.085)` (`--m-highlight`), `--glass-shadow: 0 18px 42px rgba(0,0,0,0.24)`
  (`--m-shadow`) and `--glass-fill: linear-gradient(180deg, rgba(255,255,255,0.055) 0%,
  rgba(255,255,255,0.018) 100%)` (`--m-glass`).
- **Stack** (inside `.card`, which has no background or backdrop-filter of its own): `.card__lens`
  (z -3) → `.card__tint` (z -2) → `.card::before` (z -1) → content → `.card::after` (z 1).
  `academy/js/courses.js` injects the two `aria-hidden` spans ahead of the card content.
- **Optical layer** (`.card__lens`): the card box itself (`position: absolute; inset: 0;
  border-radius: inherit`, no transform, no mask). One gentle backdrop-filter — `blur(0.7px)
  saturate(135%) brightness(0.92)` — plus a stage-coloured veil (`linear-gradient(180deg,
  rgba(20,24,26,0.32) 0%, rgba(14,18,20,0.41) 100%)`). The main page's panels sit on a dimmer part
  of the stage and need no veil; the cards cross the bright halftone field, so this veil + 0.7px
  softness is the one deliberate departure: the ASCII glyphs stay visible through the pane, just
  dimmed enough that the 11–12px micro-labels keep WCAG AA over the brightest glyphs.
- **Glass face** (`.card__tint`): the main-page white wash; the Contact-pill teal as a quiet
  top-left corner light (`radial-gradient(110% 72% at 0% 0%, rgba(86,193,201,0.07) 0%,
  rgba(86,193,201,0.024) 38%, rgba(86,193,201,0) 66%)`); and the pointer light pool (300px radial
  white 5% → 2% → 0 at `--lg-x` / `--lg-y`). No shadow, no bevels.
- **Top scatter** (`.card::before`): only the pale top-edge scatter (`linear-gradient(180deg,
  rgba(255,255,255,0.07) 0%, rgba(255,255,255,0.018) 13%, rgba(255,255,255,0) 34%)`) at opacity
  0.75, 1 when lit — no backdrop-filter, no mask.
- **Rim glint** (`.card::after`): a 1px pointer-fed catch-light (`radial-gradient(260px circle at
  var(--lg-x) var(--lg-y), rgba(255,255,255,0.46) 0%, rgba(226,248,252,0.16) 26%,
  rgba(255,255,255,0) 62%)`) masked to the ring with `mask-composite: exclude`; no conic gradient.
- **Card**: `border: 1px solid var(--glass-rim)`, `border-radius: 22px`, `box-shadow:
  var(--glass-highlight), var(--glass-shadow)`, `isolation: isolate`. Hover (fine pointers) lifts
  3px with a brighter edge/top highlight and a 22px/48px/.30 shadow; `:focus-within` puts a
  pale teal edge on the card. The featured card is the same sheet a breath heavier: edge 11%,
  highlight 10%, shadow 22px/52px/.28, blur 1px, veil 0.36 → 0.45, teal corner 10%.
- **Dividers**: the phone edition's quiet 7% white hairline (`rgba(255,255,255,0.07)`) replaces the
  old opaque grey rule.
- **Pointer + keyboard**: unchanged mechanics — `courses.js` tracks a fine hover pointer over the
  grid (`--lg-x` / `--lg-y`, `.card--lit`), with the properties registered via `@property`
  (`inherits: true`) so the pool and rim glint glide over 260ms; hover and keyboard `:focus-within`
  light the card too; all of it is skipped under `prefers-reduced-motion: reduce`. Ink tokens are
  lifted locally on the cards (`--ink-2: #EAF0F1`, `--ink-3: #E0E8EA`, `--accent: #B4F4F8`); the
  pixel-sampled contrast audit holds every text node to WCAG AA across rest + four pointer lights at
  1440 / 768 / 390 (288 / 288 pass, worst node 4.94:1).
- **Fallbacks**: no `backdrop-filter` → opaque stage gradient on `.card`, optical layer removed;
  `prefers-reduced-transparency: reduce` → solid gradient, optical layer removed, tint reduced to the
  plain main-page white wash, `::before` dimmed to 0.4, rim glint removed; `prefers-contrast: more` →
  `#12171A` solid, no shadow, `#93B0B5` crisp border, lens + tint + pseudos removed;
  `forced-colors: active` → system Canvas / CanvasText, layers and pseudos removed, no blur/shadow.

Check G1–G5 in `qa/academy-qa.mjs` locks the contract against `assets/css/mobile.css` (the tokens
must exist verbatim there and on the cards, no squircle / conic ring / SVG filter / lens PNG); the
audit output is `qa/evidence/academy/liquid-glass-audit.json`. The main-page-anchored rubric
`qa/liquid-glass-fidelity.py` (criteria, measurements and residual gaps in
`qa/liquid-glass-fidelity.md`) scores the final round **89.3 / 100** (threshold 85): tokens 100,
top highlight measured at 2.86× the pane interior with the next row back at 1.00, no-squircle /
clear-pane checks 100, 288 / 288 AA; it holds back only on pane clarity (50.2 — the field transmits
0.23 of its glyph-edge detail, main page 1.0) and pane lift (71.3 — +4.0 levels vs the 7.7 the wash
alone gives), the price of the legibility veil. Performance evidence (`qa/perf-liquid-glass.mjs`,
fresh browser process per variant, Intel UHD): **142.5 fps idle, 140 / 142.8 fps wheel-scrolling,
137.5 fps while pointing**, p95 frame time 7.1 ms, 0 long frames — up from 128.5 / 60.3 fps for the
previous zoom-lens material, and the optical layer's cost is within ~1 fps idle / ~5 fps while pointing of hiding it
(`qa/evidence/academy/liquid-glass-perf.json`).

## Admin authentication & security model

The admin panel no longer has a client-side passcode or unlock flag. Authentication is enforced
before admin files are served, both by Vercel Routing Middleware (`middleware.js`) and by the
serverless API handlers (`api/auth/*`, `api/admin/*`); the local preview server (`server.js`) and
QA server run the same shared code.

### Environment variables (set in Vercel and locally in `.env.local`)

| Variable | Required | Meaning |
| --- | --- | --- |
| `ADMIN_USERNAME` | yes | Sign-in username (1–120 chars) |
| `ADMIN_PASSWORD_HASH` | yes | PBKDF2-SHA256 hash, `pbkdf2_sha256$<iterations>$<salt>$<hash>` (base64url; 100,000–1,000,000 iterations; generated by `hashPassword()` in `lib/admin-auth.mjs`) |
| `ADMIN_SESSION_SECRET` | yes | Random secret, at least 32 characters, used to sign session tokens |
| `ADMIN_SESSION_TTL_SECONDS` | no | Session lifetime, 300–86,400 seconds (default 28,800 = 8 hours) |
| `ADMIN_ORIGIN` | no | Pin allowed `Origin` for login/logout to one exact value instead of matching the request host |
| `ADMIN_COOKIE_SECURE` | no | `true`/`false` override for the `Secure` cookie flag; by default the cookie is `Secure` on HTTPS / Vercel and not on plain-HTTP localhost |

If any required value is missing or malformed the server fails closed: sign-in answers `503` and
admin pages stay locked (`401` / redirect to sign-in). Only the password hash is stored server-side;
no plaintext credential or secret is in git.

### What the server does

- **Sign-in** — `POST /api/auth/login` accepts JSON only (bounded to 4 KB), checks the `Origin` /
  `Sec-Fetch-Site` (cross-site requests get `403`), verifies the password with PBKDF2-SHA256 and a
  timing-safe comparison, and always runs PBKDF2 even for an unknown username. Wrong username and
  wrong password return the same generic `401` message and no cookie.
- **Session cookie** — on success it sets `nrm_admin_session` with
  `Path=/; HttpOnly; SameSite=Strict; Max-Age=…; Expires=…` plus `Secure` on HTTPS. `document.cookie`
  cannot read it; nothing auth-related is kept in `localStorage` or `sessionStorage`. The token is an
  HS256 JWT-like payload (`sub`, `iat`, `exp`, `jti`) signed with `ADMIN_SESSION_SECRET`; forged,
  tampered, expired, wrong-secret or wrong-subject tokens are refused.
- **Gate** — admin pages, scripts and styles (`/academy/admin/*` except the sign-in page's own
  assets) require a valid cookie. An unauthenticated document navigation gets `302` to
  `/academy/admin/login?next=…`; other admin assets get `401`. Authenticated visits to the sign-in
  page redirect to `/academy/admin/`. Only the sign-in assets (`/academy/admin/login`,
  `login.html`, `login.js`, `login.css`) are public.
- **API** — `/api/auth/session` reports `{ authenticated, user, expiresAt }`; `/api/admin/status`
  returns `{ ok, scope: "academy-admin", user, expiresAt }` and requires the session; unknown
  `/api/admin/*` paths also return `401` without a session. Responses are `Cache-Control: no-store`.
- **Sign out** — the admin's Sign out button posts to `/api/auth/logout` and emits a cleared cookie
  (`Max-Age=0`), then returns to `/academy/admin/login`.
- **Path hardening** — paths are percent-decoded and canonicalised (backslashes, `//`, `.`/`..`
  segments, case) before access checks, so encoded or dot-segment variants cannot bypass the gate.
- **Repo-only files stay private** — server sources (`lib/`, `middleware.js`, `server.js`,
  `package.json`, `vercel.json`), dotfiles such as `.env.local` and
  `.admin-credentials.local.txt`, QA/tooling and agent config are never served as static assets.
  Vercel Routing Middleware answers `404` for them, and the local and QA servers block them before
  file lookup; `.vercelignore` also keeps repo-only files out of the deployment.
- **Rate limiting** — failed sign-ins are counted for 15 minutes: 5 failures lock that client IP +
  username and 30 failures lock the IP, returning `429` with `Retry-After` even for a correct
  password until the window clears. QA resets this in-process limiter between tests via
  `resetRateLimits()` (not exposed over HTTP).
- **Hosting headers** — `vercel.json` adds `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and marks `/academy/admin*`
  `private, no-store` + `X-Robots-Tag: noindex, nofollow`.

### Honest limits

- The rate limiter is in-memory per warm serverless instance; it is not a distributed/durable
  store across cold starts or regions.
- Session tokens are stateless: logout clears the browser cookie, but a copied token remains valid
  until its `exp`. Shortening `ADMIN_SESSION_TTL_SECONDS` (minimum 300s) limits that window.
- The admin's **course edits still live only in that browser's `localStorage`** until exported and
  committed to `academy/data/courses.json`; authentication protects the panel, not a shared course
  database.
- QA uses ephemeral in-process test credentials generated by `qa/lib.mjs`; it never reads or
  touches the deployed secrets.

## What the admin panel does

- **Server-enforced sign-in**: opening `/academy/admin/` without a valid session lands on the
  sign-in page. Signing in sets the server session cookie; refresh and new tabs stay signed in,
  and **Sign out** clears the cookie and returns to sign-in. See the security model above.
- **Overview tiles** (six): total, running + published, upcoming, drafts, ended, enrolled / seats
  across running courses.
- **Toolbar**: search across title, instructor, category, level, format, location, language, id
  and summary; status filter; visibility filter (All / Public / Not public, where Public means
  running + published); sort by (Default order, Title, Start date, Recently updated, Fullest,
  Fewest seats left) with a direction toggle; **New course**, **Export JSON**, **Copy JSON**,
  **Import JSON**, **Reset to sample data**. Sort and filters combine; the line above the list
  says "Showing N of M courses · Sorted by …" and an inline **Clear filters** link appears while
  any filter is active (the empty state also offers **Clear search & filters**).
- **Course list**: table on desktop (above 1220px), stacked cards on phones and narrow tablets
  (≤1220px). Row actions: **Edit**, **Duplicate**, **Publish / Hide**, **Feature / Unfeature**,
  **Delete**. The publish and featured actions are one-click toggles labelled for what they will
  do. A running, published course shows one teal "Running · published" badge; other states keep a
  second chip only when it adds information (e.g. Upcoming + Published, Draft + Not published).
  Featured sits beside the title with a screen-reader note that it is listed first on the public
  page. Dates always sit on two lines (start, then end) so a year never splits.
- **Bulk controls**: each row and card has a checkbox; the bulk bar reads "N courses selected" and
  offers a status select + **Apply status**, **Publish**, **Hide**, **Feature**, **Unfeature**,
  **Delete** (confirm names the count and courses), **Clear** and **Select all shown**, kept in
  sync with the header select-all (indeterminate on a partial pick). Bulk actions keep the
  selection and confirm the count in a toast.
- **Undo**: a single-level Undo bar appears after create, edit, duplicate, delete, quick toggles,
  bulk actions, import and reset, naming what will be undone and saying it stays available until
  the next change or reload. Undo restores the previous courses, edited flag/chip and selection
  (and removes the localStorage key again when the untouched sample data came back).
- **Keyboard shortcuts**: `/` focuses search, `N` opens New course when not typing,
  `Ctrl/⌘+S` or `Ctrl/⌘+Enter` saves the editor, `Esc` closes a dialog or cancels a confirmation.
  The footer **Keyboard shortcuts** button lists them in a dialog.
- **Limits**: the store holds at most 500 courses; saving a new one or duplicating at the cap is
  refused with a clear message. Import accepts files up to 8 MB (a pretty-printed 500-course export
  is about 2.6 MB); Export falls back to compact JSON if the pretty text would ever exceed that.
- **Skip link** jumps straight to the course list; the Reset button keeps a visible border.
- **Animated background**: the sign-in page and admin panel run the same animated ASCII gradient
  wash as the public site behind their content: every character cell samples the original
  shader's swirl/wave field and prints a monospace ASCII glyph whose density and teal tint follow
  the wash (bright cloud of dense glyphs, dark troughs fading to bare ink). Since v1.6.137 the
  frame is computed on the GPU (offscreen WebGL2: one fragment per cell evaluates the field, a
  second pass does the tone-LUT -> glyph-atlas lookup) and copied onto the visible 2D canvas with
  a single `drawImage` per frame; if WebGL2 or the shader is unavailable, or the context is lost,
  the original per-cell JavaScript renderer takes over (also selectable with `?bg=cpu`). The
  sign-in card is frosted glass over it and the admin's panels are translucent panes; a dark
  veil keeps text readable. Under reduced motion it draws one static frame, `?bg=0` returns the
  flat stage colour, and `?bg=gl` swaps in the original WebGL shader (`/assets/js/bg-gradient.js`).
- **Editor dialog**: every field in the data contract, inline validation tied with
  `aria-describedby` / `aria-invalid`, focus moves to the first invalid field, unsaved-changes
  confirm, focus returns to the trigger. New courses get a unique `crs_<slug>` id. Below 620px
  the dialog fills the screen with its own scrolling body and a pinned Cancel / Save footer.
- **Persistence**: `localStorage` key `nrm.academy.courses.v1`. Changes stay in that browser until
  exported; the chip in the top bar reads "Sample data" or "Edited — saved in this browser".
- **Copy JSON** puts the same pretty envelope on the clipboard (hidden-textarea fallback if the
  Clipboard API is unavailable or refused). **Export** downloads a `courses.json` in the same
  envelope as the seed file. **Import** validates the whole file first and reports every problem
  instead of half-importing. **Reset** restores the seed after an in-page confirmation.
- Admin browser code still uses no frameworks, no build step and no external requests. The repo
  now has one production dependency on Vercel (`@vercel/functions` for Routing Middleware) and
  runs on Node 22+; `puppeteer-core` remains a dev-only QA dependency.

## Sample data is placeholder

`academy/data/courses.json` has `"demo": true`. The eight courses, instructors, schedules, fees and
syllabi are **sample content** written to exercise the layouts — not real offerings. Replace them
by entering real courses in the admin panel and using **Export JSON**, or by editing the seed file
directly.

## Put real courses in

1. Open the admin panel and sign in with the configured username and password, then enter the
   real courses (or edit the seed file directly).
2. **Export JSON** → you get `courses.json` in the contract shape.
3. Replace `academy/data/courses.json` with that file (drop `"demo": true` once the content is
   real) and commit it.
4. The public page picks up whatever is `published` + `running` the next time it loads.

Without a backend, the public page always reads the file on disk — edits made only in an admin
browser are not visible to visitors until that exported file is put in place.

## Run the checks

```
node qa/academy-qa.mjs
```

Takes a couple of minutes (starts its own server on port 8140, drives headless Chrome, generates
ephemeral QA credentials in memory). It writes:

- `qa/academy-qa-report.md` — verdict + every check with evidence
- `qa/academy-qa-summary.json` — the same results as JSON
- `qa/evidence/academy/` — screenshots at 1440, 768 and 390, dialog shot, contrast + export samples

It includes server-gate, login-hardening, lockout, session-integrity, middleware-parity and
source-hygiene checks (A19–A24) alongside the public-page and admin editing checks, plus checks for
the visibility filter, all six sort keys and their direction toggle, one-click row toggles, bulk
selection and bulk actions, Undo, keyboard shortcuts and Copy JSON (A6b–A6g), and the animated
ASCII background plane behind the sign-in page and admin panel incl. reduced motion and `?bg=0` (A6h).

A separate human-style probe walks every control in the panel through real clicks, typing and file
choices on desktop and phone (`node qa/probes/admin-probe.mjs` while a local server runs on
`PROBE_BASE`, default `http://localhost:8099`); its screenshots and JSON report stay in `qa/.tmp/`.

Last run on 2026-12-21: **READY — 65 pass, 0 fail, 0 skipped.**

## What is deliberately not done yet

- No link from the main site's navigation, footer, sitemap or 404 page beyond the closing
  "See what's in session" call to action.
- No shared course database — the admin is still local-first in one browser. The public page
  reads the checked-in `academy/data/courses.json`; admin edits become public only when exported
  and committed. Authentication now protects the panel itself, but course storage remains
  browser-local.
- Rate limiting and session revocation are not distributed/durable (see **Honest limits** above).

## Who built what

Pixel — public courses page · Lin — admin panel · Ada — plan and data contract · Rigel —
acceptance QA harness · Lens — design critique · MausBot — integration, this README and handoff.
