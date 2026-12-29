// 301 redirect www.jonathanlopezrealestate.com to the bare domain, keeping path and query.
// Added 2026-12-28 for AEO (Jonathan approved the www redirect).
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname.toLowerCase() === "www.jonathanlopezrealestate.com") {
    url.protocol = "https:";
    url.hostname = "jonathanlopezrealestate.com";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }
  return context.next();
}
