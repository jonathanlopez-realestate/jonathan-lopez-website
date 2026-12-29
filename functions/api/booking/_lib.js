// Shared helpers for the 15-minute call booking endpoints.
// Files that start with "_" are not routed by Cloudflare Pages.
// Secrets (CALENDLY_TOKEN, TURNSTILE_SECRET) are read from env only and never logged or returned.

export const TZ = "America/Los_Angeles";
export const SLOT_MINUTES = 15;          // call length
export const GAP_MINUTES = 15;           // open time kept between calls
export const START_INCREMENT = 30;       // 15-minute call + 15-minute gap
export const OPEN_MINUTE = 7 * 60 + 30;  // 7:30 AM PT
export const CLOSE_MINUTE = 20 * 60 + 30; // 8:30 PM PT (a call must end by then)
export const MIN_NOTICE_MS = 60 * 60 * 1000; // at least 1 hour ahead
export const HORIZON_DAYS = 30;          // how far ahead the calendar offers dates (API max range is 31 days)
export const AVAIL_CACHE_SECONDS = 60;

const jsonHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin"
};

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...jsonHeaders, ...extra } });
}

export function apiBase(env) {
  return String(env.CALENDLY_API_BASE || "https://api.calendly.com").replace(/\/+$/, "");
}
export function turnstileUrl(env) {
  return env.TURNSTILE_VERIFY_URL || "https://challenges.cloudflare.com/turnstile/v0/siteverify";
}

// Public scheduling page. Used when CALENDLY_SCHEDULING_URL is not set, so "Pick a time" still opens Calendly.
export const DEFAULT_SCHEDULING_URL = "https://calendly.com/jonathanlopezrealestate/15-minute-call";

export function schedulingUrl(env) {
  const u = String((env && env.CALENDLY_SCHEDULING_URL) || "").trim();
  return /^https:\/\/calendly\.com\//i.test(u) ? u : DEFAULT_SCHEDULING_URL;
}

// Branded booking needs a token and Turnstile. The event type URI is optional:
// when it is missing, the server looks it up from CALENDLY_SCHEDULING_URL.
export function configured(env) {
  return !!(env.CALENDLY_TOKEN && env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY && (String(env.CALENDLY_EVENT_TYPE_URI || "").trim() || schedulingUrl(env)));
}

// Same-origin check: browser POSTs send Origin; fall back to Referer. Missing both is rejected.
export function sameOrigin(request) {
  const self = new URL(request.url).origin;
  const origin = request.headers.get("Origin");
  if (origin) return origin === self;
  const ref = request.headers.get("Referer");
  if (ref) { try { return new URL(ref).origin === self; } catch (e) { return false; } }
  return false;
}

export function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || "local";
}

// ---- Pacific Time helpers (DST-safe: all conversions go through Intl with America/Los_Angeles) ----
const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
});
export function ptParts(ms) {
  const o = {};
  for (const p of partsFmt.formatToParts(new Date(ms))) if (p.type !== "literal") o[p.type] = p.value;
  const r = { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second };
  r.date = r.y + "-" + String(r.m).padStart(2, "0") + "-" + String(r.d).padStart(2, "0");
  r.minuteOfDay = r.h * 60 + r.mi;
  return r;
}
export function ptOffsetMs(ms) {
  const p = ptParts(ms);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(ms / 1000) * 1000;
}
// Wall-clock PT (y, m, d, minutes after midnight) to epoch ms.
export function ptWallToMs(y, m, d, minuteOfDay) {
  const guess = Date.UTC(y, m - 1, d, 0, minuteOfDay);
  let off = ptOffsetMs(guess);
  let ms = guess - off;
  const off2 = ptOffsetMs(ms);
  if (off2 !== off) ms = guess - off2;
  return ms;
}
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.getUTCFullYear() + "-" + String(t.getUTCMonth() + 1).padStart(2, "0") + "-" + String(t.getUTCDate()).padStart(2, "0");
}
export function dayStartMs(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return ptWallToMs(y, m, d, 0);
}

// Business rules applied on top of Calendly's own availability.
export function slotAllowed(startMs, nowMs) {
  const p = ptParts(startMs);
  if (p.minuteOfDay < OPEN_MINUTE) return false;
  if (p.minuteOfDay + SLOT_MINUTES > CLOSE_MINUTE) return false;
  if ((p.minuteOfDay - OPEN_MINUTE) % START_INCREMENT !== 0) return false;
  if (startMs < nowMs + MIN_NOTICE_MS) return false;
  return true;
}

// ---- validation ----
export function cleanName(v) {
  const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  if (s.length < 2 || s.length > 80) return null;
  if (!/\p{L}/u.test(s)) return null;
  if (/[<>\u0000-\u001f]/.test(s)) return null;
  if (/https?:|www\./i.test(s)) return null;
  return s;
}
export function cleanEmail(v) {
  const s = String(v == null ? "" : v).trim();
  if (s.length < 6 || s.length > 254) return null;
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(s)) return null;
  return s;
}
// US numbers by default; +country numbers accepted. Returns E.164 or null.
export function cleanPhone(v) {
  let s = String(v == null ? "" : v).trim();
  if (!s || s.length > 30) return null;
  const plus = s.startsWith("+");
  const digits = s.replace(/\D/g, "");
  if (!plus) {
    if (digits.length === 10 && /^[2-9]\d{2}[2-9]/.test(digits)) return "+1" + digits;
    if (digits.length === 11 && digits[0] === "1" && /^[2-9]\d{2}[2-9]/.test(digits.slice(1))) return "+" + digits;
    return null;
  }
  if (digits.length < 8 || digits.length > 15 || digits[0] === "0") return null;
  if (digits[0] === "1" && !(digits.length === 11 && /^1[2-9]\d{2}[2-9]/.test(digits))) return null;
  return "+" + digits;
}
export function formatPhoneDisplay(e164) {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164 || "");
  return m ? "(" + m[1] + ") " + m[2] + "-" + m[3] : (e164 || "");
}

export function cleanTag(v) {
  const s = String(v == null ? "" : v).trim().toLowerCase();
  if (!s || s.includes("@") || (s.replace(/\D/g, "").length >= 7)) return "";
  return s.replace(/[^a-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

// ---- Calendly ----
export async function calendlyFetch(env, path, init = {}, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(apiBase(env) + path, {
      ...init,
      signal: ctrl.signal,
      headers: {
        Authorization: "Bearer " + env.CALENDLY_TOKEN,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(init.headers || {})
      }
    });
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    return { status: res.status, body, headers: res.headers };
  } catch (e) {
    return { status: 0, body: null, timeout: e && e.name === "AbortError", error: true };
  } finally {
    clearTimeout(t);
  }
}

// Available start times (epoch ms) from Calendly for [fromMs, toMs), split into <= 31 day windows.
export async function fetchAvailable(env, fromMs, toMs, eventType) {
  const out = [];
  const MAX = 31 * 24 * 3600 * 1000 - 60000;
  let a = fromMs;
  while (a < toMs) {
    const b = Math.min(toMs, a + MAX);
    const q = new URLSearchParams({
      event_type: eventType || env.CALENDLY_EVENT_TYPE_URI,
      start_time: new Date(a).toISOString(),
      end_time: new Date(b).toISOString()
    });
    const r = await calendlyFetch(env, "/event_type_available_times?" + q.toString(), { method: "GET" });
    if (r.status !== 200 || !r.body || !Array.isArray(r.body.collection)) {
      return { ok: false, status: r.status, timeout: !!r.timeout };
    }
    for (const s of r.body.collection) {
      if (s && (s.status === undefined || s.status === "available")) {
        const ms = Date.parse(s.start_time);
        if (Number.isFinite(ms)) out.push(ms);
      }
    }
    a = b;
  }
  return { ok: true, times: Array.from(new Set(out)).sort((x, y) => x - y) };
}

export async function verifyTurnstile(env, token, ip) {
  if (!token || typeof token !== "string" || token.length > 4096) return false;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const form = new FormData();
    form.append("secret", env.TURNSTILE_SECRET);
    form.append("response", token);
    if (ip && ip !== "local") form.append("remoteip", ip);
    const res = await fetch(turnstileUrl(env), { method: "POST", body: form, signal: ctrl.signal });
    const j = await res.json().catch(() => ({}));
    return !!(j && j.success === true);
  } catch (e) {
    return false;
  } finally {
    clearTimeout(t);
  }
}

// Best-effort per-isolate rate limit (Cloudflare may run many isolates, so this is a speed bump, not a guarantee).
const buckets = new Map();
export function rateLimit(key, limit, windowMs, now = Date.now()) {
  const b = buckets.get(key);
  if (!b || now - b.start > windowMs) { buckets.set(key, { start: now, n: 1 }); return true; }
  b.n += 1;
  if (buckets.size > 5000) buckets.clear();
  return b.n <= limit;
}

// Idempotency store: Cache API keeps a finished result for retries with the same request id.
export async function idemGet(id) {
  try {
    const c = await caches.default.match(new Request("https://booking-idem.invalid/" + id));
    return c ? await c.json() : null;
  } catch (e) { return null; }
}
export async function idemPut(id, value) {
  try {
    await caches.default.put(
      new Request("https://booking-idem.invalid/" + id),
      new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=900" } })
    );
  } catch (e) {}
}
export const inflight = new Map();

// ---- event type lookup ----
// GET /users/me needs users:read. GET /event_types needs event_types:read.
const EVENT_TYPE_TTL_MS = 6 * 60 * 60 * 1000;
let eventTypeMem = { key: "", uri: "", at: 0 };

function normSched(u) {
  try {
    const x = new URL(String(u || ""));
    return (x.origin + x.pathname).replace(/\/+$/, "").toLowerCase();
  } catch (e) {
    return String(u || "").split("?")[0].replace(/\/+$/, "").toLowerCase();
  }
}

async function eventTypeCacheGet(key) {
  if (eventTypeMem.uri && eventTypeMem.key === key && Date.now() - eventTypeMem.at < EVENT_TYPE_TTL_MS) return eventTypeMem.uri;
  try {
    const hit = await caches.default.match(new Request("https://booking-event-type.invalid/" + encodeURIComponent(key)));
    if (hit) {
      const j = await hit.json();
      if (j && j.uri) {
        eventTypeMem = { key, uri: j.uri, at: Date.now() };
        return j.uri;
      }
    }
  } catch (e) {}
  return "";
}

async function eventTypeCachePut(key, uri) {
  eventTypeMem = { key, uri, at: Date.now() };
  try {
    await caches.default.put(
      new Request("https://booking-event-type.invalid/" + encodeURIComponent(key)),
      new Response(JSON.stringify({ uri }), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=21600" } })
    );
  } catch (e) {}
}

// Returns { ok, uri, status }. Uses CALENDLY_EVENT_TYPE_URI when set.
// Otherwise finds the event whose scheduling_url matches CALENDLY_SCHEDULING_URL.
export async function resolveEventType(env) {
  const explicit = String(env.CALENDLY_EVENT_TYPE_URI || "").trim();
  if (explicit) return { ok: true, uri: explicit };
  const want = normSched(schedulingUrl(env));
  if (!env.CALENDLY_TOKEN || !want) return { ok: false, status: 0 };
  const cached = await eventTypeCacheGet(want);
  if (cached) return { ok: true, uri: cached };

  const me = await calendlyFetch(env, "/users/me", { method: "GET" });
  if (me.status !== 200 || !me.body || !me.body.resource || !me.body.resource.uri) {
    return { ok: false, status: me.status };
  }
  const user = me.body.resource.uri;
  let pageToken = "";
  for (let i = 0; i < 10; i++) {
    const q = new URLSearchParams({ user, count: "100" });
    if (pageToken) q.set("page_token", pageToken);
    const list = await calendlyFetch(env, "/event_types?" + q.toString(), { method: "GET" });
    if (list.status !== 200 || !list.body || !Array.isArray(list.body.collection)) {
      return { ok: false, status: list.status };
    }
    for (const et of list.body.collection) {
      if (et && et.uri && normSched(et.scheduling_url) === want) {
        await eventTypeCachePut(want, et.uri);
        return { ok: true, uri: et.uri };
      }
    }
    pageToken = list.body.pagination && list.body.pagination.next_page_token;
    if (!pageToken) break;
  }
  return { ok: false, status: 404 };
}
