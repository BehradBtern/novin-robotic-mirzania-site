/* =========================================================================
   Academy — Course admin (local-first editor).

   Everything here is deliberately dependency-free ES2019. The panel itself is
   gated on the server (signed HttpOnly session cookie); this file holds no
   credentials and no client-side unlock flag. Course data is kept in this
   browser only:
     - localStorage key  nrm.academy.courses.v1  (the full courses.json envelope)
     - memory fallback when storage is unavailable (with a visible notice)

   Security notes:
     - Session state is owned by the server (/api/auth/session, /api/auth/logout).
       If the session is missing or expired, this script redirects to the sign-in
       page before showing any admin data.
     - Every user-entered or imported string is rendered with textContent /
       DOM nodes. There is no innerHTML in this file on purpose.
     - Stored data and imported files are treated as untrusted: both go through
       the same validateEnvelope() before they are shown or saved, and an
       invalid import changes nothing.
   ========================================================================= */

(function () {
  'use strict';

  /* ------------------------------------------------------------ constants */

  var STORAGE_KEY = 'nrm.academy.courses.v1';
  var LOGIN_URL = '/academy/admin/login';
  var SESSION_URL = '/api/auth/session';
  var LOGOUT_URL = '/api/auth/logout';
  var SEED_URL = '/academy/data/courses.json';
  var DEFAULT_INSTITUTE = 'Novin Robotic Mirzania';
  /* 8 MB, so a pretty-printed export of the largest allowed store (500
     courses, about 2.6 MB) can always be imported back. */
  var MAX_IMPORT_BYTES = 8 * 1024 * 1024;
  var MAX_COURSES = 500;
  var MAX_REPORT_ITEMS = 200;

  var DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  var LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'All levels'];
  var FORMATS = ['onsite', 'online', 'hybrid'];
  var STATUSES = ['draft', 'upcoming', 'running', 'ended'];
  var STATUS_LABEL = { draft: 'Draft', upcoming: 'Upcoming', running: 'Running', ended: 'Ended' };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* Sensible starting direction for each sort; the arrow button reverses it. */
  var SORT_DEFAULTS = { 'default': 'asc', title: 'asc', start: 'asc', updated: 'desc', enrollment: 'desc', seats: 'asc' };
  var NARROW_QUERY = '(max-width: 1220px)';

  var ID_RE = /^crs_[a-z0-9-]+$/;
  var TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)–([01]\d|2[0-3]):([0-5]\d)$/;
  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

  var LIMITS = {
    idMax: 80,
    titleMin: 2,
    titleMax: 120,
    categoryMax: 40,
    summaryMax: 240,
    descriptionMax: 2000,
    instructorMax: 80,
    locationMax: 100,
    languageMax: 40,
    feeMax: 60,
    daysMax: 7,
    plannedMax: 365,
    capacityMax: 100000,
    syllabusMax: 12,
    syllabusItemMax: 160
  };

  /* Which form controls belong to each validation field, and where its
     inline error message lives. Field keys mirror the data contract. */
  var FIELD_CONTROLS = {
    title: ['f-title'],
    category: ['f-category'],
    level: ['f-level'],
    summary: ['f-summary'],
    description: ['f-description'],
    instructor: ['f-instructor'],
    language: ['f-language'],
    'schedule.days': ['f-day-sat', 'f-day-sun', 'f-day-mon', 'f-day-tue', 'f-day-wed', 'f-day-thu', 'f-day-fri'],
    'schedule.time': ['f-time'],
    startDate: ['f-start'],
    endDate: ['f-end'],
    'sessions.planned': ['f-planned'],
    'sessions.completed': ['f-completed'],
    capacity: ['f-capacity'],
    enrolled: ['f-enrolled'],
    format: ['f-format'],
    location: ['f-location'],
    fee: ['f-fee'],
    syllabus: ['f-syllabus'],
    status: ['f-status']
  };
  var FIELD_ERRORS = {
    title: 'f-title-err',
    category: 'f-category-err',
    level: 'f-level-err',
    summary: 'f-summary-err',
    description: 'f-description-err',
    instructor: 'f-instructor-err',
    language: 'f-language-err',
    'schedule.days': 'f-days-err',
    'schedule.time': 'f-time-err',
    startDate: 'f-start-err',
    endDate: 'f-end-err',
    'sessions.planned': 'f-planned-err',
    'sessions.completed': 'f-completed-err',
    capacity: 'f-capacity-err',
    enrolled: 'f-enrolled-err',
    format: 'f-format-err',
    location: 'f-location-err',
    fee: 'f-fee-err',
    syllabus: 'f-syllabus-err',
    status: 'f-status-err'
  };
  var FIELD_LABELS = {
    title: 'Title',
    category: 'Category',
    level: 'Level',
    summary: 'Summary',
    description: 'Description',
    instructor: 'Instructor',
    language: 'Language',
    'schedule.days': 'Class days',
    'schedule.time': 'Time',
    startDate: 'Start date',
    endDate: 'End date',
    'sessions.planned': 'Sessions planned',
    'sessions.completed': 'Sessions completed',
    capacity: 'Capacity',
    enrolled: 'Enrolled',
    format: 'Format',
    location: 'Location',
    fee: 'Fee',
    syllabus: 'Syllabus',
    status: 'Status'
  };

  /* ------------------------------------------------------------ small utils */

  function $(id) { return document.getElementById(id); }

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function nowIso() { return new Date().toISOString(); }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }

  function assign(target) {
    for (var i = 1; i < arguments.length; i++) {
      var source = arguments[i];
      Object.keys(source).forEach(function (k) { target[k] = source[k]; });
    }
    return target;
  }

  function stripBom(text) { return text.charAt(0) === '\uFEFF' ? text.slice(1) : text; }

  /* Minimal DOM builder. Strings always become text nodes, never markup. */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (name) {
        var v = attrs[name];
        if (v === null || v === undefined || v === false) return;
        if (name === 'class') el.className = v;
        else if (name === 'text') el.textContent = v;
        else if (name === 'dataset') {
          Object.keys(v).forEach(function (dk) { el.dataset[dk] = v[dk]; });
        } else if (v === true) el.setAttribute(name, '');
        else el.setAttribute(name, String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined || child === false) continue;
      if (Array.isArray(child)) {
        for (var j = 0; j < child.length; j++) {
          if (child[j] === null || child[j] === undefined || child[j] === false) continue;
          el.appendChild(child[j].nodeType ? child[j] : document.createTextNode(String(child[j])));
        }
      } else {
        el.appendChild(child.nodeType ? child : document.createTextNode(String(child)));
      }
    }
    return el;
  }

  function normalizeSearch(s) {
    var out = String(s === null || s === undefined ? '' : s).toLowerCase();
    try { out = out.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* very old engines */ }
    return out.replace(/\s+/g, ' ').trim();
  }

  /* ------------------------------------------------------------- dates/time */

  function daysInMonth(y, mo) {
    var table = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (mo === 2 && ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0)) return 29;
    return table[mo - 1];
  }

  /* Strict real calendar date in YYYY-MM-DD form ("2026-02-30" is rejected). */
  function isRealDate(s) {
    if (typeof s !== 'string') return false;
    var m = DATE_RE.exec(s);
    if (!m) return false;
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var d = parseInt(m[3], 10);
    if (y < 1900 || y > 2200) return false;
    if (mo < 1 || mo > 12) return false;
    return d >= 1 && d <= daysInMonth(y, mo);
  }

  /* 2026-11-21 -> "21 Nov 2026" (people read dates, not raw ISO). */
  function formatDate(iso) {
    var m = typeof iso === 'string' ? DATE_RE.exec(iso) : null;
    if (!m) return String(iso === null || iso === undefined ? '' : iso);
    return parseInt(m[3], 10) + ' ' + MONTHS[parseInt(m[2], 10) - 1] + ' ' + m[1];
  }

  function dateRange(c) { return formatDate(c.startDate) + ' – ' + formatDate(c.endDate); }

  /* Saved-at stamp for the editor header, shown in Tehran time. */
  function formatDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso === null || iso === undefined ? '' : iso);
    try {
      var parts = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran'
      }).formatToParts(d);
      var map = {};
      parts.forEach(function (p) { map[p.type] = p.value; });
      var hh = map.hour === '24' ? '00' : map.hour;
      return parseInt(map.day, 10) + ' ' + map.month + ' ' + map.year + ', ' + hh + ':' + map.minute + ' Tehran time';
    } catch (e) {
      return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    }
  }

  /* "9:00-12:00", "09:00 – 12:00", "09.00 to 12.00" -> "09:00–12:00".
     Anything that does not look like two clock times is returned trimmed so
     validation can explain what is wrong. */
  function normalizeTime(raw) {
    if (typeof raw !== 'string') return '';
    var s = raw.trim().replace(/\s+/g, ' ');
    var m = /^(\d{1,2})[:.](\d{2}) ?(?:-|–|—|−|to) ?(\d{1,2})[:.](\d{2})$/i.exec(s);
    if (!m) return s;
    return pad2(parseInt(m[1], 10)) + ':' + m[2] + '–' + pad2(parseInt(m[3], 10)) + ':' + m[4];
  }

  function timeToMinutes(hhmm) {
    var p = hhmm.split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }

  /* Whole numbers only. Empty, decimals, "12 seats" and booleans are NaN. */
  function toInt(v) {
    if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
    if (typeof v === 'string') {
      var s = v.trim();
      if (!/^-?\d+$/.test(s)) return NaN;
      var n = parseInt(s, 10);
      return n >= -9007199254740991 && n <= 9007199254740991 ? n : NaN;
    }
    return NaN;
  }

  function intOf(v) { return (typeof v === 'number' && Number.isInteger(v)) ? v : NaN; }

  /* ------------------------------------------------------------- validation */

  function checkText(value, label, opts) {
    if (value === undefined || value === null) return label + ' is required';
    if (typeof value !== 'string') return label + ' must be text';
    var v = value.trim();
    if (opts.required && v === '') return label + ' is required';
    if (opts.min && v.length < opts.min) return label + ' must be at least ' + opts.min + ' characters';
    if (v.length > opts.max) return label + ' must be ' + opts.max + ' characters or fewer';
    return null;
  }

  /* Validates one raw course object against the data contract.
     Returns [{ field, msg }]. Messages are lowercase clauses that read well
     both after "Course 3: " (import) and inside the form (sentence-cased).
     idSeen is optional; when given, ids are registered in it so duplicates are
     reported against the earlier course. */
  function validateCourse(raw, index, idSeen) {
    var errs = [];
    function add(field, msg) { errs.push({ field: field, msg: msg }); }

    if (!isObj(raw)) { add('', 'course must be an object'); return errs; }

    /* id */
    if (typeof raw.id !== 'string' || !ID_RE.test(raw.id) || raw.id.length > LIMITS.idMax) {
      add('id', 'id must look like crs_name-with-dashes (lowercase letters, digits and dashes; up to ' + LIMITS.idMax + ' characters)');
    } else if (idSeen) {
      if (Object.prototype.hasOwnProperty.call(idSeen, raw.id)) {
        add('id', 'id "' + raw.id + '" is already used by course ' + idSeen[raw.id]);
      } else {
        idSeen[raw.id] = index + 1;
      }
    }

    /* text fields */
    var m;
    m = checkText(raw.title, 'title', { required: true, min: LIMITS.titleMin, max: LIMITS.titleMax });
    if (m) add('title', m);

    m = checkText(raw.category, 'category', { required: true, max: LIMITS.categoryMax });
    if (m) add('category', m);

    if (LEVELS.indexOf(raw.level) === -1) add('level', 'level must be one of Beginner, Intermediate, Advanced or All levels');

    m = checkText(raw.summary, 'summary', { required: true, max: LIMITS.summaryMax });
    if (m) add('summary', m);

    m = checkText(raw.description, 'description', { required: true, max: LIMITS.descriptionMax });
    if (m) add('description', m);

    m = checkText(raw.instructor, 'instructor', { required: true, max: LIMITS.instructorMax });
    if (m) add('instructor', m);

    /* schedule */
    if (!isObj(raw.schedule)) {
      add('schedule', 'schedule must include days, time and timezone');
    } else {
      var s = raw.schedule;
      if (!Array.isArray(s.days)) {
        add('schedule.days', 'class days must be a list of days (Sat, Sun, Mon, Tue, Wed, Thu, Fri)');
      } else if (s.days.length === 0) {
        add('schedule.days', 'class days must include at least one day');
      } else {
        if (s.days.length > LIMITS.daysMax) add('schedule.days', 'class days can list at most ' + LIMITS.daysMax + ' days');
        var seenDays = {};
        for (var i = 0; i < s.days.length; i++) {
          var d = s.days[i];
          if (typeof d !== 'string' || DAYS.indexOf(d) === -1) {
            add('schedule.days', 'class days has an unknown day ' + JSON.stringify(d) + ' (use Sat, Sun, Mon, Tue, Wed, Thu or Fri)');
          } else if (seenDays[d]) {
            add('schedule.days', 'class days lists ' + d + ' more than once');
          } else {
            seenDays[d] = true;
          }
        }
      }
      var tv = typeof s.time === 'string' ? normalizeTime(s.time) : '';
      var tm = TIME_RE.exec(tv);
      if (tv === '') add('schedule.time', 'time is required, e.g. 16:00–18:00');
      else if (!tm) add('schedule.time', 'time must be a 24-hour range with an en dash, e.g. 16:00–18:00');
      else if (timeToMinutes(tm[3] + ':' + tm[4]) <= timeToMinutes(tm[1] + ':' + tm[2])) add('schedule.time', 'time must end after it starts');
      if (s.timezone !== 'Asia/Tehran') add('schedule.timezone', 'timezone must be "Asia/Tehran"');
    }

    /* dates */
    var sd = typeof raw.startDate === 'string' ? raw.startDate.trim() : raw.startDate;
    var ed = typeof raw.endDate === 'string' ? raw.endDate.trim() : raw.endDate;
    if (sd === undefined || sd === null || sd === '') add('startDate', 'start date is required');
    else if (!isRealDate(sd)) add('startDate', 'start date must be a real date written YYYY-MM-DD');
    if (ed === undefined || ed === null || ed === '') add('endDate', 'end date is required');
    else if (!isRealDate(ed)) add('endDate', 'end date must be a real date written YYYY-MM-DD');
    else if (isRealDate(sd) && ed < sd) add('endDate', 'end date must be on or after the start date');

    /* sessions */
    if (!isObj(raw.sessions)) {
      add('sessions', 'sessions must include planned and completed counts');
    } else {
      var planned = intOf(raw.sessions.planned);
      var completed = intOf(raw.sessions.completed);
      var plannedOk = true;
      if (!Number.isInteger(planned) || planned < 1) {
        add('sessions.planned', 'planned sessions must be a whole number of at least 1');
        plannedOk = false;
      } else if (planned > LIMITS.plannedMax) {
        add('sessions.planned', 'planned sessions must be ' + LIMITS.plannedMax + ' or fewer');
        plannedOk = false;
      }
      if (!Number.isInteger(completed) || completed < 0) {
        add('sessions.completed', 'completed sessions must be a whole number of 0 or more');
      } else if (plannedOk && completed > planned) {
        add('sessions.completed', 'completed sessions cannot be more than planned sessions');
      }
    }

    /* capacity & enrolment */
    var cap = intOf(raw.capacity);
    var capOk = true;
    if (!Number.isInteger(cap)) {
      add('capacity', 'capacity must be a whole number of at least 1');
      capOk = false;
    } else if (cap < 1) {
      add('capacity', 'capacity must be at least 1');
      capOk = false;
    } else if (cap > LIMITS.capacityMax) {
      add('capacity', 'capacity must be ' + LIMITS.capacityMax + ' or fewer');
      capOk = false;
    }
    var enr = intOf(raw.enrolled);
    if (!Number.isInteger(enr)) {
      add('enrolled', 'enrolled must be a whole number');
    } else if (enr < 0 || (capOk && enr > cap)) {
      add('enrolled', 'enrolled must be between 0 and capacity');
    }

    /* format, place, language, fee */
    if (FORMATS.indexOf(raw.format) === -1) add('format', 'format must be one of onsite, online or hybrid');

    m = checkText(raw.location, 'location', { required: true, max: LIMITS.locationMax });
    if (m) add('location', m);

    m = checkText(raw.language, 'language', { required: true, max: LIMITS.languageMax });
    if (m) add('language', m);

    if (raw.fee !== undefined && raw.fee !== null) {
      if (typeof raw.fee !== 'string') add('fee', 'fee must be text, e.g. "12,000,000 toman"');
      else if (raw.fee.trim().length > LIMITS.feeMax) add('fee', 'fee must be ' + LIMITS.feeMax + ' characters or fewer');
    }

    /* syllabus */
    if (raw.syllabus !== undefined && raw.syllabus !== null) {
      if (!Array.isArray(raw.syllabus)) {
        add('syllabus', 'syllabus must be a list of topics');
      } else if (raw.syllabus.length > LIMITS.syllabusMax) {
        add('syllabus', 'syllabus can have at most ' + LIMITS.syllabusMax + ' topics (found ' + raw.syllabus.length + ')');
      } else {
        for (var j = 0; j < raw.syllabus.length; j++) {
          var item = raw.syllabus[j];
          if (typeof item !== 'string' || item.trim() === '') {
            add('syllabus', 'syllabus topic ' + (j + 1) + ' must be non-empty text');
          } else if (item.trim().length > LIMITS.syllabusItemMax) {
            add('syllabus', 'syllabus topic ' + (j + 1) + ' must be ' + LIMITS.syllabusItemMax + ' characters or fewer');
          }
        }
      }
    }

    /* publication */
    if (STATUSES.indexOf(raw.status) === -1) add('status', 'status must be one of draft, upcoming, running or ended');
    if (typeof raw.published !== 'boolean') add('published', 'published must be true or false');
    if (raw.featured !== undefined && typeof raw.featured !== 'boolean') add('featured', 'featured must be true or false');

    if (raw.updatedAt !== undefined) {
      if (typeof raw.updatedAt !== 'string' || isNaN(Date.parse(raw.updatedAt))) {
        add('updatedAt', 'updatedAt must be an ISO date, e.g. 2026-12-17T09:00:00.000Z');
      }
    }

    return errs;
  }

  /* Clean, canonical copy of a valid course: known keys only, in contract order. */
  function normalizeCourse(raw, fallbackUpdatedAt) {
    var s = raw.schedule || {};
    var rawDays = Array.isArray(s.days) ? s.days : [];
    return {
      id: raw.id,
      title: raw.title.trim(),
      category: raw.category.trim(),
      level: raw.level,
      summary: raw.summary.trim(),
      description: raw.description.trim(),
      instructor: raw.instructor.trim(),
      schedule: {
        days: DAYS.filter(function (d) { return rawDays.indexOf(d) !== -1; }),
        time: normalizeTime(s.time),
        timezone: 'Asia/Tehran'
      },
      startDate: raw.startDate.trim(),
      endDate: raw.endDate.trim(),
      sessions: { planned: raw.sessions.planned, completed: raw.sessions.completed },
      capacity: raw.capacity,
      enrolled: raw.enrolled,
      format: raw.format,
      location: raw.location.trim(),
      language: raw.language.trim(),
      fee: typeof raw.fee === 'string' ? raw.fee.trim() : '',
      syllabus: Array.isArray(raw.syllabus) ? raw.syllabus.map(function (t) { return t.trim(); }) : [],
      status: raw.status,
      published: raw.published,
      featured: typeof raw.featured === 'boolean' ? raw.featured : false,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallbackUpdatedAt
    };
  }

  function describeValue(v) {
    if (v === undefined) return 'nothing';
    if (v === null) return 'null';
    if (Array.isArray(v)) return 'a list';
    if (typeof v === 'object') return 'an object';
    return JSON.stringify(v);
  }

  /* Validates a whole courses.json envelope (used for the seed, for saved
     browser data and for imports). Reports every problem it finds. */
  function validateEnvelope(data) {
    var problems = [];
    if (!isObj(data)) {
      return { ok: false, problems: ['The file must contain a JSON object with "version" and "courses".'] };
    }
    if (data.version !== 1) problems.push('version must be 1 (found ' + describeValue(data.version) + ')');
    if (data.institute !== undefined) {
      if (typeof data.institute !== 'string' || data.institute.trim() === '') problems.push('institute must be non-empty text');
      else if (data.institute.trim().length > 80) problems.push('institute must be 80 characters or fewer');
    }
    if (data.demo !== undefined && typeof data.demo !== 'boolean') problems.push('demo must be true or false');
    if (data.updatedAt !== undefined && (typeof data.updatedAt !== 'string' || isNaN(Date.parse(data.updatedAt)))) {
      problems.push('updatedAt must be an ISO date, e.g. 2026-12-17T09:00:00.000Z');
    }
    if (!Array.isArray(data.courses)) {
      problems.push('courses must be a list of course objects');
      return { ok: false, problems: problems };
    }
    if (data.courses.length > MAX_COURSES) {
      problems.push('courses can hold at most ' + MAX_COURSES + ' entries (found ' + data.courses.length + ')');
    }

    var idSeen = {};
    var clean = [];
    var limit = Math.min(data.courses.length, MAX_COURSES);
    for (var i = 0; i < limit; i++) {
      var errs = validateCourse(data.courses[i], i, idSeen);
      for (var k = 0; k < errs.length; k++) problems.push('Course ' + (i + 1) + ': ' + errs[k].msg);
      if (errs.length === 0) clean.push(normalizeCourse(data.courses[i], null));
    }
    if (problems.length) return { ok: false, problems: problems };

    return {
      ok: true,
      envelope: {
        version: 1,
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : nowIso(),
        institute: typeof data.institute === 'string' ? data.institute.trim() : DEFAULT_INSTITUTE,
        demo: typeof data.demo === 'boolean' ? data.demo : false,
        courses: clean
      }
    };
  }

  /* ---------------------------------------------------------------- slug id */

  function slugify(text) {
    var s = String(text === null || text === undefined ? '' : text);
    try { s = s.normalize('NFKD'); } catch (e) { /* ignore */ }
    s = s.replace(/[\u0300-\u036f]/g, '');
    s = s.toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (s.length > 48) s = s.slice(0, 48).replace(/-+$/g, '');
    return s || 'course';
  }

  /* crs_<slug>; on collision -2, -3, ... (also runs when two tabs collide). */
  function nextCourseId(title, courses) {
    var base = 'crs_' + slugify(title);
    var taken = {};
    courses.forEach(function (c) { taken[c.id] = true; });
    if (!taken[base]) return base;
    var n = 2;
    while (taken[base + '-' + n]) n++;
    return base + '-' + n;
  }

  /* ------------------------------------------------------------ stats/filter */

  function computeStats(courses) {
    var s = { total: courses.length, running: 0, runningPublic: 0, upcoming: 0, drafts: 0, ended: 0, enrolled: 0, seats: 0 };
    courses.forEach(function (c) {
      if (c.status === 'running') {
        s.running++;
        if (c.published === true) {
          s.runningPublic++;
          s.enrolled += c.enrolled;
          s.seats += c.capacity;
        }
      } else if (c.status === 'upcoming') s.upcoming++;
      else if (c.status === 'draft') s.drafts++;
      else if (c.status === 'ended') s.ended++;
    });
    return s;
  }

  function seatsLeft(c) { return Math.max(0, c.capacity - c.enrolled); }
  function enrollNote(c) { var left = seatsLeft(c); return left === 0 ? 'Full' : plural(left, 'seat') + ' left'; }

  /* ======================================================================
     DOM handles (filled by cacheDom once the document is parsed)
     ====================================================================== */

  var dom = {};

  function cacheDom() {
    dom.toasts = $('toasts');
    dom.app = $('app');
    dom.main = $('main');
    dom.chip = $('data-chip');
    dom.btnSignout = $('btn-signout');
    dom.notice = $('notice');
    dom.tileTotal = $('tile-total');
    dom.tileRunning = $('tile-running');
    dom.tileUpcoming = $('tile-upcoming');
    dom.tileDrafts = $('tile-drafts');
    dom.tileEnded = $('tile-ended');
    dom.tileEnrolled = $('tile-enrolled');
    dom.tileEnrolledSub = $('tile-enrolled-sub');
    dom.search = $('search');
    dom.statusFilter = $('status-filter');
    dom.visibilityFilter = $('visibility-filter');
    dom.sortBy = $('sort-by');
    dom.sortDir = $('sort-dir');
    dom.sortDirIcon = $('sort-dir-icon');
    dom.btnNew = $('btn-new');
    dom.btnExport = $('btn-export');
    dom.btnCopy = $('btn-copy');
    dom.btnImport = $('btn-import');
    dom.btnReset = $('btn-reset');
    dom.importFile = $('import-file');
    dom.bulkBar = $('bulk-bar');
    dom.selectAllBar = $('select-all-bar');
    dom.selectAll = $('select-all');
    dom.selectionCount = $('selection-count');
    dom.bulkStatus = $('bulk-status');
    dom.bulkStatusApply = $('bulk-status-apply');
    dom.bulkPublish = $('bulk-publish');
    dom.bulkHide = $('bulk-hide');
    dom.bulkFeature = $('bulk-feature');
    dom.bulkUnfeature = $('bulk-unfeature');
    dom.bulkDelete = $('bulk-delete');
    dom.bulkClear = $('bulk-clear');
    dom.undoBar = $('undo-bar');
    dom.undoText = $('undo-text');
    dom.btnUndo = $('btn-undo');
    dom.listSummary = $('list-summary');
    dom.btnClearInline = $('btn-clear-inline');
    dom.dataError = $('data-error');
    dom.dataErrorText = $('data-error-text');
    dom.btnRetry = $('btn-retry');
    dom.tableWrap = $('course-table-wrap');
    dom.tbody = $('course-tbody');
    dom.cards = $('course-cards');
    dom.empty = $('empty-state');
    dom.emptyTitle = $('empty-title');
    dom.emptyText = $('empty-text');
    dom.btnClearFilters = $('btn-clear-filters');
    dom.btnEmptyNew = $('btn-empty-new');
    dom.btnShortcuts = $('btn-shortcuts');

    dom.courseDialog = $('course-dialog');
    dom.courseForm = $('course-form');
    dom.courseKicker = $('course-dialog-kicker');
    dom.courseDialogTitle = $('course-dialog-title');
    dom.courseMeta = $('course-dialog-meta');
    dom.courseClose = $('course-close');
    dom.courseFormBody = $('course-form-body');
    dom.formSummary = $('form-summary');
    dom.courseCancel = $('course-cancel');
    dom.courseSave = $('course-save');

    dom.fTitle = $('f-title');
    dom.fCategory = $('f-category');
    dom.fLevel = $('f-level');
    dom.fInstructor = $('f-instructor');
    dom.fLanguage = $('f-language');
    dom.fSummary = $('f-summary');
    dom.fSummaryCount = $('f-summary-count');
    dom.fDescription = $('f-description');
    dom.fTime = $('f-time');
    dom.fStart = $('f-start');
    dom.fEnd = $('f-end');
    dom.fPlanned = $('f-planned');
    dom.fCompleted = $('f-completed');
    dom.fCapacity = $('f-capacity');
    dom.fEnrolled = $('f-enrolled');
    dom.fFormat = $('f-format');
    dom.fLocation = $('f-location');
    dom.fFee = $('f-fee');
    dom.fSyllabus = $('f-syllabus');
    dom.fStatus = $('f-status');
    dom.fPublished = $('f-published');
    dom.fFeatured = $('f-featured');

    dom.confirmDialog = $('confirm-dialog');
    dom.confirmTitle = $('confirm-title');
    dom.confirmBody = $('confirm-body');
    dom.confirmCancel = $('confirm-cancel');
    dom.confirmOk = $('confirm-ok');

    dom.reportDialog = $('report-dialog');
    dom.reportIntro = $('report-intro');
    dom.reportList = $('report-list');
    dom.reportClose = $('report-close');

    dom.shortcutsDialog = $('shortcuts-dialog');
    dom.shortcutsClose = $('shortcuts-close');
  }

  /* ======================================================================
     State & storage
     ====================================================================== */

  var state = {
    seed: null,            // last valid seed envelope from /academy/data/courses.json
    envelope: null,        // the working envelope shown in the UI
    edited: false,         // true once anything differs from the untouched seed
    storage: 'local',      // 'local' | 'memory'
    storageProblem: null,  // array of problems found in saved browser data
    loadError: null,       // set when there is neither saved data nor a seed
    loading: true,
    query: '',
    status: 'all',
    visibility: 'all',      // 'all' | 'public' (published+running) | 'hidden'
    sort: 'default',        // default | title | start | updated | enrollment | seats
    dir: 'asc',             // asc | desc
    undo: null,             // { kind, message, snapshot, edited } — one level
    selected: []            // ids ticked for bulk actions
  };

  /* ---------------------------------------------------------------------- */

  function probeLocalStorage() {
    try {
      var k = 'nrm.academy.probe';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return true;
    } catch (e) { return false; }
  }

  function persist() {
    if (state.storage !== 'local') return false;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.envelope));
      return true;
    } catch (e) {
      /* Quota exceeded or storage revoked mid-session: keep working in memory. */
      state.storage = 'memory';
      return false;
    }
  }

  function removeStored() {
    if (!probeLocalStorage()) return;
    try { window.localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
  }

  async function fetchSeed() {
    var res;
    try { res = await fetch(SEED_URL, { cache: 'no-store' }); }
    catch (e) { throw new Error('network error while reading ' + SEED_URL); }
    if (!res.ok) throw new Error('server answered ' + res.status + ' for ' + SEED_URL);
    var json;
    try { json = await res.json(); }
    catch (e2) { throw new Error(SEED_URL + ' is not valid JSON'); }
    var result = validateEnvelope(json);
    if (!result.ok) throw new Error(SEED_URL + ' failed validation — ' + result.problems[0]);
    return result.envelope;
  }

  /* Reads saved data (validated) and the seed. Never rejects: problems end up
     in state so the UI can explain them. */
  async function initData() {
    state.storage = probeLocalStorage() ? 'local' : 'memory';
    state.storageProblem = null;
    state.undo = null;
    state.selected = [];

    var stored = null;
    if (state.storage === 'local') {
      var raw = null;
      try { raw = window.localStorage.getItem(STORAGE_KEY); }
      catch (e) { state.storage = 'memory'; raw = null; }
      if (typeof raw === 'string') {
        var parsed;
        var parseOk = true;
        try { parsed = JSON.parse(raw); }
        catch (e2) { parseOk = false; state.storageProblem = ['Saved data is not valid JSON.']; }
        if (parseOk) {
          var res = validateEnvelope(parsed);
          if (res.ok) stored = res.envelope;
          else state.storageProblem = res.problems;
        }
      }
    }

    var seed = null;
    var seedErr = null;
    try { seed = await fetchSeed(); }
    catch (err) { seedErr = err && err.message ? err.message : String(err); }
    state.seed = seed;

    if (stored) {
      state.envelope = stored;
      state.edited = true;
      state.loadError = null;
    } else if (seed) {
      state.envelope = clone(seed);
      state.edited = false;
      state.loadError = null;
    } else {
      state.envelope = null;
      state.edited = false;
      state.loadError = 'The sample file could not be loaded (' + (seedErr || 'unknown error') + '), and there are no saved courses in this browser.';
    }
    state.loading = false;
  }

  /* Saves a mutation: stamps updatedAt, clears the demo flag (the owner has
     now entered or changed real content), persists, re-renders. Unless the
     caller captured an Undo snapshot first (keepUndo), the old snapshot is
     cleared so Undo can never clobber a newer edit. */
  function commitEnvelope(keepUndo) {
    state.envelope.updatedAt = nowIso();
    state.envelope.demo = false;
    state.edited = true;
    state.storageProblem = null;
    if (!keepUndo) state.undo = null;
    persist();
    renderAll();
  }

  function captureUndo(kind, message) {
    if (!state.envelope) return;
    state.undo = {
      kind: kind,
      message: message,
      snapshot: clone(state.envelope),
      edited: state.edited
    };
  }

  function clearSelection() {
    state.selected = [];
    var boxes = document.querySelectorAll('input[data-select-id]');
    for (var i = 0; i < boxes.length; i++) boxes[i].checked = false;
  }

  function isSelected(id) {
    return state.selected.indexOf(id) !== -1;
  }

  function setSelected(id, on) {
    var at = state.selected.indexOf(id);
    if (on && at === -1) state.selected.push(id);
    else if (!on && at !== -1) state.selected.splice(at, 1);
  }

  function pruneSelection() {
    if (!state.envelope) { state.selected = []; return; }
    var live = {};
    state.envelope.courses.forEach(function (c) { live[c.id] = true; });
    state.selected = state.selected.filter(function (id) { return live[id] === true; });
  }

  function performUndo() {
    if (!state.undo || !state.envelope) return;
    var u = state.undo;
    state.envelope = u.snapshot;
    state.edited = u.edited === true;
    state.storageProblem = null;
    state.loadError = null;
    state.undo = null;
    state.selected = [];
    if (state.edited) persist(); else removeStored();
    renderAll();
    toast('Undid: ' + u.message + ' ' + (state.edited ? 'Restored in this browser.' : 'Back to the untouched sample data.'));
    if (dom.btnNew && !dom.btnNew.disabled) dom.btnNew.focus();
  }

  function savedPhrase() { return state.storage === 'local' ? 'saved in this browser' : 'kept in memory only'; }
  function memoryNote() { return state.storage === 'local' ? '' : ' Storage is unavailable, so this is kept in memory only.'; }

  function findCourse(id) {
    if (!state.envelope) return null;
    var list = state.envelope.courses;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ======================================================================
     Toasts (single polite live region)
     ====================================================================== */

  function dismissToast(el) {
    if (!el.parentNode) return;
    el.classList.add('is-leaving');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 200);
  }

  function toast(message, kind) {
    var el = h('div', { 'class': 'toast' + (kind === 'error' ? ' toast--error' : '') }, h('span', { text: message }));
    dom.toasts.appendChild(el);
    while (dom.toasts.children.length > 4) dom.toasts.removeChild(dom.toasts.firstElementChild);
    setTimeout(function () { dismissToast(el); }, kind === 'error' ? 6500 : 4800);
  }

  /* ======================================================================
     Scroll lock for stacked modal dialogs
     ====================================================================== */

  function syncScrollLock() {
    var anyOpen = dom.courseDialog.open || dom.confirmDialog.open || dom.reportDialog.open || dom.shortcutsDialog.open;
    document.documentElement.classList.toggle('has-dialog', anyOpen);
  }

  /* ======================================================================
     Confirm dialog (promise-based; never window.confirm)
     ====================================================================== */

  var confirmResolver = null;

  function askConfirm(opts) {
    if (dom.confirmDialog.open) return Promise.resolve(false);
    setText(dom.confirmTitle, opts.title);
    dom.confirmBody.textContent = '';
    (opts.paragraphs || []).forEach(function (p) { dom.confirmBody.appendChild(h('p', { text: p })); });
    setText(dom.confirmCancel, opts.cancelLabel || 'Cancel');
    setText(dom.confirmOk, opts.confirmLabel || 'Confirm');
    dom.confirmOk.className = 'btn ' + (opts.danger ? 'btn--danger' : 'btn--primary');
    dom.confirmDialog.returnValue = '';
    return new Promise(function (resolve) {
      confirmResolver = resolve;
      dom.confirmDialog.showModal();
      syncScrollLock();
      dom.confirmCancel.focus();
    });
  }

  /* Resolves the pending askConfirm() right away and closes the dialog.
     The native "close" event is queued asynchronously, so resolving from it
     can race a confirmation that is cancelled and reopened in the same tick
     (the stale close event would steal the new resolver). */
  function settleConfirm(confirmed) {
    var resolve = confirmResolver;
    confirmResolver = null;
    if (dom.confirmDialog.open) dom.confirmDialog.close(confirmed ? 'confirm' : 'cancel');
    syncScrollLock();
    if (resolve) resolve(confirmed === true);
  }

  function bindConfirmDialog() {
    dom.confirmOk.addEventListener('click', function () { settleConfirm(true); });
    dom.confirmCancel.addEventListener('click', function () { settleConfirm(false); });
    dom.confirmDialog.addEventListener('cancel', function (e) {
      e.preventDefault();
      settleConfirm(false);
    });
    dom.confirmDialog.addEventListener('click', function (e) {
      if (e.target === dom.confirmDialog) settleConfirm(false);
    });
    dom.confirmDialog.addEventListener('close', function () { syncScrollLock(); });
  }

  /* ======================================================================
     Import report dialog (every problem, nothing changed)
     ====================================================================== */

  function openReport(fileName, problems) {
    setText(dom.reportIntro, '“' + fileName + '” has ' + plural(problems.length, 'problem') + '. Nothing was imported or changed — fix the file and try again.');
    dom.reportList.textContent = '';
    problems.slice(0, MAX_REPORT_ITEMS).forEach(function (msg) {
      dom.reportList.appendChild(h('li', { text: msg }));
    });
    if (problems.length > MAX_REPORT_ITEMS) {
      dom.reportList.appendChild(h('li', { 'class': 'report__more', text: '…and ' + (problems.length - MAX_REPORT_ITEMS) + ' more problems.' }));
    }
    dom.reportDialog.returnValue = '';
    dom.reportDialog.showModal();
    syncScrollLock();
    dom.reportClose.focus();
  }

  function bindReportDialog() {
    dom.reportClose.addEventListener('click', function () { dom.reportDialog.close('close'); });
    dom.reportDialog.addEventListener('cancel', function (e) {
      e.preventDefault();
      dom.reportDialog.close('cancel');
    });
    dom.reportDialog.addEventListener('click', function (e) {
      if (e.target === dom.reportDialog) dom.reportDialog.close('cancel');
    });
    dom.reportDialog.addEventListener('close', function () { syncScrollLock(); });
  }

  /* ======================================================================
     Keyboard shortcuts dialog
     ====================================================================== */

  function openShortcuts() {
    if (dom.shortcutsDialog.open) return;
    dom.shortcutsDialog.returnValue = '';
    dom.shortcutsDialog.showModal();
    syncScrollLock();
    dom.shortcutsClose.focus();
  }

  function bindShortcutsDialog() {
    if (dom.btnShortcuts) dom.btnShortcuts.addEventListener('click', openShortcuts);
    dom.shortcutsClose.addEventListener('click', function () { dom.shortcutsDialog.close('close'); });
    dom.shortcutsDialog.addEventListener('cancel', function (e) {
      e.preventDefault();
      dom.shortcutsDialog.close('cancel');
    });
    dom.shortcutsDialog.addEventListener('click', function (e) {
      if (e.target === dom.shortcutsDialog) dom.shortcutsDialog.close('cancel');
    });
    dom.shortcutsDialog.addEventListener('close', function () {
      syncScrollLock();
      if (dom.btnShortcuts && !dom.app.hidden) dom.btnShortcuts.focus();
    });
  }

  /* ======================================================================
     Rendering: chip, notice, overview, list
     ====================================================================== */

  function renderChip() {
    var cls = 'chip';
    var text = 'Sample data';
    if (state.edited) {
      if (state.storage === 'local') { cls += ' chip--edited'; text = 'Edited — saved in this browser'; }
      else { cls += ' chip--memory'; text = 'Edited — not saved (memory only)'; }
    } else {
      cls += ' chip--sample';
    }
    if (dom.chip.className !== cls) dom.chip.className = cls;
    setText(dom.chip, text);
  }

  function renderNotice() {
    var box = dom.notice;
    var parts = [];
    if (state.storage === 'memory') {
      parts.push({
        title: 'Changes can’t be saved in this browser',
        text: 'Storage is unavailable here, so edits are kept in memory only and will be lost when you reload or close this tab. Use Export JSON to keep a copy.',
        list: []
      });
    }
    if (state.storageProblem && state.storageProblem.length) {
      parts.push({
        title: 'Saved changes in this browser couldn’t be loaded',
        text: 'The sample courses are shown instead. Saving a change, importing or resetting will replace the unreadable copy.',
        list: state.storageProblem.slice(0, 4),
        more: Math.max(0, state.storageProblem.length - 4)
      });
    }
    if (parts.length === 0) {
      if (!box.hidden) box.hidden = true;
      return;
    }
    box.textContent = '';
    parts.forEach(function (p) {
      var part = h('div', { 'class': 'notice__part' },
        h('p', { 'class': 'notice__title', text: p.title }),
        h('p', { 'class': 'notice__text', text: p.text })
      );
      if (p.list.length) {
        var ul = h('ul', { 'class': 'notice__list' });
        p.list.forEach(function (m) { ul.appendChild(h('li', { text: m })); });
        if (p.more > 0) ul.appendChild(h('li', { text: '…and ' + p.more + ' more' }));
        part.appendChild(ul);
      }
      box.appendChild(part);
    });
    box.hidden = false;
  }

  function renderOverview() {
    var s = computeStats(state.envelope.courses);
    setText(dom.tileTotal, String(s.total));
    setText(dom.tileRunning, String(s.runningPublic));
    setText(dom.tileUpcoming, String(s.upcoming));
    setText(dom.tileDrafts, String(s.drafts));
    setText(dom.tileEnded, String(s.ended));
    dom.tileEnrolled.textContent = '';
    dom.tileEnrolled.appendChild(document.createTextNode(String(s.enrolled)));
    dom.tileEnrolled.appendChild(h('span', { 'class': 'tile__den', text: ' / ' + s.seats }));
    setText(dom.tileEnrolledSub, s.runningPublic === 0
      ? 'no public running courses yet'
      : 'across ' + plural(s.runningPublic, 'public running course'));
  }

  function statusBadge(status) {
    return h('span', { 'class': 'badge badge--' + status, text: STATUS_LABEL[status] || status });
  }

  /* Running + published is the ordinary public state, so it reads as one
     badge instead of two chips that always travel together. Every other
     combination keeps a second chip because the pairing carries information
     (e.g. published but not yet running, or running but hidden). */
  function statusBadges(c) {
    var pub = c.published === true;
    if (c.status === 'running' && pub) {
      return [h('span', {
        'class': 'badge badge--pub',
        text: 'Running · published',
        title: 'Running and published: visible on the public page'
      })];
    }
    return [statusBadge(c.status), publishedBadge(c)];
  }

  function featuredTag() {
    return h('span', { 'class': 'tag', title: 'Listed first on the public page' },
      'Featured',
      h('span', { 'class': 'sr-only', text: ' — listed first on the public page' })
    );
  }

  function publishedBadge(c) {
    var pub = c.published === true;
    var isPublic = pub && c.status === 'running';
    var cls = isPublic ? 'badge badge--pub' : (pub ? 'badge badge--draft' : 'badge badge--unpub');
    var tip = isPublic
      ? 'Visible on the public page'
      : (pub ? 'Published, but only Running + Published courses appear on the public page' : 'Hidden from the public page');
    return h('span', { 'class': cls, text: pub ? 'Published' : 'Not published', title: tip });
  }

  function buildEnroll(c) {
    var note = enrollNote(c);
    return h('div', { 'class': 'c-enroll' },
      h('span', { 'class': 'c-enroll__nums' }, String(c.enrolled), h('span', { 'class': 'of', text: ' / ' + c.capacity })),
      h('progress', {
        'class': 'bar', max: String(c.capacity), value: String(c.enrolled),
        'aria-label': 'Enrolled ' + c.enrolled + ' of ' + c.capacity + ' seats'
      }),
      h('span', { 'class': 'c-enroll__note' + (note === 'Full' ? ' c-enroll__note--full' : ''), text: note })
    );
  }

  function rowCheckbox(c) {
    return h('label', { 'class': 'checkhit', title: 'Select ' + c.title },
      h('input', {
        type: 'checkbox', 'class': 'rowcheck', 'data-select-id': c.id,
        checked: isSelected(c.id) ? true : null,
        'aria-label': 'Select ' + c.title
      })
    );
  }

  function buildActions(c, wrapperClass) {
    var pub = c.published === true;
    var feat = c.featured === true;
    return h('div', { 'class': wrapperClass },
      h('button', { type: 'button', 'class': 'abtn', 'data-action': 'edit', 'data-id': c.id, 'aria-label': 'Edit ' + c.title, text: 'Edit' }),
      h('button', { type: 'button', 'class': 'abtn', 'data-action': 'duplicate', 'data-id': c.id, 'aria-label': 'Duplicate ' + c.title, text: 'Duplicate' }),
      h('button', {
        type: 'button', 'class': 'abtn abtn--toggle', 'data-action': 'toggle-publish', 'data-id': c.id,
        'aria-label': (pub ? 'Hide ' + c.title + ' from the public page' : 'Publish ' + c.title),
        title: pub ? 'Hide — unpublish and remove from the public page' : 'Publish — appears publicly once status is Running',
        text: pub ? 'Hide' : 'Publish'
      }),
      h('button', {
        type: 'button', 'class': 'abtn abtn--toggle', 'data-action': 'toggle-featured', 'data-id': c.id,
        'aria-label': (feat ? 'Unfeature ' : 'Feature ') + c.title,
        title: feat ? 'Remove from featured' : 'Feature — listed first on the public page',
        text: feat ? 'Unfeature' : 'Feature'
      }),
      h('button', { type: 'button', 'class': 'abtn abtn--danger', 'data-action': 'delete', 'data-id': c.id, 'aria-label': 'Delete ' + c.title, text: 'Delete' })
    );
  }

  function buildRow(c) {
    var tr = h('tr', { dataset: { id: c.id } });

    tr.appendChild(h('td', { 'class': 'cell-select' }, rowCheckbox(c)));

    var courseCell = h('div', { 'class': 'c-course' },
      h('span', { 'class': 'c-title', text: c.title }),
      c.featured ? featuredTag() : null,
      h('span', { 'class': 'c-meta', text: c.category + ' · ' + c.level })
    );
    tr.appendChild(h('td', null, courseCell));

    tr.appendChild(h('td', null, h('div', { 'class': 'badges badges--stack' }, statusBadges(c))));

    tr.appendChild(h('td', null,
      h('span', { 'class': 'c-sched', text: c.schedule.days.join(', ') }),
      h('span', { 'class': 'c-time', text: c.schedule.time, title: 'Tehran time (Asia/Tehran)' })
    ));

    tr.appendChild(h('td', null,
      h('span', { 'class': 'c-dates' },
        h('span', { 'class': 'c-dates__from', text: formatDate(c.startDate) }),
        h('span', { 'class': 'c-dates__to', text: '– ' + formatDate(c.endDate) })
      )
    ));

    tr.appendChild(h('td', null, buildEnroll(c)));

    tr.appendChild(h('td', null, buildActions(c, 'rowactions')));
    return tr;
  }

  function buildCard(c) {
    var li = h('li', { 'class': 'card', dataset: { id: c.id } });

    li.appendChild(h('div', { 'class': 'card__head' },
      h('div', { 'class': 'card__headmain' },
        h('div', { 'class': 'badges' },
          statusBadges(c),
          c.featured ? featuredTag() : null
        ),
        h('div', null,
          h('h3', { 'class': 'card__title', text: c.title }),
          h('p', { 'class': 'card__meta', text: c.category + ' · ' + c.level })
        )
      ),
      rowCheckbox(c)
    ));

    li.appendChild(h('dl', { 'class': 'card__dl' },
      h('dt', { text: 'Schedule' }),
      h('dd', null,
        h('span', { 'class': 'c-sched', text: c.schedule.days.join(', ') }),
        h('span', { 'class': 'c-time', text: c.schedule.time + ' · Tehran time', title: 'Asia/Tehran' })
      ),
      h('dt', { text: 'Dates' }),
      h('dd', { text: dateRange(c) }),
      h('dt', { text: 'Enrolled' }),
      h('dd', null, buildEnroll(c))
    ));

    li.appendChild(buildActions(c, 'card__actions'));
    return li;
  }

  function isPublicNow(c) { return c.published === true && c.status === 'running'; }

  function hasActiveFilters() {
    return state.query.trim() !== '' || state.status !== 'all' || state.visibility !== 'all';
  }

  function sortPhrase() {
    var d = state.dir;
    if (state.sort === 'title') return d === 'asc' ? 'title A–Z' : 'title Z–A';
    if (state.sort === 'start') return d === 'asc' ? 'start date, soonest first' : 'start date, latest first';
    if (state.sort === 'updated') return d === 'desc' ? 'recently updated first' : 'least recently updated first';
    if (state.sort === 'enrollment') return d === 'desc' ? 'fullest first' : 'fewest enrolled first';
    if (state.sort === 'seats') return d === 'asc' ? 'fewest seats left first' : 'most seats left first';
    return d === 'asc' ? 'default order' : 'default order, reversed';
  }

  function getFilteredCourses() {
    var courses = state.envelope ? state.envelope.courses : [];
    var q = normalizeSearch(state.query);
    var filtered = courses.filter(function (c) {
      if (state.status !== 'all' && c.status !== state.status) return false;
      if (state.visibility === 'public' && !isPublicNow(c)) return false;
      if (state.visibility === 'hidden' && isPublicNow(c)) return false;
      if (!q) return true;
      var hay = [c.title, c.instructor, c.category, c.level, c.format, c.location, c.language, c.id, c.summary];
      for (var i = 0; i < hay.length; i++) {
        if (normalizeSearch(hay[i]).indexOf(q) !== -1) return true;
      }
      return false;
    });
    if (state.sort === 'default' && state.dir === 'asc') return filtered;

    var rows = filtered.map(function (c, i) { return { c: c, i: i }; });
    rows.sort(function (A, B) {
      var a = A.c, b = B.c, cmp = 0;
      if (state.sort === 'default') {
        cmp = A.i - B.i;
      } else if (state.sort === 'title') {
        var at = normalizeSearch(a.title), bt = normalizeSearch(b.title);
        cmp = at < bt ? -1 : (at > bt ? 1 : 0);
      } else if (state.sort === 'start') {
        cmp = a.startDate < b.startDate ? -1 : (a.startDate > b.startDate ? 1 : 0);
      } else if (state.sort === 'updated') {
        cmp = (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0);
      } else if (state.sort === 'enrollment') {
        cmp = (a.enrolled * b.capacity) - (b.enrolled * a.capacity);
      } else if (state.sort === 'seats') {
        cmp = seatsLeft(a) - seatsLeft(b);
      }
      if (cmp === 0) cmp = A.i - B.i;
      return state.dir === 'desc' ? -cmp : cmp;
    });
    return rows.map(function (r) { return r.c; });
  }

  function renderUndo() {
    var hasUndo = !!state.undo;
    dom.undoBar.hidden = !hasUndo;
    if (hasUndo) {
      setText(dom.undoText, state.undo.message + ' Undo is available until you make another change or reload.');
      dom.btnUndo.setAttribute('aria-label', 'Undo: ' + state.undo.message);
    } else {
      setText(dom.undoText, '');
      dom.btnUndo.removeAttribute('aria-label');
    }
  }

  function renderBulkBar(filtered) {
    var courses = state.envelope ? state.envelope.courses : [];
    if (!courses.length) { dom.bulkBar.hidden = true; return; }
    dom.bulkBar.hidden = false;
    pruneSelection();
    var n = state.selected.length;
    setText(dom.selectionCount, n === 0 ? '0 selected' : plural(n, 'course') + ' selected');
    var shownIds = (filtered || []).map(function (c) { return c.id; });
    var selectedShown = shownIds.filter(isSelected).length;
    var allShown = shownIds.length > 0 && selectedShown === shownIds.length;
    [dom.selectAll, dom.selectAllBar].forEach(function (box) {
      if (!box) return;
      box.disabled = shownIds.length === 0;
      box.checked = allShown;
      box.indeterminate = selectedShown > 0 && !allShown;
    });
    var none = n === 0;
    [dom.bulkStatusApply, dom.bulkPublish, dom.bulkHide, dom.bulkFeature, dom.bulkUnfeature, dom.bulkDelete, dom.bulkClear].forEach(function (b) {
      b.disabled = none;
    });
    dom.bulkStatus.disabled = none;
    if (none) dom.bulkStatus.value = '';
  }

  function renderList() {
    var hasData = !!state.envelope && !state.loadError;

    setText(dom.listSummary, '');
    dom.btnNew.disabled = !hasData;
    dom.btnExport.disabled = !hasData;
    dom.btnCopy.disabled = !hasData;
    dom.search.disabled = !hasData;
    dom.statusFilter.disabled = !hasData;
    dom.visibilityFilter.disabled = !hasData;
    dom.sortBy.disabled = !hasData;
    dom.sortDir.disabled = !hasData;
    dom.visibilityFilter.value = state.visibility;
    dom.sortBy.value = state.sort;
    renderSortControl();

    if (!hasData) {
      dom.dataError.hidden = !state.loadError;
      if (state.loadError) setText(dom.dataErrorText, state.loadError);
      dom.tableWrap.hidden = true;
      dom.cards.hidden = true;
      dom.empty.hidden = true;
      dom.bulkBar.hidden = true;
      dom.undoBar.hidden = true;
      dom.btnClearInline.hidden = true;
      dom.tbody.textContent = '';
      dom.cards.textContent = '';
      return;
    }
    dom.dataError.hidden = true;

    var courses = state.envelope.courses;
    var filtered = getFilteredCourses();

    var summary;
    if (courses.length === 0) summary = 'No courses yet';
    else {
      if (filtered.length === courses.length) summary = 'Showing all ' + plural(courses.length, 'course');
      else summary = 'Showing ' + filtered.length + ' of ' + plural(courses.length, 'course');
      summary += ' · Sorted by ' + sortPhrase();
    }
    setText(dom.listSummary, summary);
    dom.btnClearInline.hidden = !hasActiveFilters();

    dom.tbody.textContent = '';
    dom.cards.textContent = '';
    filtered.forEach(function (c) {
      dom.tbody.appendChild(buildRow(c));
      dom.cards.appendChild(buildCard(c));
    });

    renderBulkBar(filtered);

    if (filtered.length === 0) {
      dom.tableWrap.hidden = true;
      dom.cards.hidden = true;
      dom.empty.hidden = false;
      if (courses.length === 0) {
        setText(dom.emptyTitle, 'No courses yet');
        setText(dom.emptyText, 'Add the first course, or reset to the sample set to start from a working example.');
        dom.btnClearFilters.hidden = true;
        dom.btnEmptyNew.hidden = false;
      } else {
        setText(dom.emptyTitle, 'No courses match');
        setText(dom.emptyText, 'Nothing matches your current search and filters. Try a shorter search or a different status or visibility.');
        dom.btnClearFilters.hidden = false;
        dom.btnEmptyNew.hidden = true;
      }
    } else {
      dom.empty.hidden = true;
      dom.tableWrap.hidden = false;
      dom.cards.hidden = false;
    }
  }

  function renderAll() {
    renderChip();
    renderNotice();
    if (!state.envelope) { renderList(); return; }
    renderOverview();
    renderUndo();
    renderList();
  }

  /* ======================================================================
     Server session
     ====================================================================== */

  function goToLogin() {
    var here = window.location.pathname + window.location.search;
    window.location.replace(LOGIN_URL + '?next=' + encodeURIComponent(here));
  }

  /* The session is an HttpOnly cookie; this confirms it with the server.
     The static HTML and JS are already gated in production, so this is a
     second check for an expired session or a stale browser tab. */
  async function readServerSession() {
    try {
      var res = await fetch(SESSION_URL, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Accept': 'application/json' }
      });
      if (!res.ok) return null;
      var data = await res.json();
      return data && data.authenticated === true ? data : null;
    } catch (e) {
      return null;
    }
  }

  function focusMain() {
    try { dom.main.focus({ preventScroll: true }); } catch (e) { dom.main.focus(); }
    window.scrollTo(0, 0);
  }

  async function signOut() {
    if (dom.confirmDialog.open) settleConfirm(false);
    if (dom.reportDialog.open) dom.reportDialog.close('cancel');
    if (dom.shortcutsDialog.open) dom.shortcutsDialog.close('signout');
    if (dom.courseDialog.open) dom.courseDialog.close('signout');
    formAttempted = false;
    editingId = null;
    syncScrollLock();
    dom.toasts.textContent = '';
    dom.btnSignout.disabled = true;
    try {
      await fetch(LOGOUT_URL, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: '{}'
      });
    } catch (e) { /* the sign-in page re-checks the cookie either way */ }
    window.location.replace(LOGIN_URL);
  }

  /* ======================================================================
     Course editor dialog
     ====================================================================== */

  var editingId = null;      // null while creating
  var formAttempted = false; // first submit attempted -> live re-validation on
  var formInitial = '';      // snapshot at open, for the dirty check
  var returnFocus = { type: 'new' };

  function blankCourse() {
    return {
      id: '', title: '', category: '', level: 'Beginner', summary: '', description: '', instructor: '',
      schedule: { days: [], time: '', timezone: 'Asia/Tehran' },
      startDate: '', endDate: '',
      sessions: { planned: 10, completed: 0 },
      capacity: 16, enrolled: 0, format: 'onsite', location: '', language: 'English', fee: '',
      syllabus: [], status: 'draft', published: false, featured: false
    };
  }

  function fillForm(c) {
    dom.fTitle.value = c.title || '';
    dom.fCategory.value = c.category || '';
    dom.fLevel.value = LEVELS.indexOf(c.level) !== -1 ? c.level : 'Beginner';
    dom.fSummary.value = c.summary || '';
    dom.fDescription.value = c.description || '';
    dom.fInstructor.value = c.instructor || '';
    dom.fLanguage.value = c.language || '';
    var days = (c.schedule && Array.isArray(c.schedule.days)) ? c.schedule.days : [];
    DAYS.forEach(function (d) { $('f-day-' + d.toLowerCase()).checked = days.indexOf(d) !== -1; });
    dom.fTime.value = (c.schedule && c.schedule.time) || '';
    dom.fStart.value = c.startDate || '';
    dom.fEnd.value = c.endDate || '';
    dom.fPlanned.value = c.sessions && c.sessions.planned !== undefined ? String(c.sessions.planned) : '';
    dom.fCompleted.value = c.sessions && c.sessions.completed !== undefined ? String(c.sessions.completed) : '';
    dom.fCapacity.value = typeof c.capacity === 'number' ? String(c.capacity) : '';
    dom.fEnrolled.value = typeof c.enrolled === 'number' ? String(c.enrolled) : '';
    dom.fFormat.value = FORMATS.indexOf(c.format) !== -1 ? c.format : 'onsite';
    dom.fLocation.value = c.location || '';
    dom.fFee.value = c.fee || '';
    dom.fSyllabus.value = Array.isArray(c.syllabus) ? c.syllabus.join('\n') : '';
    dom.fStatus.value = STATUSES.indexOf(c.status) !== -1 ? c.status : 'draft';
    dom.fPublished.checked = c.published === true;
    dom.fFeatured.checked = c.featured === true;
  }

  /* Raw control values as strings; used for dirty tracking. */
  function formSnapshot() {
    var days = [];
    DAYS.forEach(function (d) { if ($('f-day-' + d.toLowerCase()).checked) days.push(d); });
    return JSON.stringify([
      dom.fTitle.value, dom.fCategory.value, dom.fLevel.value, dom.fSummary.value, dom.fDescription.value,
      dom.fInstructor.value, dom.fLanguage.value, days.join(','), dom.fTime.value, dom.fStart.value,
      dom.fEnd.value, dom.fPlanned.value, dom.fCompleted.value, dom.fCapacity.value, dom.fEnrolled.value,
      dom.fFormat.value, dom.fLocation.value, dom.fFee.value, dom.fSyllabus.value, dom.fStatus.value,
      dom.fPublished.checked, dom.fFeatured.checked
    ]);
  }

  /* Candidate course object from the form. Numbers become NaN when invalid so
     the shared validator can explain the problem. */
  function readCandidate() {
    var days = [];
    DAYS.forEach(function (d) { if ($('f-day-' + d.toLowerCase()).checked) days.push(d); });
    return {
      id: editingId || 'crs_pending',
      title: dom.fTitle.value.trim(),
      category: dom.fCategory.value.trim(),
      level: dom.fLevel.value,
      summary: dom.fSummary.value.trim(),
      description: dom.fDescription.value.trim(),
      instructor: dom.fInstructor.value.trim(),
      schedule: { days: days, time: normalizeTime(dom.fTime.value), timezone: 'Asia/Tehran' },
      startDate: dom.fStart.value.trim(),
      endDate: dom.fEnd.value.trim(),
      sessions: { planned: toInt(dom.fPlanned.value), completed: toInt(dom.fCompleted.value) },
      capacity: toInt(dom.fCapacity.value),
      enrolled: toInt(dom.fEnrolled.value),
      format: dom.fFormat.value,
      location: dom.fLocation.value.trim(),
      language: dom.fLanguage.value.trim(),
      fee: dom.fFee.value.trim(),
      syllabus: dom.fSyllabus.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(function (s) { return s !== ''; }),
      status: dom.fStatus.value,
      published: dom.fPublished.checked,
      featured: dom.fFeatured.checked
    };
  }

  function toSentence(msg) {
    var s = msg.charAt(0).toUpperCase() + msg.slice(1);
    return /[.!?]$/.test(s) ? s : s + '.';
  }

  /* Brings one field's error message and aria-invalid in line with the
     current validation result. Writes only when something changed, so live
     re-validation never re-announces an unchanged message. */
  function syncFieldError(field, text) {
    var errEl = $(FIELD_ERRORS[field]);
    if (errEl) {
      setText(errEl, text);
      var shouldHide = text === '';
      if (errEl.hidden !== shouldHide) errEl.hidden = shouldHide;
    }
    FIELD_CONTROLS[field].forEach(function (id) {
      var c = $(id);
      if (!c) return;
      if (text === '') {
        if (c.getAttribute('aria-invalid') === 'true') c.removeAttribute('aria-invalid');
      } else if (c.getAttribute('aria-invalid') !== 'true') {
        c.setAttribute('aria-invalid', 'true');
      }
    });
  }

  function clearFormErrors() {
    Object.keys(FIELD_ERRORS).forEach(function (field) { syncFieldError(field, ''); });
    if (!dom.formSummary.hidden) dom.formSummary.hidden = true;
    setText(dom.formSummary, '');
  }

  /* Shows inline errors next to their fields, ties them with aria-invalid /
     aria-describedby, and returns the first invalid control (for focus). */
  function showFormErrors(errors) {
    errors = errors || [];
    var byField = {};
    var order = [];
    errors.forEach(function (e) {
      if (!FIELD_ERRORS[e.field]) return;
      if (!byField[e.field]) { byField[e.field] = []; order.push(e.field); }
      byField[e.field].push(e.msg);
    });

    Object.keys(FIELD_ERRORS).forEach(function (field) {
      var list = byField[field];
      syncFieldError(field, list ? list.map(toSentence).join(' ') : '');
    });

    if (errors.length === 0) {
      if (!dom.formSummary.hidden) dom.formSummary.hidden = true;
      setText(dom.formSummary, '');
      return null;
    }

    var names = order.map(function (f) { return FIELD_LABELS[f] || f; });
    var unmapped = errors.length - order.reduce(function (n, f) { return n + byField[f].length; }, 0);
    if (unmapped > 0) names.push('other problems');
    setText(dom.formSummary, 'Please fix ' + plural(errors.length, 'problem') + ' before saving: ' + names.join(', ') + '.');
    if (dom.formSummary.hidden) dom.formSummary.hidden = false;

    return document.querySelector('#course-form [aria-invalid="true"]');
  }

  function updateSummaryCounter() {
    var len = dom.fSummary.value.length;
    setText(dom.fSummaryCount, len + ' / ' + LIMITS.summaryMax);
    dom.fSummaryCount.classList.toggle('is-full', len >= LIMITS.summaryMax);
  }

  function openCourseDialog() {
    dom.courseDialog.showModal();
    syncScrollLock();
    dom.courseFormBody.scrollTop = 0;
    dom.fTitle.focus();
  }

  function openCreateDialog() {
    if (!state.envelope) return;
    editingId = null;
    returnFocus = { type: 'new' };
    setText(dom.courseKicker, 'New entry');
    setText(dom.courseDialogTitle, 'New course');
    setText(dom.courseMeta, 'Saved in this browser only until you export. Fields marked * are required.');
    setText(dom.courseSave, 'Create course');
    fillForm(blankCourse());
    formAttempted = false;
    clearFormErrors();
    updateSummaryCounter();
    formInitial = formSnapshot();
    openCourseDialog();
  }

  function openEditDialog(id) {
    var c = findCourse(id);
    if (!c) return;
    editingId = id;
    returnFocus = { type: 'edit', id: id };
    setText(dom.courseKicker, 'Edit entry');
    setText(dom.courseDialogTitle, 'Edit course');
    setText(dom.courseMeta, c.id + ' · last saved ' + formatDateTime(c.updatedAt));
    setText(dom.courseSave, 'Save changes');
    fillForm(c);
    formAttempted = false;
    clearFormErrors();
    updateSummaryCounter();
    formInitial = formSnapshot();
    openCourseDialog();
  }

  function resolveReturnFocus(rf) {
    if (rf && rf.type === 'edit') {
      var scope = window.matchMedia(NARROW_QUERY).matches ? dom.cards : dom.tbody;
      var btn = scope.querySelector('button[data-action="edit"][data-id="' + rf.id + '"]');
      if (btn) return btn;
    }
    return dom.btnNew;
  }

  /* State cleanup happens synchronously here rather than in the dialog's
     "close" event, which is queued: reopening quickly must not let a stale
     event clear the newly opened editor. */
  function finishCourseClose() {
    syncScrollLock();
    formAttempted = false;
    editingId = null;
    if (!dom.app.hidden) {
      var target = resolveReturnFocus(returnFocus);
      if (target && target.focus) target.focus();
    }
  }

  function closeCourseDialog() {
    if (!dom.courseDialog.open) return;
    dom.courseDialog.close('close');
    finishCourseClose();
  }

  /* Closing with unsaved edits asks first; a clean editor closes straight away. */
  function requestCloseCourseDialog() {
    if (!dom.courseDialog.open) return;
    if (formSnapshot() === formInitial) { closeCourseDialog(); return; }
    askConfirm({
      title: 'Discard unsaved changes?',
      paragraphs: ['You’ve changed this course but haven’t saved it. Discard those changes and close the editor?'],
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      danger: true
    }).then(function (ok) {
      if (ok) closeCourseDialog();
    });
  }

  function attemptSave() {
    formAttempted = true;
    var candidate = readCandidate();
    var errors = validateCourse(candidate, 0, null);
    var firstInvalid = showFormErrors(errors);
    if (errors.length) {
      if (firstInvalid && firstInvalid.focus) firstInvalid.focus();
      return;
    }

    var now = nowIso();
    if (editingId) {
      var idx = -1;
      var list = state.envelope.courses;
      for (var i = 0; i < list.length; i++) if (list[i].id === editingId) { idx = i; break; }
      if (idx === -1) {
        toast('That course is no longer in this browser.', 'error');
        closeCourseDialog();
        return;
      }
      var edited = normalizeCourse(assign({}, candidate, { id: editingId, updatedAt: now }), now);
      captureUndo('edit', 'Saved changes to “' + edited.title + '”.');
      list[idx] = edited;
      commitEnvelope(true);
      closeCourseDialog();
      toast('Saved changes to “' + edited.title + '”.' + memoryNote());
    } else {
      /* Never let the store grow past what validateEnvelope() will accept on
         the next load: an oversized store would be rejected as unreadable. */
      if (state.envelope.courses.length >= MAX_COURSES) {
        setText(dom.formSummary, 'This preview can hold at most ' + MAX_COURSES +
          ' courses. Delete one before adding another.');
        dom.formSummary.hidden = false;
        if (dom.formSummary.focus) dom.formSummary.focus();
        return;
      }
      var id = nextCourseId(candidate.title, state.envelope.courses);
      var created = normalizeCourse(assign({}, candidate, { id: id, updatedAt: now }), now);
      captureUndo('create', 'Created “' + created.title + '”.');
      state.envelope.courses.unshift(created);
      commitEnvelope(true);
      returnFocus = { type: 'new' };
      closeCourseDialog();
      toast('Created “' + created.title + '” — ' + savedPhrase() + '.');
    }
  }

  function bindCourseDialog() {
    dom.courseForm.addEventListener('submit', function (e) {
      e.preventDefault();
      attemptSave();
    });

    function onFormChange(target) {
      if (target === dom.fSummary) updateSummaryCounter();
      if (formAttempted) {
        /* Live feedback after the first save attempt: errors clear as soon
           as the field is fixed, and focus is never moved. */
        showFormErrors(validateCourse(readCandidate(), 0, null));
      }
    }
    dom.courseForm.addEventListener('input', function (e) { onFormChange(e.target); });
    dom.courseForm.addEventListener('change', function (e) { onFormChange(e.target); });

    /* Make "9:00-12:00" look like the canonical "09:00–12:00" on blur. */
    dom.fTime.addEventListener('blur', function () {
      var normalized = normalizeTime(dom.fTime.value);
      if (normalized !== dom.fTime.value) {
        dom.fTime.value = normalized;
        if (formAttempted) showFormErrors(validateCourse(readCandidate(), 0, null));
      }
    });

    dom.courseCancel.addEventListener('click', requestCloseCourseDialog);
    dom.courseClose.addEventListener('click', requestCloseCourseDialog);

    dom.courseDialog.addEventListener('cancel', function (e) {
      e.preventDefault();
      requestCloseCourseDialog();
    });
    dom.courseDialog.addEventListener('click', function (e) {
      if (e.target === dom.courseDialog) requestCloseCourseDialog();
    });
    dom.courseDialog.addEventListener('close', function () { syncScrollLock(); });
  }

  /* ======================================================================
     Row actions: edit, duplicate, publish/feature quick toggles, delete
     ====================================================================== */

  function refocusRowAction(id, action) {
    var btn = visibleListScope().querySelector('button[data-action="' + action + '"][data-id="' + id + '"]');
    if (btn) btn.focus();
  }

  function duplicateCourse(id) {
    if (!state.envelope) return;
    var list = state.envelope.courses;
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { idx = i; break; }
    if (idx === -1) return;
    if (list.length >= MAX_COURSES) {
      toast('This preview can hold at most ' + MAX_COURSES + ' courses. Delete one before duplicating another.', 'error');
      return;
    }
    var copy = clone(list[idx]);
    copy.id = nextCourseId(copy.title, list);
    copy.updatedAt = nowIso();
    captureUndo('duplicate', 'Duplicated “' + copy.title + '”.');
    list.splice(idx + 1, 0, copy);
    commitEnvelope(true);
    toast('Duplicated as “' + copy.title + '” — ' + savedPhrase() + '.');
    /* The clicked button was replaced by the re-render; hand focus to the
       new copy so keyboard users keep their place. */
    refocusRowAction(copy.id, 'edit');
  }

  function visibleListScope() {
    return window.matchMedia(NARROW_QUERY).matches ? dom.cards : dom.tbody;
  }

  function quickToggle(id, field) {
    var c = findCourse(id);
    if (!c) return;
    var now = nowIso();
    var on = !(c[field] === true);
    var action = field === 'published' ? 'toggle-publish' : 'toggle-featured';
    var msg, short;
    if (field === 'published') {
      short = (on ? 'Published “' : 'Unpublished “') + c.title + '”.';
      msg = on
        ? 'Published “' + c.title + '”' + (c.status === 'running' ? ' — now visible on the public page.' : ' — it will appear once its status is Running.')
        : 'Unpublished “' + c.title + '” — hidden from the public page.';
    } else {
      short = (on ? 'Featured “' : 'Unfeatured “') + c.title + '”.';
      msg = on
        ? 'Featured “' + c.title + '” — listed first when it is public.'
        : 'Removed “' + c.title + '” from featured courses.';
    }
    captureUndo(action, short);
    c[field] = on;
    c.updatedAt = now;
    commitEnvelope(true);
    toast(msg);
    refocusRowAction(id, action);
  }

  async function requestDelete(id) {
    if (!state.envelope) return;
    var list = state.envelope.courses;
    var c = findCourse(id);
    if (!c) return;

    /* Remember which row should receive focus once this one is gone. */
    var filtered = getFilteredCourses().map(function (x) { return x.id; });
    var pos = filtered.indexOf(id);
    var neighborId = pos !== -1 && pos + 1 < filtered.length ? filtered[pos + 1] : (pos > 0 ? filtered[pos - 1] : null);

    var paragraphs = ['The course is removed from this browser. Use Undo straight after if you change your mind; it stays available until your next change or reload.'];
    if (c.published === true && c.status === 'running') {
      paragraphs.push('It is published and running, so on the live site it would disappear from the public page.');
    }
    var ok = await askConfirm({
      title: 'Delete “' + c.title + '”?',
      paragraphs: paragraphs,
      confirmLabel: 'Delete course',
      cancelLabel: 'Keep course',
      danger: true
    });
    if (!ok) return;

    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { idx = i; break; }
    if (idx === -1) return;
    captureUndo('delete', 'Deleted “' + c.title + '”.');
    list.splice(idx, 1);
    setSelected(id, false);
    commitEnvelope(true);
    toast('Deleted “' + c.title + '”.' + memoryNote());

    var target = neighborId ? visibleListScope().querySelector('button[data-action="edit"][data-id="' + neighborId + '"]') : null;
    if (!target) target = dom.btnNew;
    if (target) target.focus();
  }

  function onListClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('button[data-action]') : null;
    if (!btn) return;
    var action = btn.getAttribute('data-action');
    var id = btn.getAttribute('data-id');
    if (action === 'edit') openEditDialog(id);
    else if (action === 'duplicate') duplicateCourse(id);
    else if (action === 'toggle-publish') quickToggle(id, 'published');
    else if (action === 'toggle-featured') quickToggle(id, 'featured');
    else if (action === 'delete') requestDelete(id);
  }

  /* ======================================================================
     Bulk actions
     ====================================================================== */

  function selectedCourses() {
    if (!state.envelope) return [];
    return state.envelope.courses.filter(function (c) { return isSelected(c.id); });
  }

  function applyBulk(field, value, verb) {
    var picked = selectedCourses();
    if (!picked.length) return;
    var now = nowIso();
    var msg = verb + ' ' + plural(picked.length, 'course') + '.';
    captureUndo('bulk', msg);
    picked.forEach(function (c) {
      c[field] = value;
      c.updatedAt = now;
    });
    commitEnvelope(true);
    if (field === 'status' && value === 'running') msg += ' Published ones are now on the public page.';
    toast(msg);
  }

  function bulkStatus() {
    var picked = selectedCourses();
    if (!picked.length) return;
    var value = dom.bulkStatus.value;
    if (!value) {
      toast('Choose a status first, then press Apply status.', 'error');
      dom.bulkStatus.focus();
      return;
    }
    applyBulk('status', value, 'Set status to ' + (STATUS_LABEL[value] || value) + ' for');
  }

  async function bulkDelete() {
    var picked = selectedCourses();
    if (!picked.length) return;
    var n = picked.length;
    var names = picked.slice(0, 3).map(function (c) { return '“' + c.title + '”'; }).join(', ');
    if (n > 3) names += ' and ' + (n - 3) + ' more';
    var ok = await askConfirm({
      title: 'Delete ' + plural(n, 'course') + '?',
      paragraphs: [
        'Delete ' + names + ' from this browser?',
        'Use Undo straight after if you change your mind; it stays available until your next change or reload.'
      ],
      confirmLabel: 'Delete ' + plural(n, 'course'),
      cancelLabel: 'Keep courses',
      danger: true
    });
    if (!ok) return;
    var ids = picked.map(function (c) { return c.id; });
    captureUndo('bulk-delete', 'Deleted ' + plural(n, 'course') + '.');
    state.envelope.courses = state.envelope.courses.filter(function (c) { return ids.indexOf(c.id) === -1; });
    state.selected = state.selected.filter(function (id) { return ids.indexOf(id) === -1; });
    commitEnvelope(true);
    toast('Deleted ' + plural(n, 'course') + '.' + memoryNote());
    dom.btnNew.focus();
  }

  /* ======================================================================
     Export / import / reset
     ====================================================================== */

  function exportJson() {
    if (!state.envelope) return;
    var text = JSON.stringify(state.envelope, null, 2) + '\n';
    /* Pretty printing is for people; if it would ever exceed what Import
       accepts, fall back to compact JSON so an export always round-trips. */
    if (new Blob([text]).size > MAX_IMPORT_BYTES) text = JSON.stringify(state.envelope) + '\n';
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: 'courses.json' });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast('Exported courses.json — ' + plural(state.envelope.courses.length, 'course') + '.');
  }

  function copyJson() {
    if (!state.envelope) return;
    var text = JSON.stringify(state.envelope, null, 2) + '\n';
    var count = plural(state.envelope.courses.length, 'course');
    function fallbackCopy() {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.setAttribute('aria-hidden', 'true');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '-9999px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var copied = false;
      try { copied = document.execCommand('copy'); } catch (e) { copied = false; }
      document.body.removeChild(area);
      if (dom.btnCopy && !dom.btnCopy.disabled) dom.btnCopy.focus();
      return copied;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        toast('Copied courses.json to the clipboard — ' + count + '.');
      }, function () {
        if (fallbackCopy()) toast('Copied courses.json to the clipboard — ' + count + '.');
        else toast('Couldn’t copy automatically — use Export JSON instead.', 'error');
      });
      return;
    }
    if (fallbackCopy()) toast('Copied courses.json to the clipboard — ' + count + '.');
    else toast('Couldn’t copy automatically — use Export JSON instead.', 'error');
  }

  function formatBytes(n) {
    if (n < 1024) return n + ' bytes';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function importBreakdown(stats) {
    var parts = [];
    if (stats.runningPublic) parts.push(stats.runningPublic + ' running');
    if (stats.upcoming) parts.push(stats.upcoming + ' upcoming');
    if (stats.drafts) parts.push(stats.drafts + ' ' + (stats.drafts === 1 ? 'draft' : 'drafts'));
    if (stats.ended) parts.push(stats.ended + ' ended');
    return parts.join(', ');
  }

  async function handleImportFile(file) {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      openReport(file.name, ['The file is ' + formatBytes(file.size) + '. The limit is ' + formatBytes(MAX_IMPORT_BYTES) + '.']);
      return;
    }
    var text;
    try { text = await file.text(); }
    catch (e) { openReport(file.name, ['The file couldn’t be read.']); return; }
    text = stripBom(text);
    if (text.trim() === '') { openReport(file.name, ['The file is empty.']); return; }

    var parsed;
    try { parsed = JSON.parse(text); }
    catch (e2) {
      openReport(file.name, ['The file isn’t valid JSON' + (e2 && e2.message ? ' (' + e2.message + ')' : '') + '.']);
      return;
    }

    var result = validateEnvelope(parsed);
    if (!result.ok) { openReport(file.name, result.problems); return; }

    var imported = result.envelope;
    var stats = computeStats(imported.courses);
    var breakdown = importBreakdown(stats);
    var currentCount = state.envelope ? state.envelope.courses.length : 0;

    var paragraphs = ['“' + file.name + '” holds ' + plural(stats.total, 'course') + (breakdown ? ' (' + breakdown + ')' : '') + '.'];
    paragraphs.push(currentCount > 0
      ? 'This replaces the ' + plural(currentCount, 'course') + ' currently in this browser. Nothing is sent to the site.'
      : 'These become the courses in this browser. Nothing is sent to the site.');
    if (imported.demo) paragraphs.push('The file is still marked as sample content (demo: true).');

    var ok = await askConfirm({
      title: 'Replace with the imported courses?',
      paragraphs: paragraphs,
      confirmLabel: 'Import and replace',
      cancelLabel: 'Cancel',
      danger: false
    });
    if (!ok) return;

    captureUndo('import', 'Imported ' + plural(stats.total, 'course') + ' from ' + file.name + '.');
    imported.updatedAt = nowIso();
    state.envelope = imported;
    state.edited = true;
    state.storageProblem = null;
    state.loadError = null;
    state.selected = [];
    persist();
    renderAll();
    toast('Imported ' + plural(stats.total, 'course') + ' from ' + file.name + ' — ' + savedPhrase() + '.');
    dom.btnImport.focus();
  }

  async function restoreSeed(wasEdited) {
    var fresh = null;
    try { fresh = await fetchSeed(); }
    catch (e) { fresh = state.seed; }
    if (!fresh) {
      toast('Sample data couldn’t be loaded — check that academy/data/courses.json exists.', 'error');
      return;
    }
    if (wasEdited) captureUndo('reset', 'Restored the sample data.');
    state.seed = fresh;
    state.envelope = clone(fresh);
    state.edited = false;
    state.storageProblem = null;
    state.loadError = null;
    state.selected = [];
    removeStored();
    renderAll();
    toast(wasEdited ? 'Sample data restored — ' + plural(fresh.courses.length, 'course') + '.' : 'Sample data is already loaded.');
    dom.btnReset.focus();
  }

  async function requestReset() {
    if (!state.edited && !state.storageProblem && state.envelope && !state.loadError) {
      await restoreSeed(false);
      return;
    }
    var currentCount = state.envelope ? state.envelope.courses.length : 0;
    var paragraphs = [];
    if (state.edited) {
      paragraphs.push('This replaces the ' + plural(currentCount, 'course') + ' saved in this browser with the sample set from data/courses.json. Use Undo straight after if you change your mind; it stays available until your next change or reload.');
    } else {
      paragraphs.push('This reloads the sample set from data/courses.json.');
    }
    if (state.storageProblem) paragraphs.push('The unreadable saved copy in this browser will also be removed.');
    var ok = await askConfirm({
      title: 'Reset to sample data?',
      paragraphs: paragraphs,
      confirmLabel: 'Reset to sample data',
      cancelLabel: 'Cancel',
      danger: true
    });
    if (!ok) return;
    await restoreSeed(true);
  }

  /* ======================================================================
     Event wiring & boot
     ====================================================================== */

  function renderSortControl() {
    var asc = state.dir === 'asc';
    setText(dom.sortDirIcon, asc ? '↑' : '↓');
    var tip = 'Currently sorted ' + (asc ? 'ascending' : 'descending') + ' — click to reverse';
    dom.sortDir.setAttribute('aria-label', 'Reverse sort direction. ' + tip + '.');
    dom.sortDir.title = tip;
  }

  function clearAllFilters(focusSearch) {
    state.query = '';
    state.status = 'all';
    state.visibility = 'all';
    dom.search.value = '';
    dom.statusFilter.value = 'all';
    dom.visibilityFilter.value = 'all';
    renderList();
    if (focusSearch) dom.search.focus();
  }

  function bindApp() {
    dom.btnSignout.addEventListener('click', function () { signOut(); });

    dom.search.addEventListener('input', function () {
      state.query = dom.search.value;
      renderList();
    });
    dom.statusFilter.addEventListener('change', function () {
      state.status = dom.statusFilter.value;
      renderList();
    });
    dom.visibilityFilter.addEventListener('change', function () {
      state.visibility = dom.visibilityFilter.value;
      renderList();
    });
    dom.sortBy.addEventListener('change', function () {
      state.sort = dom.sortBy.value;
      state.dir = SORT_DEFAULTS[state.sort] || 'asc';
      renderList();
    });
    dom.sortDir.addEventListener('click', function () {
      state.dir = state.dir === 'asc' ? 'desc' : 'asc';
      renderList();
    });
    dom.btnClearFilters.addEventListener('click', function () { clearAllFilters(true); });
    dom.btnClearInline.addEventListener('click', function () { clearAllFilters(true); });

    dom.btnNew.addEventListener('click', openCreateDialog);
    dom.btnEmptyNew.addEventListener('click', openCreateDialog);
    dom.btnExport.addEventListener('click', exportJson);
    dom.btnCopy.addEventListener('click', copyJson);
    dom.btnImport.addEventListener('click', function () {
      dom.importFile.value = '';
      dom.importFile.click();
    });
    dom.importFile.addEventListener('change', function () {
      var file = dom.importFile.files && dom.importFile.files[0];
      if (file) handleImportFile(file);
    });
    dom.btnReset.addEventListener('click', requestReset);
    dom.btnUndo.addEventListener('click', performUndo);

    /* Selection: row/card checkboxes + the two select-all controls. */
    function onBoxChange(e) {
      var t = e.target;
      if (!t || !t.getAttribute || !t.hasAttribute('data-select-id')) return;
      setSelected(t.getAttribute('data-select-id'), t.checked);
      renderBulkBar(getFilteredCourses());
    }
    dom.tbody.addEventListener('change', onBoxChange);
    dom.cards.addEventListener('change', onBoxChange);
    function onSelectAll(e) {
      var filtered = getFilteredCourses();
      filtered.forEach(function (c) { setSelected(c.id, e.target.checked); });
      var boxes = document.querySelectorAll('input[data-select-id]');
      for (var i = 0; i < boxes.length; i++) boxes[i].checked = e.target.checked;
      renderBulkBar(filtered);
    }
    dom.selectAll.addEventListener('change', onSelectAll);
    dom.selectAllBar.addEventListener('change', onSelectAll);

    dom.bulkStatusApply.addEventListener('click', bulkStatus);
    dom.bulkPublish.addEventListener('click', function () { applyBulk('published', true, 'Published'); });
    dom.bulkHide.addEventListener('click', function () { applyBulk('published', false, 'Unpublished'); });
    dom.bulkFeature.addEventListener('click', function () { applyBulk('featured', true, 'Featured'); });
    dom.bulkUnfeature.addEventListener('click', function () { applyBulk('featured', false, 'Removed featured status from'); });
    dom.bulkDelete.addEventListener('click', bulkDelete);
    dom.bulkClear.addEventListener('click', function () {
      clearSelection();
      renderBulkBar(getFilteredCourses());
      dom.selectAllBar.focus();
    });

    dom.btnRetry.addEventListener('click', async function () {
      dom.btnRetry.disabled = true;
      setText(dom.dataErrorText, 'Trying again…');
      await initData();
      dom.btnRetry.disabled = false;
      renderAll();
    });

    dom.tbody.addEventListener('click', onListClick);
    dom.cards.addEventListener('click', onListClick);

    /* Shortcuts: "/" focuses search, "n" opens a new course, and inside the
       course editor Ctrl/Cmd+S or Ctrl/Cmd+Enter saves. All are ignored while
       typing in a field or when another dialog is open. */
    document.addEventListener('keydown', function (e) {
      if (dom.app.hidden) return;
      if (dom.courseDialog.open && !dom.confirmDialog.open && !dom.reportDialog.open && !dom.shortcutsDialog.open) {
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
          var mod = (e.key || '').toLowerCase();
          if (mod === 's' || mod === 'enter') {
            e.preventDefault();
            attemptSave();
            return;
          }
        }
      }
      if (dom.courseDialog.open || dom.confirmDialog.open || dom.reportDialog.open || dom.shortcutsDialog.open) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target;
      var tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
      if (e.key === '/') {
        e.preventDefault();
        dom.search.focus();
      } else if ((e.key === 'n' || e.key === 'N') && !dom.btnNew.disabled) {
        e.preventDefault();
        openCreateDialog();
      }
    });
  }

  async function init() {
    cacheDom();
    bindConfirmDialog();
    bindReportDialog();
    bindShortcutsDialog();
    bindCourseDialog();
    bindApp();

    var session = await readServerSession();
    if (!session) { goToLogin(); return; }

    dom.app.hidden = false;
    await initData();
    renderAll();
    focusMain();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})();
