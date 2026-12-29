import {
  json, configured, schedulingUrl, sameOrigin, clientIp, slotAllowed, fetchAvailable, calendlyFetch,
  verifyTurnstile, cleanName, cleanEmail, cleanPhone, cleanTag, rateLimit, idemGet, idemPut, inflight,
  ptParts, TZ, resolveEventType
} from "./_lib.js";

const UNCONFIRMED_TEXT = "I couldn't confirm that. Check your email for a confirmation before you pick another time.";

function unconfirmed(fallback_url) {
  return { status: 504, body: { ok: false, error: "unconfirmed", message: UNCONFIRMED_TEXT, fallback_url } };
}

// POST /api/booking/create
// Body: { start, name, email, phone, turnstile, request_id, placement, utm:{...}, company (honeypot) }
// Never reports "booked" unless Calendly answered 201 with an invitee resource.
export async function onRequestPost({ request, env }) {
  const fallback_url = schedulingUrl(env);
  if (!sameOrigin(request)) return json({ ok: false, error: "forbidden" }, 403);
  if (!configured(env)) return json({ ok: false, error: "not_configured", fallback_url }, 503);

  const ct = request.headers.get("Content-Type") || "";
  if (!ct.includes("application/json")) return json({ ok: false, error: "bad_request" }, 415);
  let body;
  try {
    const text = await request.text();
    if (text.length > 8000) return json({ ok: false, error: "bad_request" }, 413);
    body = JSON.parse(text);
  } catch (e) {
    return json({ ok: false, error: "bad_request" }, 400);
  }
  if (!body || typeof body !== "object") return json({ ok: false, error: "bad_request" }, 400);

  // Honeypot: real people never fill this hidden field. Answer like a validation error, call nothing.
  if (body.company) return json({ ok: false, error: "invalid_fields", fields: {} }, 400);

  const ip = clientIp(request);
  if (!rateLimit("create:" + ip, 12, 10 * 60000)) {
    return json({ ok: false, error: "rate_limited", fallback_url }, 429);
  }

  const fields = {};
  const name = cleanName(body.name); if (!name) fields.name = "Please enter your name.";
  const email = cleanEmail(body.email); if (!email) fields.email = "Please enter a valid email address.";
  const phone = cleanPhone(body.phone); if (!phone) fields.phone = "Please enter a valid phone number.";
  const startMs = typeof body.start === "string" ? Date.parse(body.start) : NaN;
  if (!Number.isFinite(startMs)) fields.start = "Please pick a date and time.";
  const requestId = typeof body.request_id === "string" && /^[A-Za-z0-9-]{16,64}$/.test(body.request_id) ? body.request_id : null;
  if (!requestId) return json({ ok: false, error: "bad_request" }, 400);
  if (Object.keys(fields).length) return json({ ok: false, error: "invalid_fields", fields }, 400);

  // Retry or double tap with the same request id: return the stored result, never book twice.
  // A previous timeout is stored as a marker, not as a final answer, because Calendly may have booked it.
  const prior = await idemGet(requestId);
  const priorUnconfirmed = !!(prior && prior.unconfirmed);
  if (prior && !priorUnconfirmed) return json(prior.body, prior.status);
  if (inflight.has(requestId)) {
    const r = await inflight.get(requestId);
    return json(r.body, r.status);
  }

  const work = (async () => {
    // Spam gate before any Calendly call, so a bot cannot spend the 5 daily bookings without passing Turnstile.
    const human = await verifyTurnstile(env, body.turnstile, ip);
    if (!human) return { status: 403, body: { ok: false, error: "verification_failed" } };

    const et = await resolveEventType(env);
    if (!et.ok) return { status: 503, body: { ok: false, error: "not_configured", fallback_url } };
    const eventType = et.uri;

    const now = Date.now();
    if (!slotAllowed(startMs, now)) {
      if (priorUnconfirmed) return unconfirmed(fallback_url);
      const fresh = await freshSlots(env, now, eventType);
      return { status: 409, body: { ok: false, error: "slot_taken", slots: fresh, fallback_url } };
    }

    // Recheck this slot with Calendly right before booking.
    const day = ptParts(startMs).date;
    const check = await fetchAvailable(env, Math.max(now + 60000, startMs - 60000), startMs + 60000, eventType);
    if (!check.ok) {
      if (check.status === 401 || check.status === 403) {
        return { status: 503, body: { ok: false, error: "not_configured", fallback_url } };
      }
      if (priorUnconfirmed) return unconfirmed(fallback_url);
      return { status: check.status === 429 ? 429 : 502, body: { ok: false, error: check.status === 429 ? "rate_limited" : "upstream_error", fallback_url } };
    }
    if (!check.times.includes(startMs)) {
      // After a timeout, a missing slot may be this person's own booking. Do not say someone else took it.
      if (priorUnconfirmed) return unconfirmed(fallback_url);
      const fresh = await freshSlots(env, Date.now(), eventType);
      return { status: 409, body: { ok: false, error: "slot_taken", date: day, slots: fresh, fallback_url } };
    }

    const utm = body.utm && typeof body.utm === "object" ? body.utm : {};
    const placement = cleanTag(body.placement) || "website";
    const payload = {
      event_type: eventType,
      start_time: new Date(startMs).toISOString(),
      invitee: { name, email, timezone: TZ },
      // Event location must be "Phone call: I will call the invitee" (outbound_call) on the Calendly event.
      location: { kind: "outbound_call", location: phone },
      tracking: {
        utm_source: cleanTag(utm.utm_source) || "website",
        utm_medium: cleanTag(utm.utm_medium) || "booking",
        utm_campaign: cleanTag(utm.utm_campaign) || "15-minute-call",
        utm_content: cleanTag(utm.utm_content) || placement,
        utm_term: cleanTag(utm.utm_term) || null,
        salesforce_uuid: null
      }
    };
    const res = await calendlyFetch(env, "/invitees", { method: "POST", body: JSON.stringify(payload) }, 12000);

    if (res.status === 201 && res.body && res.body.resource && (res.body.resource.uri || res.body.resource.event)) {
      return {
        status: 200,
        body: {
          ok: true,
          booked: true,
          start: new Date(startMs).toISOString(),
          end: new Date(startMs + 15 * 60000).toISOString()
        }
      };
    }
    if (res.status === 429) {
      // Free plan: 5 bookings per day through the API. Offer the standard Calendly page instead.
      return { status: 429, body: { ok: false, error: "daily_limit", fallback_url } };
    }
    if (res.status === 401 || res.status === 403) {
      return { status: 503, body: { ok: false, error: "not_configured", fallback_url } };
    }
    if (res.status === 400 || res.status === 404 || res.status === 422) {
      // Could be a slot that was taken a moment ago, or a setup problem (location, required question).
      const again = await fetchAvailable(env, Math.max(Date.now() + 60000, startMs - 60000), startMs + 60000, eventType);
      const errText = JSON.stringify(res.body || {}).toLowerCase();
      const saysTaken = /no longer available|not available|already booked|unavailable|start_time/.test(errText) && !/location|question|payment/.test(errText);
      if ((again.ok && !again.times.includes(startMs)) || (res.status === 400 && saysTaken)) {
        if (priorUnconfirmed) return unconfirmed(fallback_url);
        const fresh = await freshSlots(env, Date.now(), eventType);
        return { status: 409, body: { ok: false, error: "slot_taken", slots: fresh, fallback_url } };
      }
      return { status: 502, body: { ok: false, error: "upstream_error", fallback_url } };
    }
    // Timeout (status 0) or 5xx: Calendly may have created the booking. Do not claim the time was taken.
    if (res.status === 0 || res.status >= 500) {
      return unconfirmed(fallback_url);
    }
    return { status: 502, body: { ok: false, error: "upstream_error", fallback_url } };
  })();

  inflight.set(requestId, work);
  let result;
  try { result = await work; } finally { inflight.delete(requestId); }

  // Store finished outcomes so a retry with the same id gets the same answer.
  // An unconfirmed timeout is stored only as a marker, so a retry can recheck without saying the slot was taken.
  if (result.body.error === "unconfirmed") {
    await idemPut(requestId, { unconfirmed: true });
  } else if (result.body.error !== "verification_failed") {
    await idemPut(requestId, result);
  }
  return json(result.body, result.status);
}

async function freshSlots(env, now, eventType) {
  const r = await fetchAvailable(env, now + 60000, Math.min(now + 31 * 86400000 - 120000, now + 31 * 86400000), eventType);
  if (!r.ok) return null;
  return r.times.filter((ms) => slotAllowed(ms, now)).map((ms) => new Date(ms).toISOString());
}
