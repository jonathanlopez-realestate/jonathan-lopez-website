import { json, configured, schedulingUrl, ptParts, addDays, dayStartMs, slotAllowed, fetchAvailable, resolveEventType, rateLimit, clientIp, HORIZON_DAYS, AVAIL_CACHE_SECONDS, TZ } from "./_lib.js";

// GET /api/booking/availability
// Returns bookable start times (UTC ISO) grouped by Pacific date, after applying the business rules.
// Calendly stays the authority: only times Calendly lists as available are returned.
export async function onRequestGet({ request, env, waitUntil }) {
  if (!configured(env)) {
    return json({ ok: false, error: "not_configured", fallback_url: schedulingUrl(env) }, 503);
  }
  if (!rateLimit("avail:" + clientIp(request), 40, 60000)) {
    return json({ ok: false, error: "rate_limited", fallback_url: schedulingUrl(env) }, 429);
  }
  const now = Date.now();
  const url = new URL(request.url);
  const fresh = url.searchParams.get("fresh") === "1";

  // Cache key is rounded to the minute so repeated loads share one Calendly call.
  const cacheKey = new Request("https://booking-avail.invalid/v1/" + Math.floor(now / 60000));
  if (!fresh) {
    try {
      const hit = await caches.default.match(cacheKey);
      if (hit) {
        const data = await hit.json();
        return json(filterNow(data, Date.now()));
      }
    } catch (e) {}
  }

  const today = ptParts(now).date;
  const lastDay = addDays(today, HORIZON_DAYS);
  const from = now + 60000; // start_time cannot be in the past
  const to = Math.min(dayStartMs(addDays(lastDay, 1)), now + 31 * 86400000 - 120000);
  const et = await resolveEventType(env);
  if (!et.ok) {
    return json({ ok: false, error: "not_configured", fallback_url: schedulingUrl(env) }, 503);
  }
  const r = await fetchAvailable(env, from, to, et.uri);
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) {
      return json({ ok: false, error: "not_configured", fallback_url: schedulingUrl(env) }, 503);
    }
    const code = r.status === 429 ? "rate_limited" : "unavailable";
    return json({ ok: false, error: code, fallback_url: schedulingUrl(env) }, r.status === 429 ? 429 : 502);
  }
  const data = {
    ok: true,
    timezone: TZ,
    generated_at: new Date(now).toISOString(),
    first_date: today,
    last_date: lastDay,
    slots: r.times.filter((ms) => slotAllowed(ms, now)).map((ms) => new Date(ms).toISOString()),
    fallback_url: schedulingUrl(env)
  };
  try {
    const put = caches.default.put(cacheKey, new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json", "Cache-Control": "max-age=" + AVAIL_CACHE_SECONDS }
    }));
    if (waitUntil) waitUntil(put); else await put;
  } catch (e) {}
  return json(filterNow(data, Date.now()));
}

// A cached list can be up to a minute old; drop anything now inside the 1-hour notice window.
function filterNow(data, now) {
  return { ...data, slots: (data.slots || []).filter((s) => slotAllowed(Date.parse(s), now)) };
}
