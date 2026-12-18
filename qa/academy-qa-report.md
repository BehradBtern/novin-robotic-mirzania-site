# Academy preview — QA report

- Verdict: **READY** — 50 pass, 0 fail, 0 skipped
- Generated: 2026-12-18T10:48:34.684Z
- Build: `academy/courses.html` linked from the main site's closing "See available courses" CTA; `academy/admin/index.html` local preview
- Harness: `qa/academy-qa.mjs` · evidence: `qa/evidence/academy/`

## Checks

| Area | Check | Result | Detail |
| --- | --- | --- | --- |
| E1 | main-site wiring is limited to the closing "See available courses" CTA (desktop stage + phone footer); no old credit or Hangout left | PASS | {"modified":["qa/academy-qa-report.md","qa/academy-qa-summary.json","qa/academy-qa.mjs"],"mainModified":[],"missingMod":["assets/css/mobile.css","assets/css/style.css","assets/js/main.js","content.js","index.html"],"unexpected":[],"liveChecks":{"indexHeroLink":true,"indexFootLink":true,"contentCopy":true,"mainJsWiring":true,"styleWiring":true,"mobileWiring":true,"noOldCredit":true,"noHangout":true |
| P1 | public page renders exactly the 5 published running courses in spec order | PASS | {"expected":["Applied Robotics Foundations","Autonomous Drones: Flight & Control","Microcontrollers & Embedded C","Robot Vision with OpenCV","3D Design & Printing for Robotics"],"visualOrder":["Applied Robotics Foundations","Autonomous Drones: Flight & Control","Microcontrollers & Embedded C","Robot Vision with OpenCV","3D Design & Printing for Robotics"],"missing":[]} |
| P2 | upcoming / draft / ended courses are not on the public page | PASS | {"hidden":["Line-Follower Robots: Winter Sprint","ROS 2 for Mobile Robots","Intro to Robotics: Autumn Cohort"],"leaked":[]} |
| P3 | live summary line states the running count and term window | PASS | {"summary":"5 courses in session · Nov 2026 – Feb 2027"} |
| P4 | filter chips: All + each running level, one row, aria-pressed, filtering narrows the set to 2 of 5 | PASS | {"chips":[{"label":"All","pressed":"true"},{"label":"Beginner","pressed":"false"},{"label":"Intermediate","pressed":"false"}],"expectedChips":["All","Beginner","Intermediate"],"facet":"level","chipRows":1,"targetValue":"Beginner","filterCount":2,"pressedAfter":"true","statusText":"Showing 2 of 5 — Beginner · times Tehran (UTC+3:30)"} |
| P4b | All chip restores the full set | PASS | {"restored":5} |
| P5 | details expander is keyboard operable and exposes its expanded state | PASS | {"kind":"details","openOk":true,"closeOk":true,"ariaOk":true,"sample":"Safety, tools and the robotics workflow\nElectricity, breadboards and multimeters\nMicrocontroller inputs and outputs\nSensors: IR, ultrasonic and encoders\nDC motors, H-bridges and PWM speed control\nClosed-loop control and PID intuition\nChassis build and wiring milestone\nFinal rover challenge and demo "} |
| P6 | progress bars: visible "Session N of M", aria-valuenow/valuetext and fill width all report the same session | PASS | {"bars":[{"now":"7","min":"0","max":"12","label":"Applied Robotics Foundations progress","spoken":"Session 7 of 12","visible":"Session 7 of 12","fill":"58%"},{"now":"3","min":"0","max":"9","label":"Autonomous Drones: Flight & Control progress","spoken":"Session 3 of 9","visible":"Session 3 of 9","fill":"33%"},{"now":"4","min":"0","max":"10","label":"Microcontrollers & Embedded C progress","spoken" |
| P7 | seats state shows "3 seats left" (15/18) and "Full — enquire" (14/14), never negative or a promised waitlist | PASS | {"threeLeft":["3 seats left","4 seats left","3 seats left","4 seats left"],"full":["Full — enquire"],"negative":false,"mentionsWaitlist":false} |
| P8 | dates render as "21 Nov 2026", not raw ISO | PASS | {"isoHits":[],"has21Nov2026":true} |
| P11 | heading order h1 → h2 → h3, exactly one h1 | PASS | {"headings":[{"level":1,"text":"Courses in session"},{"level":2,"text":"Running courses"},{"level":3,"text":"Applied Robotics Foundations"},{"level":3,"text":"Autonomous Drones: Flight & Control"},{"level":3,"text":"Microcontrollers & Embedded C"},{"level":3,"text":"Robot Vision with OpenCV"},{"level":3,"text":"3D Design & Printing for Robotics"}],"jump":null} |
| P12 | lang=en, meta description, theme-color #17191B | PASS | {"lang":"en","description":"The courses running right now at Novin Robotic Mirzania, the institute for applied robotic","themeColor":"#17191B","title":"Courses in session — Novin Robotic Mirzania"} |
| P13 | footer closing link: "Enquire about a course →" to the main site contact (desktop /index.html#contact, phone /index.html#m-contact), Cormorant Garamond 600 19px+; no studio credit left | PASS | {"found":true,"links":2,"visibleCount":1,"text":"Enquire about a course →","href":"/index.html#contact","tag":"A","font":"\"Cormorant Garamond\", \"Iowan Old Style\", \"Palatino Linotype\", Palatino, Georgia, \"Times New Roman\", serif","weight":600,"fontSize":26.72,"color":"rgb(184, 196, 198)","inFooter":true,"horizontalOverflow":0,"selfLink":false,"legacyCredit":false,"cormorantLoaded":true} |
| P13b | only the lead course is featured, every grid row is completely filled, and card captions never touch their values | PASS | {"lay1440":{"cols":3,"rows":2,"cards":5,"filled":6,"featured":["Applied Robotics Foundations"],"collisions":[]},"lay768":{"cols":2,"rows":3,"cards":5,"filled":6,"featured":["Applied Robotics Foundations"],"collisions":[]},"lay390":{"cols":1,"rows":5,"cards":5,"filled":5,"featured":["Applied Robotics Foundations"],"collisions":[]}} |
| P19 | each card and the footer end with one quiet "Enquire →" link to the main site contact section (desktop #contact, phone #m-contact) | PASS | {"enquire":[{"title":"Applied Robotics Foundations","total":2,"visibleCount":1,"href":"/index.html#contact","label":"Enquire about Applied Robotics Foundations — contact Novin Robotic Mirzania","text":"Enquire →","target":""},{"title":"Autonomous Drones: Flight & Control","total":2,"visibleCount":1,"href":"/index.html#contact","label":"Enquire about Autonomous Drones: Flight & Control — contact No |
| P9 | no console errors, page errors or failed requests on the public page | PASS | [{"vp":"390x844","overflow":0,"errors":[],"pageerrors":[],"failed":[],"external":[]},{"vp":"768x1024","overflow":0,"errors":[],"pageerrors":[],"failed":[],"external":[]},{"vp":"1440x900","overflow":0,"errors":[],"pageerrors":[],"failed":[],"external":[]}] |
| P10 | no horizontal overflow at 390/768/1440 | PASS | [{"vp":"390x844","overflow":0},{"vp":"768x1024","overflow":0},{"vp":"1440x900","overflow":0}] |
| P17 | prefers-reduced-motion leaves the page static (no running/infinite animations) | PASS | {"running":[],"infinite":[]} |
| P14 | empty state when the running set is empty | PASS | {"text":"Skip to courses TEHRAN · WINTER TERM NOVIN ROBOTIC MIRZANIA — INSTITUTE FOR APPLIED ROBOTICS Courses in session What is running right now at the institute — the groups already meeting, week by week, at the bench, in the lab and online. 0 courses in session Running courses No courses are running at t"} |
| P15 | error state with Retry, and Retry recovers after the request succeeds | PASS | {"errorOk":true,"hasRetry":true,"recovered":true,"text":"Skip to courses TEHRAN · WINTER TERM NOVIN ROBOTIC MIRZANIA — INSTITUTE FOR APPLIED ROBOTICS Courses in session What is running right now at the institute — the groups already meeting, week by week, at the bench, in the "} |
| P16 | enrolled > capacity clamps seats to "Full — enquire", never negative | PASS | {"full":true,"neg":false,"seats":["4 seats left","3 seats left","4 seats left"]} |
| P20 | robust data: trimmed and prototype-named categories filter correctly; an impossible date (2026-02-30) is not rolled over to 2 Mar 2026 | PASS | {"edgeChips":["All","Robotics","Vision","__proto__","toString"],"dateOk":true,"protoShown":["Edge Course 5","Edge Course 6"],"visionShown":["Edge Course 3","Edge Course 4"]} |
| A1 | passcode gate is present and plainly labelled as a demo preview, not real security | PASS | {"hasInput":true,"text":"NOVIN ROBOTIC MIRZANIA — ACADEMY Course admin A preview gate for the standalone admin panel. It only keeps the page out of casual view — it is not real security. Real sign-in arrives with the backend. Access code Enter admin DEMO PREVIEW This admin is a local preview, not connected to a backend. The demo access code is"} |
| A1b | wrong passcode is rejected with a message and does not enter | PASS | {"stillGated":true,"errShown":true,"text":"NOVIN ROBOTIC MIRZANIA — ACADEMY Course admin A preview gate for the standalone admin panel. It only keeps the page out of casual view — it is not real security. Real sign-in arrives with the backend. Access code That code isn’t right. Chec"} |
| A2 | passcode 1405 enters the admin panel | PASS | {"text":"Skip to course list Course admin Novin Robotic Mirzania Sample data View public page → Sign out ACADEMY — LOCAL PREVIEW Courses Manage the public “Courses in session” page. Changes stay in this browser; nothing here is wired into the live site yet. Overview TOTAL COURSES 8 in this browser RUNNING · "} |
| A1c | admin gate and footer replace the studio credit with the "See available courses" link to /academy/courses.html | PASS | {"gateCta":{"text":"See available courses","href":"/academy/courses.html"},"adminCta":{"text":"See available courses","href":"/academy/courses.html","legacyCredit":false}} |
| A2b | session survives a refresh (sessionStorage) | PASS | {"sessionKept":true} |
| A4 | overview tiles match the seed (8 total / 5 running / 1 upcoming / 1 draft / 56 of 70 seats) | PASS | {"tiles":{"total":"8","running":"5","upcoming":"1","drafts":"1","enrolled":"56 / 70"},"tileRows":[{"key":"total","expected":"8","got":"8"},{"key":"running","expected":"5","got":"5"},{"key":"upcoming","expected":"1","got":"1"},{"key":"drafts","expected":"1","got":"1"},{"key":"enrolled","expected":"56 / 70","got":"56 / 70"}]} |
| A4b | data-state chip reads "Sample data" before any edit | PASS | {"chipBefore":"Sample data"} |
| A5 | search filters by instructor (Kaveh → 2 courses) | PASS | {"found":true,"searchVisible":["Robot Vision with OpenCV","ROS 2 for Mobile Robots"]} |
| A6 | status filter narrows to drafts, All restores | PASS | {"draftShown":true,"othersHidden":true} |
| A8 | create a course: save adds it to the list and the store (9 courses) | PASS | {"closed":true,"count":9,"id":"crs_qa-test-course","chipAfter":"Edited — saved in this browser","toast":"Created “QA Test Course” — saved in this browser.","updatedAt":"2026-12-18T10:48:05.303Z","fields":{"status":"running","published":true,"enrolled":5,"capacity":10,"startDate":"2027-05-01","endDate":"2027-07-01","days":["Sat"],"time":"16:00–18:00","planned":10,"completed":2},"saveOpenAfter":"dia |
| A8b | created course persists after reload; data-state chip says edited | PASS | {"inList":true,"count":9,"chip":"Edited — saved in this browser"} |
| A7 | empty title blocks save, shows an inline error tied by aria-describedby, and moves focus to the invalid field | PASS | {"validationOk":true,"focusOk":true,"invalid":{"id":"f-title","tag":"INPUT","describedby":"f-title-err","message":"Title is required.","errShown":true,"active":true},"formSummary":"Please fix 10 problems before saving: Title, Category, Summary, Description, Instructor, Class days, Time, Start date, End date, Location."} |
| A7b | enrolled > capacity is rejected with an inline error | PASS | {"overCapOk":true,"overCap":{"text":"Enrolled must be between 0 and capacity.","invalid":"true","active":true}} |
| A9 | edit a course, and the change survives a reload (same id) | PASS | {"dialogTitle":"Edit course","saveLabel":"Save changes","inList":true,"storedTitle":"QA Edited Course","afterReload":true,"id":"crs_qa-test-course"} |
| A10 | duplicate creates a new course with its own unique id | PASS | {"dupCount":10,"dupIdsUnique":true,"dupId":"crs_qa-edited-course","newIdPatternOk":true} |
| A11 | delete asks in an in-page confirmation (no native dialog), then removes the row | PASS | {"delOk":true,"nativeConfirm":false,"deletedCount":9,"confirmText":"Delete “QA Edited Course”? The course is removed from this browser. This can’t be undone — export a copy first if you might want it back. It is published and ru"} |
| A12 | export downloads a valid courses.json envelope containing the edits | PASS | {"shapeOk":true,"hasEdit":true,"fieldsOk":true,"name":null,"count":9} |
| A13 | malformed import is rejected with an in-page report and leaves the store unchanged | PASS | {"reportOpen":true,"reportText":"IMPORT Import failed “academy-import-bad.json” has 17 problems. Nothing was imported or changed — fix the file and try again. Course 1: id must look like crs_name-with-dashes (lowercase letters, digits and dashes; up to 80 characters) Course 1: category is required Course 1: level must be one of Beginner, Intermediate, Advanced or All levels Course 1: summary is re |
| A14 | a valid exported file imports cleanly after confirmation | PASS | {"confirmOpen":true,"count":9,"hasEdited":true} |
| A15 | reset restores the 8 seed courses after an in-page confirmation | PASS | {"confirmOpen":true,"confirmText":"Reset to sample data? This discards the 9 courses saved in this browser and restores the sample set from data/courses.json. It can’t be undo","storeCount":null} |
| A17 | Escape closes a clean dialog and focus returns to the "New course" trigger | PASS | {"escOk":true,"focusReturnOk":true} |
| A17b | Escape on a dirty dialog asks before discarding; "Keep editing" keeps it, "Discard" closes and returns focus | PASS | {"confirm1":"Discard unsaved changes? You’ve changed this course but haven’t saved it. Discard those changes and close the editor? Ke","stillEditing":true,"confirm2":true,"closedAfter":true,"focusAfter":{"tag":"BUTTON","id":"btn-new","text":"New course","cls":"btn btn--primary"}} |
| A16 | admin: no console/network errors and no horizontal overflow at 390 and 1440 | PASS | {"adminErr":{"errors":[],"pageerrors":[],"failed":[],"external":[]},"of1440":0,"of390":0,"phoneEntered":true,"phoneErr":{"errors":[],"pageerrors":[],"failed":[]}} |
| A3 | sign out returns to the passcode gate | PASS | {"found":true,"signOutOk":true} |
| A18 | the 500-course cap is enforced on save and duplicate, so the store can never become unreadable on reload | PASS | {"loaded":true,"startCount":500,"dupOk":true,"dupDetail":{"count":500,"toast":"This preview can hold at most 500 courses. Delete one before duplicating another."},"createOk":true,"createDetail":{"dialogOpen":true,"summary":{"text":"This preview can hold at most 500 courses. Delete one before adding another.","focused":true},"count":500}} |
| C1 | SPEC token contrast (body text >= 4.5:1, UI >= 3:1) | PASS | [{"pair":"ink-1 / stage","fg":"#F2F5F5","bg":"#17191B","ratio":16.08,"threshold":4.5,"pass":true},{"pair":"ink-1 / surface","fg":"#F2F5F5","bg":"#1F2225","ratio":14.58,"threshold":4.5,"pass":true},{"pair":"ink-2 / stage","fg":"#B8C4C6","bg":"#17191B","ratio":9.86,"threshold":4.5,"pass":true},{"pair":"ink-2 / surface","fg":"#B8C4C6","bg":"#1F2225","ratio":8.94,"threshold":4.5,"pass":true},{"pair":" |
| C2 | rendered text contrast on the public page (4.5:1 body, 3:1 large) | PASS | {"samples":8,"fails":[]} |
| C2 | rendered text contrast on the admin page (4.5:1 body, 3:1 large) | PASS | {"samples":21,"fails":[]} |

## Evidence

- `qa/evidence/academy/admin-1440x900-full.png`
- `qa/evidence/academy/admin-1440x900.png`
- `qa/evidence/academy/admin-390x844-full.png`
- `qa/evidence/academy/admin-390x844.png`
- `qa/evidence/academy/admin-dialog-1440x900.png`
- `qa/evidence/academy/contrast-admin.json`
- `qa/evidence/academy/contrast-public.json`
- `qa/evidence/academy/contrast.json`
- `qa/evidence/academy/export-sample.json`
- `qa/evidence/academy/git-state.json`
- `qa/evidence/academy/public-1440x900-full.png`
- `qa/evidence/academy/public-1440x900.png`
- `qa/evidence/academy/public-390x844-full.png`
- `qa/evidence/academy/public-390x844.png`
- `qa/evidence/academy/public-768x1024.png`
- `qa/evidence/academy/public-expanded-1440x900-full.png`
- `qa/evidence/academy/public-expanded-1440x900.png`
- `qa/evidence/academy/public-viewports.json`
