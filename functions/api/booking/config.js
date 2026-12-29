import { json, configured, schedulingUrl } from "./_lib.js";

// GET /api/booking/config : public values only (Turnstile site key and the public Calendly link).
export async function onRequestGet({ env }) {
  return json({
    ok: true,
    enabled: configured(env),
    turnstile_site_key: env.TURNSTILE_SITE_KEY || "",
    fallback_url: schedulingUrl(env)
  });
}
