# Academy — courses page + course admin

**Status: live in production (v1.6.122) — public page linked from the main site.** The main site's
former studio credit is now a closing **"See available courses"** link to `academy/courses.html`
(desktop logo stage and phone footer, copy in `content.js`). On the courses page itself the footer
closes with **"Enquire about a course →"** to the main site contact section instead of linking back
to the page you are on. Everything else on the one-page site is untouched. The admin panel stays a
local-first preview at `/academy/admin/` (demo gate, data kept in the browser only, `noindex`); it
is reachable only by its direct address.

Two pages live here:

| Piece | File | What it does |
| --- | --- | --- |
| Public "Courses in session" page | `academy/courses.html` | Shows the courses running right now, read from `data/courses.json` |
| Course admin panel | `academy/admin/index.html` | Local-first editor for the same course list: create, edit, duplicate, delete, export, import, reset |
| Seed / sample data | `academy/data/courses.json` | 8 sample courses, marked `"demo": true` |
| Design + data contract | `academy/SPEC.md` | Tokens, fields, visibility rules, acceptance checklist |
| Acceptance QA | `qa/academy-qa.mjs` | 50 automated checks in headless Chrome |

## Open it locally

From the repo root:

```
node server.js
```

Then open:

- Public page — http://localhost:8080/academy/courses.html
- Admin panel — http://localhost:8080/academy/admin/index.html (demo access code **1405**)

On Vercel the same files sit at `/academy/courses` and `/academy/admin` (clean URLs). The public
page is linked from the main site's closing **"See available courses"** call to action (replacing
the old studio credit); the admin panel is reachable only by its direct address.

## What the public page shows

- Only courses with `"published": true` **and** `"status": "running"`. Drafts, upcoming and ended
  courses never appear. With the sample data that is 5 of 8 courses.
- `featured` courses first, then by start date. Only the lead card is featured (card 01 in the
  sample data) and it spans two columns on desktop / a full row on tablet, so the five cards fill
  their rows without holes; the "In focus" label lives on that card alone.
- Each card: category, level, title, summary, instructor, schedule (days + Tehran time), term dates,
  "Session N of M" with an accessible progress bar, seats state (`3 seats left` / `Full — enquire`,
  never negative), format and location, optional fee, an expandable **Details & syllabus**
  (`<details>`), and one quiet **Enquire →** link to the main site's contact section
  (`/index.html#contact` on desktop, `/index.html#m-contact` on phones).
- "Session N of M" is the session now in progress: `N = min(planned, completed + 1)`. The visible
  label, the bar fill, `aria-valuenow` and `aria-valuetext` all report the same N. There is no
  waitlist, so a full course says "Full — enquire" and the Enquire link is the next step.
- Filter chips with `aria-pressed`. The facet is chosen from the running set: category chips when at
  least two categories each hold two or more running courses, otherwise level chips
  (`Beginner`, `Intermediate`, `Advanced`, `All levels` in that order). With the sample data the
  categories are too thin, so the chips filter by level. A quiet status line says
  "Showing N of M — <facet> · times Tehran (UTC+3:30)".
- Whole-page empty state when nothing is running; an error state with a working **Retry** button if
  the JSON cannot be loaded.
- Same design language as the main site: dark stage `#17191B`, Cormorant Garamond, teal accent
  `#56C1C9`, hairline borders. Where the old studio credit used to sit, the footer closes with
  **Enquire about a course →** (Cormorant Garamond 600, 19–28px) to the main site's contact
  section — `/index.html#contact` on desktop, `/index.html#m-contact` on phones. Works at
  390 / 768 / 1440 with no horizontal overflow and no console errors. Card captions never collide
  with their values on phones (the label track is at least as wide as "Instructor").
- Linked from the main site, so it is indexable (no `robots noindex`).

## What the admin panel does

- **Preview gate**: access code `1405`, kept for the tab in `sessionStorage`. This is a demo gate,
  not real security — the page says so. Real sign-in needs a backend.
- **Overview tiles**: total, running + published, upcoming, drafts, enrolled / seats across running
  courses.
- **Toolbar**: search (title, instructor, category), status filter, **New course**, **Export JSON**,
  **Import JSON**, **Reset to sample data**.
- **Course list**: table on desktop, stacked cards on phones. Row actions: Edit, Duplicate, Delete.
  A running, published course shows one teal "Running · published" badge; other states keep a
  second chip only when it adds information (e.g. Upcoming + Published, Draft + Not published).
  Featured sits beside the title with a screen-reader note that it is listed first on the public
  page. Dates always sit on two lines (start, then end) so a year never splits.
- **Limits**: the store holds at most 500 courses; saving a new one or duplicating at the cap is
  refused with a clear message. Import accepts files up to 8 MB (a pretty-printed 500-course export
  is about 2.6 MB); Export falls back to compact JSON if the pretty text would ever exceed that.
- **Skip link** jumps straight to the course list; the Reset button keeps a visible border.
- **Editor dialog**: every field in the data contract, inline validation tied with
  `aria-describedby` / `aria-invalid`, focus moves to the first invalid field, unsaved-changes
  confirm, focus returns to the trigger. New courses get a unique `crs_<slug>` id.
- **Persistence**: `localStorage` key `nrm.academy.courses.v1`. Changes stay in that browser until
  exported; the chip in the top bar reads "Sample data" or "Edited — saved in this browser".
- **Export** downloads a `courses.json` in the same envelope as the seed file. **Import** validates
  the whole file first and reports every problem instead of half-importing. **Reset** restores the
  seed after an in-page confirmation.
- No frameworks, no build step, no new dependencies, no external requests.

## Sample data is placeholder

`academy/data/courses.json` has `"demo": true`. The eight courses, instructors, schedules, fees and
syllabi are **sample content** written to exercise the layouts — not real offerings. Replace them
by entering real courses in the admin panel and using **Export JSON**, or by editing the seed file
directly.

## Put real courses in

1. Open the admin panel, enter the real courses (or edit the seed file).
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

Takes about a minute (starts its own server on port 8140, drives headless Chrome). It writes:

- `qa/academy-qa-report.md` — verdict + every check with evidence
- `qa/academy-qa-summary.json` — the same results as JSON
- `qa/evidence/academy/` — screenshots at 1440, 768 and 390, dialog shot, contrast + export samples

Last run on 2026-12-18: **READY — 50 pass, 0 fail, 0 skipped.**

## What is deliberately not done yet

- No link from the main site's navigation, footer, sitemap or 404 page beyond the closing
  "See available courses" call to action.
- No backend, database or real authentication — the admin is local to one browser, and its
  demo access code is not a security boundary (the public page reads the checked-in
  `data/courses.json`; admin edits never leave the browser).

## Who built what

Pixel — public courses page · Lin — admin panel · Ada — plan and data contract · Rigel —
acceptance QA harness · Lens — design critique · MausBot — integration, this README and handoff.
