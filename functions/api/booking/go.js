import { schedulingUrl } from "./_lib.js";

// GET /api/booking/go : no-JavaScript fallback. Sends the visitor to the standard Calendly page.
export async function onRequestGet({ request, env }) {
  const base = schedulingUrl(env);
  if (!base) return Response.redirect(new URL("/contact", request.url).toString(), 302);
  const u = new URL(base);
  const q = new URL(request.url).searchParams;
  for (const k of ["name", "email"]) { const v = (q.get(k) || "").trim().slice(0, 120); if (v) u.searchParams.set(k, v); }
  u.searchParams.set("utm_source", "website");
  u.searchParams.set("utm_medium", "booking");
  return Response.redirect(u.toString(), 302);
}
