/* =========================================================================
   Academy — public "Courses in session" page.
   Reads academy/data/courses.json, keeps only published + running courses,
   and renders every string through DOM text nodes (never innerHTML).
   ========================================================================= */

(function () {
  "use strict";

  var DATA_URL = "/academy/data/courses.json";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var FORMAT_LABELS = { onsite: "On site", online: "Online", hybrid: "Hybrid" };

  var grid = document.getElementById("grid");
  var chipsBox = document.getElementById("chips");
  var filterStatus = document.getElementById("filter-status");
  var statePanel = document.getElementById("state");
  var ledgerCount = document.getElementById("ledger-count");
  var ledgerWindow = document.getElementById("ledger-window");
  var ledgerSep = document.getElementById("ledger-sep");
  var ledgerTz = document.getElementById("ledger-tz");

  var allCourses = [];
  var running = [];
  var activeFilter = "All";
  var filterFacet = "level"; /* "category" or "level" — decided in buildChips() */
  var LEVEL_ORDER = ["Beginner", "Intermediate", "Advanced", "All levels"];
  var firstPaint = true;
  var loadToken = 0;

  /* ---------- small helpers ---------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function plural(n, one, many) {
    return n === 1 ? one : many;
  }

  function parseDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return null;
    var y = Number(m[1]);
    var mo = Number(m[2]);
    var day = Number(m[3]);
    if (y < 1000) return null;
    var d = new Date(y, mo - 1, day);
    /* Reject dates the calendar would roll over (e.g. 2026-02-30 -> 2 Mar). */
    if (isNaN(d.getTime()) || d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) {
      return null;
    }
    return d;
  }

  function labelOf(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  /* Non-breaking spaces keep a date ("21 Nov 2026") together in the 2x2 key
     facts, so a range only ever breaks at its dash, never after the day. */
  var NBSP = "\u00A0";

  function formatDate(iso) {
    var d = parseDate(iso);
    if (!d) return "";
    return d.getDate() + NBSP + MONTHS[d.getMonth()] + NBSP + d.getFullYear();
  }

  function formatMonth(iso) {
    var d = parseDate(iso);
    if (!d) return "";
    return MONTHS[d.getMonth()] + NBSP + d.getFullYear();
  }

  function joinDays(days) {
    if (!Array.isArray(days) || !days.length) return "";
    var clean = days.filter(function (d) { return typeof d === "string" && d; });
    if (!clean.length) return "";
    if (clean.length === 1) return clean[0];
    if (clean.length === 2) return clean[0] + " & " + clean[1];
    return clean.slice(0, -1).join(", ") + " & " + clean[clean.length - 1];
  }

  function toCount(value) {
    var n = Number(value);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  /* ---------- ledger ---------- */

  function setLedger(count, term) {
    ledgerCount.textContent = count + " " + plural(count, "course", "courses") +
      " in session";

    if (term) {
      ledgerWindow.textContent = term;
      ledgerWindow.hidden = false;
      ledgerSep.hidden = false;
    } else {
      ledgerWindow.textContent = "";
      ledgerWindow.hidden = true;
      ledgerSep.hidden = true;
    }

    /* The timezone note lives in the ledger, once, whenever there are
       courses to read times for. */
    ledgerTz.hidden = !term;
  }

  function termWindow(courses) {
    var starts = [];
    var ends = [];
    courses.forEach(function (c) {
      if (parseDate(c.startDate)) starts.push(c.startDate);
      if (parseDate(c.endDate)) ends.push(c.endDate);
    });
    if (!starts.length || !ends.length) return "";

    starts.sort();
    ends.sort();
    var first = formatMonth(starts[0]);
    var last = formatMonth(ends[ends.length - 1]);
    return first === last ? first : first + " – " + last;
  }

  /* ---------- chips ---------- */

  function facetValues(courses, facet) {
    var seen = new Map();
    var list = [];
    courses.forEach(function (c) {
      var value = facet === "category" ? labelOf(c.category) : labelOf(c.level);
      if (value && !seen.has(value)) {
        seen.set(value, true);
        list.push(value);
      }
    });
    if (facet === "level") {
      list.sort(function (a, b) {
        var ai = LEVEL_ORDER.indexOf(a);
        var bi = LEVEL_ORDER.indexOf(b);
        if (ai === -1 && bi === -1) return a.localeCompare(b);
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      });
    }
    return list;
  }

  /* With a small catalogue most categories hold one course, so a chip per
     category would each return a single card. Use categories once at least
     two of them have two or more running courses; otherwise filter by level,
     which always splits a real set. */
  function chooseFacet() {
    var counts = new Map();
    running.forEach(function (c) {
      var cat = labelOf(c.category);
      if (cat) counts.set(cat, (counts.get(cat) || 0) + 1);
    });
    var multi = 0;
    counts.forEach(function (n) { if (n >= 2) multi += 1; });
    return multi >= 2 ? "category" : "level";
  }

  function buildChips() {
    filterFacet = chooseFacet();
    var values = facetValues(running, filterFacet);
    chipsBox.replaceChildren();

    if (values.length < 2) {
      chipsBox.hidden = true;
      activeFilter = "All";
      return;
    }

    chipsBox.setAttribute("aria-label",
      filterFacet === "category" ? "Filter courses by category" : "Filter courses by level");

    if (activeFilter !== "All" && values.indexOf(activeFilter) === -1) {
      activeFilter = "All";
    }

    ["All"].concat(values).forEach(function (value) {
      var button = el("button", "chip", value);
      button.type = "button";
      button.setAttribute("aria-pressed", String(value === activeFilter));
      button.addEventListener("click", function () {
        if (activeFilter === value) return;
        activeFilter = value;
        syncChips();
        renderCards();
      });
      chipsBox.appendChild(button);
    });

    chipsBox.hidden = false;
  }

  function syncChips() {
    var buttons = chipsBox.querySelectorAll(".chip");
    for (var i = 0; i < buttons.length; i += 1) {
      var pressed = buttons[i].textContent === activeFilter;
      buttons[i].setAttribute("aria-pressed", String(pressed));
    }
  }

  function matchesFilter(course) {
    if (activeFilter === "All") return true;
    var value = filterFacet === "category" ? labelOf(course.category) : labelOf(course.level);
    return value === activeFilter;
  }

  /* ---------- card ---------- */

  /* the instructor stays a quiet byline above the key facts */
  function metaRow(label, value) {
    if (!value) return null;
    var row = el("div", "card__row");
    row.appendChild(el("dt", null, label));
    row.appendChild(el("dd", null, value));
    return row;
  }

  /* key facts: one cell of the card's 2x2 grid (micro-label over a 17px value) */
  function factCell(label, value) {
    if (!value) return null;
    var cell = el("div", "card__fact");
    cell.appendChild(el("dt", null, label));
    cell.appendChild(el("dd", null, value));
    return cell;
  }

  function buildCard(course, index, animate) {
    var card = el("article", "card" + (course.featured === true ? " card--featured" : "") +
      (animate ? " card--in" : ""));
    /* clear glass pane (the main page's grouped glass): an optical layer
       (soft blur + veil) and the white-wash face with its teal corner light and
       pointer pool, both under the edge scatter and the content (academy.css) */
    var lens = el("span", "card__lens");
    lens.setAttribute("aria-hidden", "true");
    card.appendChild(lens);
    var tint = el("span", "card__tint");
    tint.setAttribute("aria-hidden", "true");
    card.appendChild(tint);
    var catLabel = labelOf(course.category);
    var levelLabel = labelOf(course.level);
    card.dataset.courseId = course.id || "";
    if (catLabel) card.dataset.category = catLabel;
    if (levelLabel) card.dataset.level = levelLabel;

    /* top line: running order number + category/level */
    var top = el("div", "card__top");
    top.appendChild(el("p", "card__index", String(index + 1).padStart(2, "0")));

    var tags = el("p", "card__tags");
    if (course.featured === true) tags.appendChild(el("span", "card__flag", "In focus"));
    if (catLabel) {
      if (tags.childNodes.length) tags.appendChild(el("span", "card__sep", "·"));
      tags.appendChild(el("span", "card__cat", catLabel));
    }
    if (levelLabel) {
      if (tags.childNodes.length) tags.appendChild(el("span", "card__sep", "·"));
      tags.appendChild(el("span", null, levelLabel));
    }
    top.appendChild(tags);
    card.appendChild(top);

    card.appendChild(el("h3", "card__title", course.title || "Untitled course"));
    if (course.summary) card.appendChild(el("p", "card__summary", course.summary));

    /* facts: instructor as a byline, then the four key facts in a 2x2 grid */
    var meta = el("dl", "card__meta");
    var instructorRow = metaRow("Instructor", course.instructor);
    if (instructorRow) meta.appendChild(instructorRow);

    var schedule = course.schedule || {};
    var days = joinDays(schedule.days);
    var time = typeof schedule.time === "string" ? schedule.time.trim() : "";
    /* Tehran time is stated once in the ledger note instead of on every
       card; the schedule itself stays days + 24h time. */
    var scheduleText = [days, time].filter(Boolean).join(" · ");

    var format = FORMAT_LABELS[course.format] || (course.format ? String(course.format) : "");
    var formatText = [format, course.location].filter(Boolean).join(" · ");
    var termText = [formatDate(course.startDate), formatDate(course.endDate)]
      .filter(Boolean).join(" — ");
    var feeText = typeof course.fee === "string" ? course.fee.trim() : "";

    [
      ["Schedule", scheduleText],
      ["Term", termText],
      ["Format", formatText],
      ["Fee", feeText]
    ].forEach(function (pair) {
      var cell = factCell(pair[0], pair[1]);
      if (cell) meta.appendChild(cell);
    });
    card.appendChild(meta);

    /* progress + seats */
    var planned = toCount(course.sessions && course.sessions.planned);
    var completedRaw = course.sessions ? Number(course.sessions.completed) : 0;
    var completed = isFinite(completedRaw) && completedRaw > 0
      ? Math.min(planned, Math.floor(completedRaw))
      : 0;
    var current = Math.min(planned, completed + 1);

    var capacity = toCount(course.capacity) || 1;
    var enrolledRaw = Number(course.enrolled);
    var enrolled = isFinite(enrolledRaw) && enrolledRaw > 0
      ? Math.min(capacity, Math.floor(enrolledRaw))
      : 0;
    var seatsLeft = Math.max(0, capacity - enrolled);

    if (planned) {
      var status = el("div", "card__status");
      var head = el("div", "card__statushead");
      head.appendChild(el("p", "card__session",
        "Session " + current + " of " + planned));

      var seats = el("p", "card__seats");
      if (seatsLeft === 0) {
        seats.classList.add("card__seats--full");
        /* No waitlist exists yet, so say only what is true. */
        seats.textContent = "Full — enquire";
      } else {
        if (seatsLeft <= 3) seats.classList.add("card__seats--low");
        seats.textContent = seatsLeft + " " + plural(seatsLeft, "seat", "seats") + " left";
      }
      head.appendChild(seats);
      status.appendChild(head);

      var bar = el("div", "bar");
      bar.setAttribute("role", "progressbar");
      bar.setAttribute("aria-label", (course.title || "Course") + " progress");
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", String(planned));
      /* The visible label says "Session N of M" (the session now in progress),
         so the fill and the spoken value report the same number. */
      bar.setAttribute("aria-valuenow", String(current));
      bar.setAttribute("aria-valuetext", "Session " + current + " of " + planned);

      var fill = el("span", "bar__fill");
      fill.style.width = Math.round((current / planned) * 100) + "%";
      bar.appendChild(fill);
      status.appendChild(bar);
      card.appendChild(status);
    }

    /* details & syllabus */
    var details = el("details", "card__details");
    details.appendChild(el("summary", null, "Details & syllabus"));

    var body = el("div", "card__body");
    if (course.description) {
      body.appendChild(el("p", "card__description", course.description));
    }

    if (Array.isArray(course.syllabus) && course.syllabus.length) {
      var list = el("ol", "syllabus");
      course.syllabus.forEach(function (topic) {
        if (typeof topic === "string" && topic.trim()) {
          list.appendChild(el("li", null, topic.trim()));
        }
      });
      if (list.childNodes.length) body.appendChild(list);
    }

    if (course.language) {
      body.appendChild(el("p", "card__note", "Language: " + course.language));
    }

    details.appendChild(body);
    card.appendChild(details);

    /* one quiet next step: the main site's contact section. The desktop and
       phone editions use different anchors, so both links ship and CSS shows
       the one that matches the current edition. */
    var enquire = el("p", "card__enquire");
    enquire.appendChild(enquireLink("/index.html#contact", "to-desktop", course.title));
    enquire.appendChild(enquireLink("/index.html#m-contact", "to-mobile", course.title));
    card.appendChild(enquire);

    return card;
  }

  function enquireLink(href, editionClass, title) {
    var link = el("a", "card__enquire-link " + editionClass);
    link.href = href;
    link.setAttribute("aria-label",
      "Enquire about " + (title || "this course") + " — contact Novin Robotic Mirzania");
    /* British spelling throughout the academy (catalogue, programme, colour),
       and the same "Enquire about ..." opening as the footer link. */
    link.appendChild(document.createTextNode("Enquire about this course "));
    var arrow = el("span", "card__enquire-arrow", "→");
    arrow.setAttribute("aria-hidden", "true");
    link.appendChild(arrow);
    return link;
  }

  /* ---------- render ---------- */

  function renderCards() {
    clearLit();
    var list = running.filter(matchesFilter);

    var animate = firstPaint;
    firstPaint = false;

    var nodes = list.map(function (course) {
      return buildCard(course, running.indexOf(course), animate);
    });

    if (!nodes.length) {
      var empty = el("div", "state state--inline");
      empty.appendChild(el("p", "state__title", "No courses match this filter"));
      empty.appendChild(el("p", "state__text",
        "No group is running at this " + (filterFacet === "category" ? "category" : "level") + " right now."));
      var actions = el("div", "state__actions");
      var showAll = el("button", "button", "Show all courses");
      showAll.type = "button";
      showAll.addEventListener("click", function () {
        activeFilter = "All";
        syncChips();
        renderCards();
      });
      actions.appendChild(showAll);
      empty.appendChild(actions);
      nodes.push(empty);
    }

    grid.replaceChildren.apply(grid, nodes);
    grid.setAttribute("aria-busy", "false");

    if (activeFilter === "All") {
      /* Nothing is filtered, so the toolbar needs no status line; the ledger
         above already carries the count, the term and the timezone note. */
      filterStatus.textContent = "";
      filterStatus.hidden = true;
    } else {
      filterStatus.textContent = "Showing " + list.length + " of " + running.length +
        " — " + activeFilter;
      filterStatus.hidden = false;
    }
  }

  function showPageEmpty() {
    grid.replaceChildren();
    grid.setAttribute("aria-busy", "false");
    chipsBox.hidden = true;
    filterStatus.textContent = "";
    filterStatus.hidden = true;
    setLedger(0, "");

    statePanel.hidden = false;
    statePanel.replaceChildren();
    statePanel.appendChild(el("p", "state__title",
      "No courses are running at the moment — check back soon."));
    statePanel.appendChild(el("p", "state__text",
      "Only groups that are meeting right now appear on this page."));
  }

  function showError() {
    grid.replaceChildren();
    grid.setAttribute("aria-busy", "false");
    chipsBox.hidden = true;
    filterStatus.textContent = "";
    filterStatus.hidden = true;
    ledgerCount.textContent = "Course list unavailable";
    ledgerWindow.hidden = true;
    ledgerSep.hidden = true;
    ledgerTz.hidden = true;

    statePanel.hidden = false;
    statePanel.replaceChildren();
    statePanel.appendChild(el("p", "state__title",
      "The course list could not be loaded"));
    statePanel.appendChild(el("p", "state__text",
      "The academy data did not respond. Check your connection and try again."));

    var actions = el("div", "state__actions");
    var retry = el("button", "button", "Retry");
    retry.type = "button";
    retry.addEventListener("click", function () {
      retry.disabled = true;
      load();
    });
    actions.appendChild(retry);
    statePanel.appendChild(actions);
  }

  function showLoading() {
    statePanel.hidden = true;
    statePanel.replaceChildren();
    grid.replaceChildren();
    grid.setAttribute("aria-busy", "true");
    ledgerCount.textContent = "Loading courses…";
    ledgerWindow.hidden = true;
    ledgerSep.hidden = true;
    ledgerTz.hidden = true;
    filterStatus.textContent = "";
    filterStatus.hidden = true;
  }

  /* ---------- data ---------- */

  function visibleCourses(courses) {
    return courses
      .filter(function (c) {
        return c && typeof c === "object" &&
          c.published === true && c.status === "running";
      })
      .sort(function (a, b) {
        var af = a.featured === true ? 0 : 1;
        var bf = b.featured === true ? 0 : 1;
        if (af !== bf) return af - bf;

        var ad = typeof a.startDate === "string" ? a.startDate : "";
        var bd = typeof b.startDate === "string" ? b.startDate : "";
        if (ad !== bd) return ad < bd ? -1 : 1;

        return String(a.title || "").localeCompare(String(b.title || ""));
      });
  }

  function load() {
    var token = (loadToken += 1);
    showLoading();

    fetch(DATA_URL, { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (data) {
        if (token !== loadToken) return;
        if (!data || !Array.isArray(data.courses)) {
          throw new Error("Unexpected course file");
        }

        allCourses = data.courses;
        running = visibleCourses(allCourses);

        if (!running.length) {
          showPageEmpty();
          return;
        }

        statePanel.hidden = true;
        statePanel.replaceChildren();
        setLedger(running.length, termWindow(running));
        buildChips();
        renderCards();
      })
      .catch(function () {
        if (token !== loadToken) return;
        running = [];
        showError();
      });
  }

  /* ---------- Liquid Glass light tracking ---------- */

  /* Clear glass cards: a fine pointer glides the soft light pool across the
     pane and the glint around the hairline rim through --lg-x / --lg-y.
     Coarse pointers and reduced motion keep the still glass. */
  var litCard = null;
  var finePointer = window.matchMedia
    ? window.matchMedia("(hover: hover) and (pointer: fine)")
    : null;
  var calmMotion = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

  function clearLit() {
    if (litCard) litCard.classList.remove("card--lit");
    litCard = null;
  }

  function moveLit(event) {
    if (calmMotion && calmMotion.matches) return;
    if (finePointer && !finePointer.matches) return;
    var target = event.target;
    var card = target && target.closest
      ? target.closest("#grid .card")
      : null;
    if (!card) {
      clearLit();
      return;
    }
    if (card !== litCard) {
      clearLit();
      litCard = card;
      card.classList.add("card--lit");
    }
    var rect = card.getBoundingClientRect();
    card.style.setProperty("--lg-x", Math.round(event.clientX - rect.left) + "px");
    card.style.setProperty("--lg-y", Math.round(event.clientY - rect.top) + "px");
  }

  grid.addEventListener("pointermove", moveLit, { passive: true });
  grid.addEventListener("pointerleave", clearLit, { passive: true });
  grid.addEventListener("pointercancel", clearLit, { passive: true });

  load();
})();
