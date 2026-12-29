/* =========================================================
   jl-track.js  ·  Jonathan Lopez Real Estate  ·  lead source tracking
   One shared file for every page.

   - Loads Google Analytics 4 after the page has loaded (never blocks first paint),
     with Google signals and ad personalization signals off.
     Not loaded when the browser sends Global Privacy Control or in ?preview=1 mode.
   - Remembers, for this browser tab session, how the visitor first arrived:
     utm_source, utm_medium, utm_campaign, utm_content, ?src=, referring site, landing path.
   - Adds that arrival source to each lead form's Web3Forms submission and appends a short
     "Source: ..." line to the note the Follow Up Boss pixel reads on submit.
     Existing source / farm / src values are never changed, only appended to.
   - Sends GA4 events only for real actions: generate_lead after a successful submission,
     lead_step2_details for a successful second step, calculator_start, guide_download,
     contact_click (phone / text links).
   - Never reads or stores names, emails, phone numbers or addresses, and strips query
     strings from the event URLs it builds. (Google's own page view keeps the page address, including campaign tags.)
   - Fails safely: every hook is wrapped so a tracking error never stops a form.
   ========================================================= */
(function () {
  "use strict";

  /* ---------- SETTINGS ---------- */
  var GA_MEASUREMENT_ID = "G-D6XWWKG060";
  var STORE_KEY = "jl_arrival_v1";
  /* ------------------------------ */

  var W3 = "api.web3forms.com/submit";
  var loc = window.location;
  var PREVIEW = false;
  try { PREVIEW = /[?&]preview=1\b/.test(loc.search); } catch (e) {}
  try {
    if (PREVIEW) sessionStorage.setItem("jl_preview", "1");
    else if (/thank-you/.test(loc.pathname) && sessionStorage.getItem("jl_preview") === "1") PREVIEW = true;
    else if (!/thank-you/.test(loc.pathname)) sessionStorage.removeItem("jl_preview");
  } catch (e) {}
  var GPC = false;
  try { GPC = navigator.globalPrivacyControl === true; } catch (e) {}

  function safe(fn, fallback) { try { return fn(); } catch (e) { return fallback; } }

  /* ---------- helpers ---------- */
  function cleanPath(p) {
    p = String(p || "/").split("?")[0].split("#")[0];
    p = p.replace(/\/index(\.html)?$/i, "/").replace(/\.html$/i, "");
    return p || "/";
  }
  function looksPersonal(v) {
    v = String(v || "");
    if (v.indexOf("@") !== -1 || /%40/i.test(v)) return true;          // email
    if ((v.replace(/\D/g, "").length) >= 7) return true;                 // phone-like
    if (/\d+\s*[a-z]*\s+(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|pl|place|cir|circle)\b/i.test(v)) return true; // street address
    return false;
  }
  function cleanTag(v, max) {
    v = String(v || "").trim();
    if (!v || looksPersonal(v)) return "";
    return v.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, max || 60);
  }
  function hostOf(u) {
    return safe(function () { return new URL(u).hostname.toLowerCase().replace(/^www\./, ""); }, "");
  }
  function isOwnHost(h) {
    var own = loc.hostname.toLowerCase().replace(/^www\./, "");
    return !h || h === own || h === "localhost" || h === "127.0.0.1";
  }
  function refLabel(ref) {
    var h = hostOf(ref);
    if (!ref || isOwnHost(h)) return { host: "", label: "direct" };
    var path = safe(function () { return new URL(ref).pathname.toLowerCase(); }, "");
    var label = "other-site";
    if (/(^|\.)google\.[a-z.]+$/.test(h)) {
      // Google Business Profile only when the referrer really shows Maps; a plain google.com referrer is search.
      label = (/^maps\.google\./.test(h) || path.indexOf("/maps") === 0) ? "google-business-profile" : "google-search";
    } else if (h === "maps.app.goo.gl" || h === "g.page" || h === "business.google.com") label = "google-business-profile";
    else if (/(^|\.)instagram\.com$/.test(h)) label = "instagram";
    else if (/(^|\.)youtube\.com$/.test(h) || h === "youtu.be") label = "youtube";
    else if (/(^|\.)facebook\.com$/.test(h) || h === "fb.me" || h === "fb.com") label = "facebook";
    else if (/(^|\.)tiktok\.com$/.test(h)) label = "tiktok";
    else if (/(^|\.)linkedin\.com$/.test(h) || h === "lnkd.in") label = "linkedin";
    else if (/(^|\.)bing\.com$/.test(h)) label = "bing-search";
    return { host: h, label: label };
  }

  /* ---------- arrival (first page of this tab session wins) ---------- */
  var memArrival = null;
  function readArrival() {
    if (memArrival) return memArrival;
    var s = safe(function () { return window.sessionStorage.getItem(STORE_KEY); }, null);
    if (s) { var o = safe(function () { return JSON.parse(s); }, null); if (o && o.v === 1) { memArrival = o; return o; } }
    return null;
  }
  function captureArrival() {
    var existing = readArrival();
    if (existing) return existing;
    var q = safe(function () { return new URLSearchParams(loc.search); }, null);
    var get = function (k) { return q ? cleanTag(q.get(k)) : ""; };
    var ref = refLabel(document.referrer || "");
    var a = {
      v: 1,
      utm_source: get("utm_source"),
      utm_medium: get("utm_medium"),
      utm_campaign: get("utm_campaign"),
      utm_content: get("utm_content"),
      src: get("src"),
      ref_host: ref.host,
      ref_label: ref.label,
      landing: cleanPath(loc.pathname)
    };
    memArrival = a;
    safe(function () { window.sessionStorage.setItem(STORE_KEY, JSON.stringify(a)); });
    return a;
  }
  function sourceParts(a) {
    var parts = [];
    if (a.utm_source || a.utm_medium || a.utm_campaign || a.utm_content) {
      parts.push(a.utm_source || a.ref_label || "tagged-link");
      if (a.utm_medium) parts.push(a.utm_medium);
      if (a.utm_campaign) parts.push(a.utm_campaign);
      if (a.utm_content) parts.push(a.utm_content);
      if (a.src) parts.push("src " + a.src);
    } else if (a.src) {
      parts.push("src " + a.src);
      if (a.ref_host) parts.push("from " + a.ref_host);
    } else if (a.ref_host) {
      parts.push(a.ref_label);
      if (a.ref_label === "other-site" || a.ref_label === "google-business-profile") parts.push(a.ref_host);
    } else {
      parts.push("direct");
    }
    return parts;
  }
  function sourceLine() {
    var a = captureArrival();
    return "Source: " + sourceParts(a).join(" / ") + " (landed on " + a.landing + ")";
  }
  function sourceSummary() {
    return sourceParts(captureArrival()).join(" / ");
  }

  /* ---------- Google Analytics 4 ---------- */
  var IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname);
  var gaAllowed = !PREVIEW && !GPC && (/^G-[A-Z0-9]{6,}$/.test(GA_MEASUREMENT_ID));
  var gaLoaded = false;
  function gtag() { window.dataLayer.push(arguments); }
  function cleanUrl(u) {
    return safe(function () { var x = new URL(u, loc.href); return x.origin + x.pathname; }, "");
  }
  function loadGA() {
    if (!gaAllowed || gaLoaded) return;
    gaLoaded = true;
    safe(function () {
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || gtag;
      window.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
      window.gtag("js", new Date());
      var ref = document.referrer || "";
      var refClean = ref ? (isOwnHost(hostOf(ref)) ? cleanUrl(ref) : safe(function () { return new URL(ref).origin + "/"; }, "")) : "";
      var cfg = {
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        page_location: loc.origin + loc.pathname,
        page_referrer: refClean
      };
      // The query string is stripped above, so pass the cleaned campaign tags explicitly.
      var q = new URLSearchParams(loc.search);
      [["utm_source", "campaign_source"], ["utm_medium", "campaign_medium"], ["utm_campaign", "campaign_name"], ["utm_content", "campaign_content"]].forEach(function (m) {
        var v = cleanTag(q.get(m[0]));
        if (v) cfg[m[1]] = v;
      });
      window.gtag("config", GA_MEASUREMENT_ID, cfg);
      var s = document.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA_MEASUREMENT_ID);
      document.head.appendChild(s);
    });
  }
  function gaEvent(name, params) {
    if (!gaAllowed) return;
    safe(function () {
      loadGA();
      var a = captureArrival();
      var p = {
        page_path: cleanPath(loc.pathname),
        page_location: loc.origin + loc.pathname,
        arrival_source: sourceSummary(),
        landing_page: a.landing
      };
      for (var k in (params || {})) p[k] = params[k];
      window.gtag("event", name, p);
    });
  }
  function afterLoad(fn) {
    var run = function () {
      if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 2500 });
      else setTimeout(fn, 1200);
    };
    if (document.readyState === "complete") run();
    else window.addEventListener("load", run);
  }

  /* ---------- forms ---------- */
  function isLeadForm(f) {
    if (!f || !f.tagName || f.tagName !== "FORM") return false;
    if (f.hasAttribute("data-jl-form")) return true;
    var act = f.getAttribute("action") || "";
    return act.indexOf("web3forms.com") !== -1;
  }
  function formName(f) {
    var id = f.id || f.getAttribute("data-placement") || "";
    var path = cleanPath(loc.pathname).replace(/^\//, "").replace(/\//g, "-") || "home";
    return (path + (id ? ":" + id : "")).slice(0, 80);
  }
  function noteField(f) {
    // The off-screen note the FUB pixel reads. Only readonly/aria-hidden notes; never a visible message box.
    var t = f.querySelector("textarea[name='Message']");
    if (t && (t.readOnly || t.getAttribute("aria-hidden") === "true")) return t;
    return null;
  }
  function appendLine(text, line) {
    text = String(text || "");
    if (text.indexOf(line) !== -1) return text;
    return text ? text + " | " + line : line;
  }
  var patched = [];
  function patchNote(t) {
    // Wrap the note's value setter so every write by the page code keeps the source line,
    // no matter which submit listener runs first.
    if (!t || patched.indexOf(t) !== -1) return;
    var d = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
    if (!d || !d.set || !d.get) return;
    patched.push(t);
    Object.defineProperty(t, "value", {
      configurable: true,
      enumerable: d.enumerable,
      get: function () { return d.get.call(this); },
      set: function (v) { d.set.call(this, appendLine(v, safe(sourceLine, ""))); }
    });
  }
  function stampNote(f) {
    safe(function () {
      var line = sourceLine();
      var t = noteField(f);
      if (t) {
        patchNote(t);
        var d = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
        d.set.call(t, appendLine(d.get.call(t), line));
        return;
      }
      // Visible message box (contact form): leave it alone; give FUB an off-screen text field instead.
      var x = f.querySelector("input[data-jl-src]");
      if (!x) {
        x = document.createElement("input");
        x.type = "text"; x.name = "Lead Source"; x.readOnly = true; x.tabIndex = -1;
        x.setAttribute("aria-hidden", "true"); x.setAttribute("autocomplete", "off"); x.setAttribute("data-jl-src", "1");
        x.style.cssText = "position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden;opacity:0";
        f.appendChild(x);
      }
      x.value = line;
    });
  }

  function addSourceToBody(body) {
    var a = captureArrival(), line = sourceLine();
    var extra = {
      lead_source: sourceSummary(),
      landing_page: a.landing,
      referrer_site: a.ref_host || ""
    };
    if (a.utm_source) extra.utm_source = a.utm_source;
    if (a.utm_medium) extra.utm_medium = a.utm_medium;
    if (a.utm_campaign) extra.utm_campaign = a.utm_campaign;
    if (a.utm_content) extra.utm_content = a.utm_content;
    if (a.src) extra.src_tag = a.src;
    if (typeof body === "string") {
      var o = JSON.parse(body);
      if (!o || typeof o !== "object") return body;
      for (var k in extra) if (!(k in o)) o[k] = extra[k];
      if ("Message" in o || true) o.Message = appendLine(o.Message, line);
      return JSON.stringify(o);
    }
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      for (var k2 in extra) if (!body.has(k2)) body.append(k2, extra[k2]);
      var m = body.has("Message") ? String(body.get("Message") || "") : "";
      body.set("Message", appendLine(m, line));
      return body;
    }
    if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) {
      for (var k3 in extra) if (!body.has(k3)) body.append(k3, extra[k3]);
      body.set("Message", appendLine(body.get("Message") || "", line));
      return body;
    }
    return body;
  }

  // Which form / step a Web3Forms request belongs to.
  var pending = null;   // { form: HTMLFormElement, step2: boolean }
  var leadSent = [];    // forms that already produced generate_lead on this page
  function markPending(form, step2) { pending = { form: form, step2: !!step2, at: Date.now() }; }
  function formFromBody(body) {
    // Fallback: match by page when no submit/click was seen.
    var forms = Array.prototype.filter.call(document.forms, isLeadForm);
    return forms.length === 1 ? forms[0] : (forms[0] || null);
  }
  function onDelivered(info) {
    safe(function () {
      if (PREVIEW) return;
      var f = info && info.form;
      var name = f ? formName(f) : cleanPath(loc.pathname);
      if (info && info.step2) { gaEvent("lead_step2_details", { form_name: name }); return; }
      if (f && leadSent.indexOf(f) !== -1) return;
      if (f) leadSent.push(f);
      gaEvent("generate_lead", { form_name: name });
    });
  }

  function wrapFetch() {
    if (typeof window.fetch !== "function") return;
    var orig = window.fetch;
    window.fetch = function (input, init) {
      var isW3 = false, info = null;
      try {
        var url = typeof input === "string" ? input : (input && input.url) || "";
        isW3 = url.indexOf(W3) !== -1;
        if (isW3 && init && init.body != null) {
          init = Object.assign({}, init);
          try { init.body = addSourceToBody(init.body); } catch (e) {}
          var p = pending; pending = null;
          var fm = p ? p.form : formFromBody(init.body);
          // Read the step from the form as it is right now: the page sends its request inside its own
          // submit handler, which can run before our submit listener records the step.
          info = { form: fm, step2: fm ? isStep2(fm) : (p ? p.step2 : false) };
        }
      } catch (e) { isW3 = false; }
      var pr = orig.call(this, input, init);
      if (!isW3 || !info) return pr;
      try {
        pr.then(function (res) {
          safe(function () {
            if (!res || !res.ok) return;
            res.clone().json().catch(function () { return {}; }).then(function (j) {
              if (!j || j.success !== false) onDelivered(info);
            });
          });
        }, function () {});
      } catch (e) {}
      return pr;
    };
  }

  var STEP2_BUTTONS = "#sg-addr-send, #sy-addr-send, #ms-send";
  function isStep2(f) {
    return safe(function () {
      if (f.id === "ms-form") {
        var s2 = f.querySelector('.ms-step[data-step="2"]');
        return !(s2 && !s2.hidden);      // step 3 (optional phone) is a second step
      }
      if (f.id === "sg-form") { var g1 = document.getElementById("sg-step1"); return !!(g1 && g1.hidden); }
      if (f.id === "sy-form") { var y1 = document.getElementById("sy-step1"); return !!(y1 && y1.hidden); }
      if (f.querySelector("#hv-address")) {
        // Homepage two-step form: step 1 sends name + email, step 2 sends the optional address/phone.
        var hs = f.querySelectorAll(".step");
        return !!(hs.length > 1 && hs[1] && !hs[1].hidden);
      }
      // Street Report and Ask Your Neighbor show several screens but send only once, at the end.
      return false;
    }, false);
  }

  function bindForms() {
    Array.prototype.forEach.call(document.forms, function (f) {
      if (!isLeadForm(f) || f.__jlTrack) return;
      f.__jlTrack = true;
      stampNote(f);
      // Bubble phase on the form, registered after the page's own submit handler and before the
      // deferred FUB pixel attaches, so the note is already written and the pixel reads the appended line.
      f.addEventListener("submit", function () {
        safe(function () {
          stampNote(f);
          var step2 = false;
          if (f.id === "ms-form") {
            var s2 = f.querySelector('.ms-step[data-step="2"]');
            step2 = !(s2 && !s2.hidden);      // step 3 re-post (phone) is a second step
          } else if (f.id === "sg-form") {
            var g1 = document.getElementById("sg-step1");
            step2 = !!(g1 && g1.hidden);
          } else if (f.id === "sy-form") {
            var y1 = document.getElementById("sy-step1");
            step2 = !!(y1 && y1.hidden);
          } else if (f.querySelector("#hv-address")) {
            // Homepage two-step form: step 1 sends name + email, step 2 sends the optional address/phone.
            var hs = f.querySelectorAll(".step");
            step2 = !!(hs.length > 1 && hs[1] && !hs[1].hidden);
          }
          // Street Report and Ask Your Neighbor show several screens but send only once, at the end.
          // Only real sends count as pending; invalid attempts are harmless because no request follows,
          // and the next real submit overwrites it.
          markPending(f, step2);
        });
      }, false);
    });
    document.addEventListener("click", function (e) {
      safe(function () {
        var b = e.target && e.target.closest ? e.target.closest(STEP2_BUTTONS) : null;
        if (!b) return;
        var f = b.closest("form");
        if (f) { stampNote(f); markPending(f, true); }
      });
    }, true);
  }

  /* ---------- other events ---------- */
  function bindClicks() {
    document.addEventListener("click", function (e) {
      safe(function () {
        var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
        if (!a) return;
        var href = a.getAttribute("href") || "";
        if (/^tel:/i.test(href)) gaEvent("contact_click", { contact_method: "phone" });
        else if (/^sms:/i.test(href)) gaEvent("contact_click", { contact_method: "text" });
        else if (a.id === "sg-dl" || /(^|\/)assets\/Sellers-Guide\.pdf/i.test(href) || /(^|\/)guides\/[^\/]+\.pdf/i.test(href)) {
          gaEvent("guide_download", { guide_name: href.split("/").pop().split("?")[0] });
        }
      });
    }, true);

    if (/^\/net-sheet\/?$/.test(cleanPath(loc.pathname))) {
      var started = false;
      var start = function (e) {
        safe(function () {
          if (started) return;
          var t = e.target;
          if (!t || !t.closest) return;
          if (!t.closest("#screen1, .calc, input[type=range], select, button")) return;
          if (t.closest("#leadForm")) return;
          started = true;
          gaEvent("calculator_start", { calculator_name: "seller-net-calculator" });
        });
      };
      document.addEventListener("input", start, true);
      document.addEventListener("change", start, true);
      document.addEventListener("click", function (e) {
        safe(function () {
          var b = e.target && e.target.closest ? e.target.closest("#toStep2Btn, .chip, .nbhd-btn, [data-neighborhood], [data-timeline]") : null;
          if (b && !started) { started = true; gaEvent("calculator_start", { calculator_name: "seller-net-calculator" }); }
        });
      }, true);
    }
  }

  function init() {
    safe(captureArrival);
    safe(bindForms);
    safe(bindClicks);
  }

  safe(captureArrival);
  safe(wrapFetch);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  afterLoad(loadGA);

  // Shared hook for other scripts (booking window).
  safe(function () { window.__jlTrack = { event: gaEvent, arrival: captureArrival, sourceLine: sourceLine, gaAllowed: gaAllowed, gpc: GPC, preview: PREVIEW }; });
})();
