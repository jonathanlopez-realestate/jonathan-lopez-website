/* booking.js : Free 15-minute call booking window for jonathanlopezrealestate.com
   Plain JS, loaded only on pages that show a booking button.
   Talks to /api/booking/config, /api/booking/availability and /api/booking/create (Cloudflare Pages Functions).
   Without JavaScript, every "Pick a time" link goes to /api/booking/go, which opens the standard Calendly page. */
(function () {
  "use strict";

  /* ---------- COPY (edit the consent sentence here only) ---------- */
  var CONSENT_TEXT = "By booking, you agree that I can call or email you about this appointment. This doesn't sign you up for marketing emails or texts.";
  /* ---------------------------------------------------------------- */

  var TZ = "America/Los_Angeles";
  var doc = document;
  var prefill = { name: "", email: "", phone: "" };
  var cfg = null, cfgPromise = null;
  var overlay = null, dialog = null, opener = null;
  var state = null;
  var tsLoaded = false, tsWidget = null, tsToken = "", tsWaiters = [];

  function $(s, r) { return (r || doc).querySelector(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uuid() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    var s = ""; for (var i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s.slice(0, 8) + "-" + s.slice(8, 12) + "-" + s.slice(12, 16) + "-" + s.slice(16, 20) + "-" + s.slice(20);
  }

  /* Optional analytics: only if the tracking script exposes an event function. */
  function track(name, params) {
    try {
      var t = window.__jlTrack;
      if (t && typeof t.event === "function") t.event(name, params || {});
    } catch (e) {}
  }

  /* ---------- Pacific Time formatting ---------- */
  function fmt(iso, opts) {
    return new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: TZ }, opts)).format(new Date(iso));
  }
  function ptDateKey(iso) {
    var p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso)).forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day;
  }
  function longDate(iso) { return fmt(iso, { weekday: "long", month: "long", day: "numeric", year: "numeric" }); }
  function shortDate(iso) { return fmt(iso, { weekday: "long", month: "long", day: "numeric" }); }
  function clock(iso) { return fmt(iso, { hour: "numeric", minute: "2-digit" }); }
  function range(startIso, endIso) { return clock(startIso) + " to " + clock(endIso) + " PT"; }
  function endOf(startIso) { return new Date(Date.parse(startIso) + 15 * 60000).toISOString(); }
  function keyLabel(key) {
    var d = new Date(key + "T12:00:00Z");
    return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(d);
  }
  function keyShort(key) {
    var d = new Date(key + "T12:00:00Z");
    return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).format(d);
  }

  /* ---------- validation (same rules as the server) ---------- */
  function vName(v) { v = String(v || "").replace(/\s+/g, " ").trim(); return v.length >= 2 && v.length <= 80 && /[A-Za-z\u00C0-\u024F]/.test(v) && !/[<>]/.test(v) && !/https?:|www\./i.test(v); }
  function vEmail(v) { v = String(v || "").trim(); return v.length >= 6 && v.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(v); }
  function vPhone(v) {
    var s = String(v || "").trim(); if (!s || s.length > 30) return false;
    var plus = s.charAt(0) === "+", d = s.replace(/\D/g, "");
    if (!plus) return (d.length === 10 && /^[2-9]\d{2}[2-9]/.test(d)) || (d.length === 11 && /^1[2-9]\d{2}[2-9]/.test(d));
    if (d.length < 8 || d.length > 15 || d.charAt(0) === "0") return false;
    if (d.charAt(0) === "1" && !(d.length === 11 && /^1[2-9]\d{2}[2-9]/.test(d))) return false;
    return true;
  }
  function showPhone(v) {
    var d = String(v || "").replace(/\D/g, "");
    if (d.length === 11 && d.charAt(0) === "1") d = d.slice(1);
    if (d.length === 10 && String(v).trim().charAt(0) !== "+" || (d.length === 10 && /^\+1/.test(String(v).trim()))) return "(" + d.slice(0, 3) + ") " + d.slice(3, 6) + "-" + d.slice(6);
    return String(v || "").trim();
  }

  /* ---------- prefill from the form just submitted ---------- */
  function remember(form) {
    if (!form) return;
    function val(names) {
      for (var i = 0; i < names.length; i++) { var el = form.querySelector("[name='" + names[i] + "']"); if (el && el.value && el.value.trim()) return el.value.trim(); }
      return "";
    }
    var n = val(["Full Name", "Name", "First Name"]);
    var e = val(["Email Address", "Email"]);
    var p = val(["Phone"]);
    if (n) prefill.name = n;
    if (e) prefill.email = e;
    if (p) prefill.phone = p;
  }
  doc.addEventListener("submit", function (e) { if (e.target && e.target.tagName === "FORM") remember(e.target); }, true);
  doc.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("#sg-addr-send, [data-skip-submit], form button[type=submit]") : null;
    if (b) remember(b.closest("form"));
  }, true);

  /* ---------- config ---------- */
  function loadConfig() {
    if (cfgPromise) return cfgPromise;
    cfgPromise = fetch("/api/booking/config", { headers: { Accept: "application/json" }, credentials: "same-origin" })
      .then(function (r) { return r.json(); })
      .then(function (j) { cfg = j || {}; return cfg; })
      .catch(function () { cfg = { enabled: false }; return cfg; });
    return cfgPromise;
  }

  /* ---------- Turnstile ---------- */
  function loadTurnstile(cb) {
    if (window.turnstile) { cb(); return; }
    tsWaiters.push(cb);
    if (tsLoaded) return;
    tsLoaded = true;
    window.__jlBookingTurnstile = function () { var w = tsWaiters; tsWaiters = []; w.forEach(function (f) { try { f(); } catch (e) {} }); };
    var s = doc.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__jlBookingTurnstile";
    s.async = true; s.defer = true;
    s.onerror = function () { tsWaiters = []; };
    doc.head.appendChild(s);
  }
  function renderTurnstile() {
    var box = $(".jlb-turnstile", dialog);
    if (!box || !cfg || !cfg.turnstile_site_key) return;
    tsToken = "";
    loadTurnstile(function () {
      try {
        if (tsWidget !== null) { try { window.turnstile.remove(tsWidget); } catch (e) {} tsWidget = null; }
        box.innerHTML = "";
        tsWidget = window.turnstile.render(box, {
          sitekey: cfg.turnstile_site_key,
          appearance: "interaction-only",
          callback: function (t) { tsToken = t; },
          "expired-callback": function () { tsToken = ""; },
          "error-callback": function () { tsToken = ""; }
        });
      } catch (e) {}
    });
  }
  function waitForToken(ms) {
    return new Promise(function (resolve) {
      var start = Date.now();
      (function poll() {
        if (tsToken) return resolve(tsToken);
        try { if (tsWidget !== null && window.turnstile) { var t = window.turnstile.getResponse(tsWidget); if (t) { tsToken = t; return resolve(t); } } } catch (e) {}
        if (Date.now() - start > ms) return resolve("");
        setTimeout(poll, 200);
      })();
    });
  }

  /* ---------- dialog shell ---------- */
  function buildShell() {
    overlay = doc.createElement("div");
    overlay.className = "jlb-overlay";
    overlay.hidden = true;
    overlay.innerHTML = '<div class="jlb" role="dialog" aria-modal="true" aria-labelledby="jlb-title"></div>';
    doc.body.appendChild(overlay);
    dialog = $(".jlb", overlay);
    overlay.addEventListener("mousedown", function (e) { if (e.target === overlay) close(); });
    doc.addEventListener("keydown", function (e) {
      if (!overlay || overlay.hidden) return;
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key === "Tab") trapTab(e);
    });
  }
  function focusables() {
    return Array.prototype.filter.call(dialog.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select, textarea, iframe, [tabindex]:not([tabindex='-1'])"), function (el) {
      return el.offsetParent !== null && !el.closest("[hidden]") && el.tabIndex !== -1;
    });
  }
  function trapTab(e) {
    var f = focusables();
    if (!f.length) { e.preventDefault(); dialog.focus(); return; }
    var first = f[0], last = f[f.length - 1], a = doc.activeElement;
    if (e.shiftKey && (a === first || !dialog.contains(a))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (a === last || !dialog.contains(a))) { e.preventDefault(); first.focus(); }
  }

  function side(compact, chosen) {
    return '<aside class="jlb-side' + (compact ? " jlb-compact" : "") + '">' +
      '<div class="jlb-mrow"><p class="jlb-label">Jonathan Lopez</p></div>' +
      '<h2 id="jlb-title">Free 15-minute call with me</h2>' +
      '<p class="jlb-lede">Pick a time and I\'ll call you.</p>' +
      '<div class="jlb-facts"><div class="jlb-fact"><b>15 minutes</b><span>Phone call</span></div><div class="jlb-fact"><b>Phone call</b><span>I call you at your number</span></div></div>' +
      (chosen ? '<div class="jlb-chosen"><p class="jlb-label">Your appointment</p><p class="jlb-cdate">' + esc(longDate(chosen)) + '</p><p>' + esc(range(chosen, endOf(chosen))) + '</p><p>15-minute phone call</p></div>' : "") +
      "</aside>";
  }
  function steps(n) {
    var names = ["1. Time", "2. Details", "3. Confirmed"];
    return '<ol class="jlb-steps">' + names.map(function (s, i) { return '<li' + (i === n ? ' class="is-active" aria-current="step"' : "") + ">" + s + "</li>"; }).join("") + "</ol>";
  }
  var tick = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="' + (doc.body.classList.contains("home-booking") ? "#D8C19B" : "#C9A24D") + '" stroke-width="1.8"/></svg>';

  var PUBLIC_CALENDLY = "https://calendly.com/jonathanlopezrealestate/15-minute-call";
  var UNCONFIRMED_TEXT = "I couldn't confirm that. Check your email for a confirmation before you pick another time.";

  function publicPageUrl() {
    var base = (cfg && cfg.fallback_url) || PUBLIC_CALENDLY;
    try {
      var c = new URL(base, location.origin);
      if (c.pathname.indexOf("/api/booking/go") === 0) return PUBLIC_CALENDLY;
      return c.toString();
    } catch (e) { return PUBLIC_CALENDLY; }
  }
  function openPublicPage() {
    location.assign(publicPageUrl());
  }

  function open(btn) {
    opener = btn || doc.activeElement;
    // Pick up anything typed into the optional phone field after the form was sent.
    if (btn && btn.closest) { var host = btn.closest("form"); if (host) remember(host); }
    if (!overlay) buildShell();
    state = {
      step: "time", slots: null, byDate: {}, loading: true, error: "",
      month: null, date: null, slot: null,
      details: { name: prefill.name || "", email: prefill.email || "", phone: prefill.phone || "" },
      requestId: null, sending: false, notice: "", booked: null, placement: (btn && btn.getAttribute("data-book-placement")) || "website"
    };
    overlay.hidden = false;
    doc.documentElement.classList.add("jlb-lock");
    renderLoading();
    loadConfig().then(function () {
      if (!cfg || !cfg.enabled) { openPublicPage(); return; }
      return loadSlots(false);
    }).catch(function () { openPublicPage(); });
    track("booking_open", { placement: state.placement });
  }
  function close() {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    doc.documentElement.classList.remove("jlb-lock");
    if (opener && opener.focus) { try { opener.focus({ preventScroll: true }); } catch (e) { opener.focus(); } }
  }

  function renderLoading() {
    dialog.innerHTML = side(false) + '<main class="jlb-main"><div class="jlb-top">' + steps(0) + '</div><h3 class="jlb-h">Select a date and time</h3><p class="jlb-status" role="status">Loading available times...</p><div class="jlb-bottom"><button type="button" class="jlb-link jlb-close">Close and go back</button></div></main>';
    bindCommon();
    focusFirst();
  }
  function focusFirst() {
    var h = $(".jlb-h", dialog) || $("#jlb-title", dialog);
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }

  function loadSlots(fresh) {
    state.loading = true;
    return fetch("/api/booking/availability" + (fresh ? "?fresh=1" : ""), { headers: { Accept: "application/json" }, credentials: "same-origin" })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!state) return;
        state.loading = false;
        if (!res.ok || !res.j.ok) {
          if (res.j && res.j.fallback_url) cfg = Object.assign({}, cfg || {}, { fallback_url: res.j.fallback_url });
          if (!res.j || res.j.error === "not_configured" || res.status === 401 || res.status === 403 || res.status === 503) { openPublicPage(); return; }
          renderFallback(res.j && res.j.error === "rate_limited" ? "The calendar is busy right now." : "I couldn't load the available times.");
          return;
        }
        setSlots(res.j.slots || [], res.j.first_date, res.j.last_date);
        renderTime(true);
      })
      .catch(function () { if (state) { state.loading = false; renderFallback("I couldn't load the available times."); } });
  }
  function setSlots(list, first, last) {
    state.slots = list;
    state.byDate = {};
    list.forEach(function (s) { var k = ptDateKey(s); (state.byDate[k] = state.byDate[k] || []).push(s); });
    state.first = first || ptDateKey(new Date().toISOString());
    state.last = last || state.first;
    var dates = Object.keys(state.byDate).sort();
    if (!state.date || !state.byDate[state.date]) state.date = dates[0] || null;
    if (state.slot && list.indexOf(state.slot) === -1) state.slot = null;
    if (!state.month) state.month = (state.date || state.first).slice(0, 7);
  }

  /* ---------- step 1: date and time ---------- */
  function renderTime(focus) {
    var keep = doc.activeElement && dialog.contains(doc.activeElement) ? doc.activeElement.getAttribute("data-fk") : null;
    dialog.innerHTML = side(false) + '<main class="jlb-main"><div class="jlb-top">' + steps(0) + "</div>" +
      '<div class="jlb-alert" role="alert"' + (state.notice ? "" : " hidden") + ">" + esc(state.notice) + "</div>" +
      '<h3 class="jlb-h">Select a date and time</h3>' +
      '<div class="jlb-pick"><div class="jlb-cal">' + calendarHtml() +
      '<p class="jlb-legend"><span class="jlb-swatch" aria-hidden="true"></span><span>' + (state.date ? "Selected: " + esc(keyLabel(state.date)) : "Pick a date") + "</span></p>" +
      '<div class="jlb-tz"><b>Pacific Time (PT)</b><p class="jlb-hours">' + (doc.body.classList.contains("home-booking") ? "" : "Every day, 7:30 AM to 8:30 PM PT.<br>") + 'Book at least 1 hour ahead.</p></div></div>' +
      '<div class="jlb-times">' + timesHtml() + "</div></div>" +
      '<div class="jlb-bottom"><button type="button" class="jlb-link jlb-close">Close and go back</button></div></main>';
    bindCommon();
    bindCalendar();
    if (keep) { var el = dialog.querySelector('[data-fk="' + keep + '"]'); if (el && !el.disabled) { el.focus({ preventScroll: true }); return; } }
    if (focus) focusFirst();
  }

  function calendarHtml() {
    var ym = state.month, y = +ym.slice(0, 4), m = +ym.slice(5, 7);
    var monthName = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(y, m - 1, 1)));
    var firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    var days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var prevYm = m === 1 ? (y - 1) + "-12" : y + "-" + String(m - 1).padStart(2, "0");
    var nextYm = m === 12 ? (y + 1) + "-01" : y + "-" + String(m + 1).padStart(2, "0");
    var canPrev = prevYm >= state.first.slice(0, 7);
    var canNext = nextYm <= state.last.slice(0, 7);
    var h = '<div class="jlb-month"><button type="button" class="jlb-arrow" data-nav="-1" data-fk="prev" aria-label="Previous month"' + (canPrev ? "" : " disabled") + '>&#8249;</button><p class="jlb-monthname" aria-live="polite">' + monthName + '</p><button type="button" class="jlb-arrow" data-nav="1" data-fk="next" aria-label="Next month"' + (canNext ? "" : " disabled") + '>&#8250;</button></div>';
    h += '<div class="jlb-grid" role="grid" aria-label="' + monthName + '"><div role="row" style="display:contents">';
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(function (d) { h += '<div class="jlb-dow" role="columnheader" aria-label="' + d + '">' + d + "</div>"; });
    h += '</div><div role="row" style="display:contents">';
    for (var i = 0; i < firstDow; i++) h += '<div class="jlb-blank" role="gridcell"></div>';
    var focusKey = state.date && state.date.slice(0, 7) === ym ? state.date : null;
    if (!focusKey) { for (var dd = 1; dd <= days; dd++) { var kk = ym + "-" + String(dd).padStart(2, "0"); if (state.byDate[kk]) { focusKey = kk; break; } } }
    for (var d = 1; d <= days; d++) {
      var key = ym + "-" + String(d).padStart(2, "0");
      var avail = !!state.byDate[key];
      var sel = key === state.date;
      h += '<div role="gridcell" aria-selected="' + sel + '" style="display:contents"><button type="button" class="jlb-day' + (sel ? " is-selected" : "") + '" data-date="' + key + '" data-fk="d' + key + '" aria-label="' + esc(keyLabel(key)) + (avail ? "" : ", no times available") + '" aria-pressed="' + sel + '" tabindex="' + (key === focusKey ? "0" : "-1") + '"' + (avail ? "" : " disabled") + ">" + d + "</button></div>";
      if ((firstDow + d) % 7 === 0 && d !== days) h += '</div><div role="row" style="display:contents">';
    }
    h += "</div></div>";
    return h;
  }
  function timesHtml() {
    if (!state.date) return '<h4 class="jlb-h4">No open times right now</h4><p class="jlb-small">Please call or text me at <a href="tel:+13108614572">310.861.4572</a>.</p>';
    var list = state.byDate[state.date] || [];
    var h = '<h4 class="jlb-h4">' + esc(keyShort(state.date)) + '</h4><div class="jlb-slots" role="group" aria-label="Available times, Pacific Time">';
    list.forEach(function (s) {
      var sel = s === state.slot;
      h += '<button type="button" class="jlb-slot' + (sel ? " is-selected" : "") + '" data-slot="' + esc(s) + '" data-fk="s' + esc(s) + '" aria-pressed="' + sel + '">' + (sel ? tick : "") + esc(clock(s)) + '<span class="jlb-sr"> PT</span></button>';
    });
    h += '</div><p class="jlb-small">All times are Pacific Time. Calls start 30 minutes apart.</p><div class="jlb-timefoot">';
    h += '<p class="jlb-selection" aria-live="polite">' + (state.slot ? "Selected: " + esc(range(state.slot, endOf(state.slot))) : "Pick a time to continue") + "</p>";
    h += '<button type="button" class="jlb-primary" data-continue data-fk="continue"' + (state.slot ? "" : " disabled") + ">Continue</button></div>";
    return h;
  }
  function bindCalendar() {
    dialog.querySelectorAll("[data-nav]").forEach(function (b) {
      b.addEventListener("click", function () {
        var y = +state.month.slice(0, 4), m = +state.month.slice(5, 7) + (+b.getAttribute("data-nav"));
        if (m === 0) { m = 12; y--; } if (m === 13) { m = 1; y++; }
        state.month = y + "-" + String(m).padStart(2, "0");
        renderTime(false);
        var nb = dialog.querySelector('[data-nav="' + b.getAttribute("data-nav") + '"]'); if (nb && !nb.disabled) nb.focus();
      });
    });
    dialog.querySelectorAll(".jlb-day").forEach(function (b) {
      b.addEventListener("click", function () { pickDate(b.getAttribute("data-date")); });
      b.addEventListener("keydown", function (e) {
        var map = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
        var key = b.getAttribute("data-date");
        var target = null;
        if (e.key in map) target = shiftKey(key, map[e.key]);
        else if (e.key === "Home") target = shiftKey(key, -new Date(key + "T12:00:00Z").getUTCDay());
        else if (e.key === "End") target = shiftKey(key, 6 - new Date(key + "T12:00:00Z").getUTCDay());
        else if (e.key === "PageUp" || e.key === "PageDown") target = shiftMonth(key, e.key === "PageUp" ? -1 : 1);
        else return;
        e.preventDefault();
        if (!target || target < state.first || target > state.last) return;
        if (target.slice(0, 7) !== state.month) state.month = target.slice(0, 7);
        var all = dialog.querySelectorAll(".jlb-day");
        // re-render only if month changed
        if (!dialog.querySelector('[data-date="' + target + '"]')) { renderTime(false); }
        var t = dialog.querySelector('[data-date="' + target + '"]');
        if (t) { dialog.querySelectorAll(".jlb-day").forEach(function (x) { x.tabIndex = -1; }); t.tabIndex = 0; t.focus(); }
      });
    });
    dialog.querySelectorAll(".jlb-slot").forEach(function (b) {
      b.addEventListener("click", function () {
        state.slot = b.getAttribute("data-slot");
        state.requestId = null;
        renderTime(false);
        var s = dialog.querySelector('[data-slot="' + state.slot + '"]'); if (s) s.focus({ preventScroll: true });
      });
    });
    var c = $("[data-continue]", dialog);
    if (c) c.addEventListener("click", function () { if (!state.slot) return; state.notice = ""; state.step = "details"; renderDetails(true); });
  }
  function shiftKey(key, n) {
    var d = new Date(key + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function shiftMonth(key, n) {
    var y = +key.slice(0, 4), m = +key.slice(5, 7) + n, d = +key.slice(8, 10);
    if (m === 0) { m = 12; y--; } if (m === 13) { m = 1; y++; }
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return y + "-" + String(m).padStart(2, "0") + "-" + String(Math.min(d, last)).padStart(2, "0");
  }
  function pickDate(key) {
    state.date = key; state.slot = null; state.requestId = null;
    renderTime(false);
    var t = dialog.querySelector('[data-date="' + key + '"]'); if (t) t.focus({ preventScroll: true });
  }

  /* ---------- step 2: details ---------- */
  function renderDetails(focus) {
    var s = state.slot;
    var d = state.details;
    dialog.innerHTML = side(true, s) + '<main class="jlb-main"><div class="jlb-top">' + steps(1) + '<button type="button" class="jlb-link jlb-topback" data-back>Back to date and time</button></div>' +
      '<div class="jlb-alert" role="alert"' + (state.notice ? "" : " hidden") + ">" + (state.noticeHtml || esc(state.notice)) + "</div>" +
      '<button type="button" class="jlb-link jlb-back jlb-mobileonly" data-back>Back to date and time</button>' +
      '<div class="jlb-appt jlb-mobileonly"><p class="jlb-cdate">' + esc(longDate(s)) + "</p><p>" + esc(range(s, endOf(s))) + "</p><p>15-minute phone call</p></div>" +
      '<form class="jlb-form" novalidate><h3 class="jlb-h">Enter your details</h3><p class="jlb-intro">All three fields are required.</p>' +
      field("name", "Name", "text", "name", d.name) +
      '<div class="jlb-two">' + field("email", "Email", "email", "email", d.email) + field("phone", "Phone number", "tel", "tel", d.phone) + "</div>" +
      '<p class="jlb-hint">I\'ll call you at this phone number.</p>' +
      '<div class="jlb-hp" aria-hidden="true"><label for="jlb-company">Company</label><input type="text" id="jlb-company" name="company" tabindex="-1" autocomplete="off"></div>' +
      '<div class="jlb-consent"><p>' + esc(CONSENT_TEXT) + '</p><a href="/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a></div>' +
      '<div class="jlb-turnstile"></div>' +
      '<button type="submit" class="jlb-primary" data-submit>Schedule my call</button>' +
      '<p class="jlb-status" role="status" aria-live="polite"></p></form>' +
      '<div class="jlb-bottom"><button type="button" class="jlb-link jlb-backlink" data-back>Back to date and time</button><button type="button" class="jlb-link jlb-close">Close and go back</button></div></main>';
    bindCommon();
    dialog.querySelectorAll("[data-back]").forEach(function (b) { b.addEventListener("click", function () { saveDetails(); state.notice = ""; state.noticeHtml = ""; state.step = "time"; renderTime(true); }); });
    var form = $(".jlb-form", dialog);
    form.addEventListener("input", function (e) { var k = e.target && e.target.name; if (k === "name" || k === "email" || k === "phone") setFieldError(k, ""); });
    form.addEventListener("submit", function (e) { e.preventDefault(); submit(form); });
    renderTurnstile();
    if (focus) focusFirst();
  }
  function field(id, label, type, ac, value) {
    return '<div class="jlb-field"><label for="jlb-' + id + '"><span>' + label + ' <span aria-hidden="true">*</span><span class="jlb-sr">required</span></span><span aria-hidden="true">Required</span></label>' +
      '<input id="jlb-' + id + '" name="' + id + '" type="' + type + '" autocomplete="' + ac + '" required aria-required="true" value="' + esc(value) + '"' + (type === "tel" ? ' inputmode="tel"' : "") + ' aria-describedby="jlb-' + id + '-err">' +
      '<p class="jlb-fielderr" id="jlb-' + id + '-err" hidden></p></div>';
  }
  function saveDetails() {
    ["name", "email", "phone"].forEach(function (k) { var el = $("#jlb-" + k, dialog); if (el) state.details[k] = el.value; });
  }
  function setFieldError(k, msg) {
    var el = $("#jlb-" + k, dialog), err = $("#jlb-" + k + "-err", dialog);
    if (!el) return;
    if (msg) { el.setAttribute("aria-invalid", "true"); err.textContent = msg; err.hidden = false; }
    else { el.removeAttribute("aria-invalid"); err.textContent = ""; err.hidden = true; }
  }

  function arrivalUtm() {
    var out = {};
    try {
      var a = window.__jlTrack && typeof window.__jlTrack.arrival === "function" ? window.__jlTrack.arrival() : null;
      if (!a) { var raw = sessionStorage.getItem("jl_arrival_v1"); a = raw ? JSON.parse(raw) : null; }
      if (a) { ["utm_source", "utm_medium", "utm_campaign", "utm_content"].forEach(function (k) { if (a[k]) out[k] = a[k]; }); if (a.src && !out.utm_content) out.utm_content = a.src; }
    } catch (e) {}
    try {
      var q = new URLSearchParams(location.search);
      ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(function (k) { if (q.get(k)) out[k] = q.get(k); });
    } catch (e) {}
    return out;
  }

  function submit(form) {
    if (state.sending) return;
    saveDetails();
    var d = state.details, bad = null;
    var errs = {
      name: vName(d.name) ? "" : "Please enter your name.",
      email: vEmail(d.email) ? "" : "Please enter a valid email address.",
      phone: vPhone(d.phone) ? "" : "Please enter a valid phone number."
    };
    ["name", "email", "phone"].forEach(function (k) { setFieldError(k, errs[k]); if (errs[k] && !bad) bad = k; });
    if (bad) { $("#jlb-" + bad, dialog).focus(); return; }
    if (!state.requestId) state.requestId = uuid();
    state.sending = true;
    var btn = $("[data-submit]", dialog), status = $(".jlb-status", dialog);
    btn.disabled = true; btn.textContent = "Scheduling..."; status.textContent = "";
    var hp = $("#jlb-company", dialog);
    waitForToken(8000).then(function (token) {
      var ctrl = window.AbortController ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 20000) : null;
      return fetch("/api/booking/create", {
        method: "POST", credentials: "same-origin", signal: ctrl ? ctrl.signal : undefined,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          start: state.slot, name: d.name, email: d.email, phone: d.phone,
          turnstile: token, request_id: state.requestId, placement: state.placement,
          utm: arrivalUtm(), company: hp ? hp.value : ""
        })
      }).then(function (r) { if (timer) clearTimeout(timer); return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, j: j }; }); });
    }).then(function (res) {
      state.sending = false;
      var j = res.j || {};
      if (res.status === 200 && j.ok === true && j.booked === true) {
        state.booked = { start: j.start || state.slot, end: j.end || endOf(state.slot), name: d.name, email: d.email, phone: d.phone };
        state.step = "done";
        renderDone();
        track("booking_complete", { placement: state.placement });
        return;
      }
      resetButton();
      if (j.error === "invalid_fields") {
        var f = j.fields || {}, first = null;
        ["name", "email", "phone"].forEach(function (k) { setFieldError(k, f[k] || ""); if (f[k] && !first) first = k; });
        if (f.start) { state.notice = "Please pick a date and time."; state.step = "time"; renderTime(true); return; }
        if (first) $("#jlb-" + first, dialog).focus();
        return;
      }
      if (j.error === "unconfirmed" || j.error === "timeout") {
        renderUnconfirmed(j.message || UNCONFIRMED_TEXT);
        return;
      }
      if (j.error === "not_configured") {
        if (j.fallback_url) cfg = Object.assign({}, cfg || {}, { fallback_url: j.fallback_url });
        openPublicPage();
        return;
      }
      if (j.error === "slot_taken") {
        state.notice = "Sorry, that time was just taken. Please pick another time.";
        state.slot = null; state.requestId = null;
        if (Array.isArray(j.slots)) setSlots(j.slots, state.first, state.last);
        state.step = "time";
        renderTime(true);
        if (!Array.isArray(j.slots)) loadSlots(true);
        return;
      }
      if (j.error === "verification_failed") {
        tsToken = ""; try { if (tsWidget !== null && window.turnstile) window.turnstile.reset(tsWidget); } catch (e) {}
        showNotice("Please complete the quick security check, then tap Schedule my call again.");
        return;
      }
      // Daily limit, rate limit, API error, timeout: offer the standard Calendly page with details filled in.
      state.requestId = j.error === "timeout" ? state.requestId : null;
      renderFallback(j.error === "daily_limit" ? "Online booking through this calendar is full for today." : "I couldn't finish booking your call here.");
    }).catch(function () {
      state.sending = false;
      resetButton();
      // The request may have reached Calendly even if the browser did not get an answer.
      renderUnconfirmed(UNCONFIRMED_TEXT);
    });
  }
  function resetButton() {
    var btn = $("[data-submit]", dialog);
    if (btn) { btn.disabled = false; btn.textContent = "Schedule my call"; }
  }
  function showNotice(msg) {
    var a = $(".jlb-alert", dialog);
    if (a) { a.textContent = msg; a.hidden = false; }
  }

  /* ---------- fallback to the standard Calendly page ---------- */
  function fallbackHref() {
    var base = (cfg && cfg.fallback_url) || "";
    var d = state ? state.details : prefill;
    if (!base) {
      var u = new URL("/api/booking/go", location.origin);
      if (d.name) u.searchParams.set("name", d.name);
      if (d.email) u.searchParams.set("email", d.email);
      return u.pathname + u.search;
    }
    try {
      var c = new URL(base);
      if (d.name) c.searchParams.set("name", d.name);
      if (d.email) c.searchParams.set("email", d.email);
      if (state && state.slot) { var k = ptDateKey(state.slot); c.searchParams.set("month", k.slice(0, 7)); }
      c.searchParams.set("utm_source", "website");
      c.searchParams.set("utm_medium", "booking-fallback");
      return c.toString();
    } catch (e) { return base; }
  }
  function renderUnconfirmed(msg) {
    if (!state) return;
    if (dialog.querySelector(".jlb-form")) saveDetails();
    dialog.innerHTML = side(true, state.slot) + '<main class="jlb-main jlb-fallback"><div class="jlb-top">' + steps(1) + "</div>" +
      '<h3 class="jlb-h" tabindex="-1">Please check your email</h3>' +
      '<div class="jlb-alert" role="alert">' + esc(msg || UNCONFIRMED_TEXT) + "</div>" +
      '<p class="jlb-changes">Or call or text me at <a href="tel:+13108614572">310.861.4572</a>.</p>' +
      '<div class="jlb-bottom"><button type="button" class="jlb-link jlb-close">Close and go back</button></div></main>';
    bindCommon();
    focusFirst();
  }

  function renderFallback(msg) {
    if (!state) return;
    if (dialog.querySelector(".jlb-form")) saveDetails();
    var d = state.details;
    var when = state.slot ? "<p class=\"jlb-confirm\">Your time: " + esc(longDate(state.slot)) + ", " + esc(range(state.slot, endOf(state.slot))) + ". Please pick it again on the next page if it is still open.</p>" : "";
    dialog.innerHTML = side(true, state.slot) + '<main class="jlb-main jlb-fallback"><div class="jlb-top">' + steps(state.slot ? 1 : 0) + "</div>" +
      '<h3 class="jlb-h" tabindex="-1">Let\'s book your call another way</h3>' +
      '<div class="jlb-alert" role="alert">' + esc(msg) + " You can book on my standard scheduling page instead" + ((d.name || d.email) ? ", with your details filled in" : "") + ".</div>" + when +
      '<a class="jlb-primary" href="' + esc(fallbackHref()) + '" target="_blank" rel="noopener">Open my scheduling page</a>' +
      '<p class="jlb-changes">Or call or text me at <a href="tel:+13108614572">310.861.4572</a>.</p>' +
      '<div class="jlb-bottom">' + (state.slots ? '<button type="button" class="jlb-link jlb-backlink" data-retry>Try the calendar again</button>' : "") + '<button type="button" class="jlb-link jlb-close">Close and go back</button></div></main>';
    bindCommon();
    var r = $("[data-retry]", dialog);
    if (r) r.addEventListener("click", function () { state.notice = ""; renderLoading(); loadSlots(true); });
    focusFirst();
  }

  /* ---------- step 3: confirmed ---------- */
  function renderDone() {
    var b = state.booked;
    var first = (b.name || "").trim().split(/\s+/)[0];
    dialog.innerHTML = side(true, b.start) + '<main class="jlb-main jlb-done"><div class="jlb-top">' + steps(2) + "</div>" +
      '<div class="jlb-donehead"><span class="jlb-check" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 16 16"><path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="' + (doc.body.classList.contains("home-booking") ? "#D8C19B" : "#C9A24D") + '" stroke-width="1.8"/></svg></span><h3 class="jlb-h" tabindex="-1">Your call is booked.</h3></div>' +
      '<p class="jlb-confirm" role="status">' + (first ? "Thanks, " + esc(first) + ". " : "Thanks. ") + "I\'ll call you then.</p>" +
      '<dl class="jlb-summary">' +
      '<div class="jlb-row"><dt>Date</dt><dd>' + esc(longDate(b.start)) + "</dd></div>" +
      '<div class="jlb-row"><dt>Time</dt><dd>' + esc(range(b.start, b.end)) + "</dd></div>" +
      '<div class="jlb-row"><dt>Call</dt><dd>15-minute phone call</dd></div>' +
      '<div class="jlb-row"><dt>Phone</dt><dd>' + esc(showPhone(b.phone)) + "</dd></div>" +
      '<div class="jlb-row"><dt>Email</dt><dd>' + esc(b.email) + "</dd></div></dl>" +
      '<p class="jlb-changes">Need to change or cancel? Use the link in your booking confirmation email.</p>' +
      '<button type="button" class="jlb-primary jlb-close">Close and go back</button></main>';
    bindCommon();
    focusFirst();
  }

  function bindCommon() {
    dialog.querySelectorAll(".jlb-close").forEach(function (b) { b.addEventListener("click", close); });
  }

  /* ---------- page buttons ---------- */
  doc.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("[data-book-open]") : null;
    if (a) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      loadConfig().then(function () {
        if (!cfg || !cfg.enabled) { openPublicPage(); return; }
        open(a);
      }).catch(function () { openPublicPage(); });
      return;
    }
    var s = e.target && e.target.closest ? e.target.closest("[data-book-skip]") : null;
    if (s) {
      var box = s.closest(".book-after");
      if (box) {
        box.hidden = true;
        var host = box.parentNode;
        var next = host.querySelector("a, button, summary, input");
        if (next && next.focus) next.focus({ preventScroll: true });
      }
    }
  });

  // Match the homepage hero booking button to the valuation button above it.
  var heroCall = $("#hero-call");
  var heroMain = $(".hero-sub > .cta");
  if (heroCall && heroMain) {
    var matchHeroWidth = function () {
      heroCall.style.setProperty("--main-width", heroMain.getBoundingClientRect().width + "px");
    };
    matchHeroWidth();
    window.addEventListener("resize", matchHeroWidth);
    window.addEventListener("load", matchHeroWidth);
    if (window.ResizeObserver) new ResizeObserver(matchHeroWidth).observe(heroMain);
    if (doc.fonts) doc.fonts.ready.then(matchHeroWidth);
  }

  // Warm the public config so the first open is quick.
  if (doc.querySelector("[data-book-open]")) {
    if (window.requestIdleCallback) requestIdleCallback(function () { loadConfig(); }, { timeout: 4000 });
    else setTimeout(loadConfig, 2000);
  }
})();
