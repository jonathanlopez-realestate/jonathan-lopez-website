# Website Prep — Live at jonathanlopezrealestate.com

## BLOG PAGE LAYOUT (Jonathan, 10/29): use the Cinematic hero layout, see blog/does-a-new-roof-raise-my-home-value-woodland-hills.html as the reference
Approved 10/29/2026 and applied to the 10 newest posts. Every new blog page must use it (it supersedes the plain h1 + post-meta header and the old `post-banner` / `blog-photo-layout` sample, which was never merged):
- In `<head>`, just before `<link rel="stylesheet" href="../style.css">`, add the Playfair Display font links (preconnect to fonts.googleapis.com and fonts.gstatic.com, then `family=Playfair+Display:wght@500;600`). Body font stays the same.
- Replace `<main class="wrap"><article class="post"><h1>…</h1><p class="post-meta">…</p>` with:
  `<section class="cine-hero" style="background-image:url('../assets/blog/cards/<slug>.jpg')" role="img" aria-label="Woodland Hills home photo"><div class="cine-hero__inner"><div class="cine-hero__eyebrow">Woodland Hills Real Estate</div><h1 class="cine-hero__title">TITLE</h1><hr class="cine-hero__rule"><p class="post-meta cine-hero__meta">BYLINE · CA DRE #02282844 · Updated MONTH YEAR</p></div></section>`
  then `<main class="wrap wrap--cinematic"><article class="post post--cinematic">` and the body as usual (the first paragraph is styled automatically as the large lead).
- Hero photo: use the post's own card photo `assets/blog/cards/<slug>.jpg` (a photo with no text callouts). Don't use an infographic or a callout image behind the title.
- All styles are in `style.css` (look for the "Cinematic blog layout" block: `.cine-hero*`, `.wrap--cinematic`, `.post--cinematic`). Don't add inline `<style>` and don't add a `<base href>`.
- Keep the Article/FAQ JSON-LD, meta/OG tags, and internal links exactly as before. When in doubt, copy blog/does-a-new-roof-raise-my-home-value-woodland-hills.html and swap in the content.


**Status (updated 2026-08-19):** Domain `jonathanlopezrealestate.com` purchased through Cloudflare Registrar (at-cost, $10.46/yr, auto-renew on) and connected under the `jonathan-lopez-website` Cloudflare Pages project's Custom domains. Every `REPLACE-WITH-DOMAIN.com` placeholder across every HTML page, `sitemap.xml`, and `robots.txt` has been replaced with the real domain. Site still auto-deploys on every push to `main` via the `jonathanlopez-realestate/jonathan-lopez-website` GitHub repo, usually within about a minute. Real brand colors and logo are live (see below). Fallback/original URL `https://jonathan-lopez-website.pages.dev` still works and points to the same deployment.

**A2P 10DLC / Follow Up Boss texting compliance (added 2026-08-19):** Built `privacy-policy.html` and `contact.html` after Jonathan's Business Registration in FUB came back "Corrections Needed" for two reasons: no privacy policy link anywhere on the site, and the opt-in disclaimer using "Jonathan Lopez" instead of the legal business name on file ("JONATHAN LEOBARDO LOPEZ"). Both fixed: `contact.html` has a working lead form (name, phone, email, message) with an optional (not required, per FUB/TCR rule that SMS opt-in can never be a required condition of form submission) SMS opt-in checkbox using FUB's exact required language and the correct legal name, linking to `privacy-policy.html`. The privacy policy includes the required "data will not be sold or shared with third parties for marketing or promotional purposes" statement and the full 6-point SMS Terms and Conditions block FUB requires verbatim. Form submissions route through FormSubmit.co straight to jonathanlopez.agent@gmail.com, zero signup/API key required, just a one-time confirmation email Jonathan needs to click before the first real lead comes through. Both new pages are linked in the nav/footer of every page on the site. Not yet built: direct FUB API integration (`/v1/events` endpoint) to auto-create contacts from form submissions instead of just emailing them, deliberately deferred since it requires Jonathan to generate a System Key and personal API Key and isn't needed to pass Business Registration review, only to skip a manual copy-paste step later.

---

## What's Built So Far

- `index.html` — homepage with RealEstateAgent schema (JSON-LD), all 8 services, brand phrase leading with Woodland Hills.
- `style.css` — shared stylesheet, no dependencies, no build step needed.
- `about.html` — About page, ProfilePage schema, built from Jonathan's own Q&A answers, no personal details per his request.
- `sellers-guide.html` — Seller's Guide, Service + HowTo + FAQPage schema. Backbone is the Mike Ferry Organization 5-step listing process (from `06_Appointments_and_Listings/Setting_Appointments_SOP.md`), reframed for a consumer audience with the Plan of Action (POA) as the lead differentiator. Structure (numbered steps, intro, closing) took inspiration from Jim Sandoval Group's own seller's guide page, but no text was copied from it. Replaces the earlier rejected `selling.html`, which is now unlinked from all nav (left in place, not deleted, pending Jonathan's call on whether to remove the file entirely).
- `blog/is-now-a-good-time-to-sell-woodland-hills.html` — first blog post, converted from `05_Marketing/Content_Woodland_Hills_Is_Now_A_Good_Time_To_Sell.md`, with Article schema + FAQPage schema embedded. (Original template for schema/content conventions; for the page **layout**, use the Cinematic reference post named in the BLOG PAGE LAYOUT section above.)
- `blog/inherited-a-house-woodland-hills.html` — second blog post, converted from `05_Marketing/Content_Inherited_A_House_Now_What.md` (long version, which already led with Woodland Hills correctly, unlike the GBP short version, see the "known miss" note in `AI_Search_GEO_SOP.md` Rule #0). Article + FAQPage schema, probate/step-up-basis/Prop 19 content, explicit not-legal-advice framing preserved.
- `blog/index.html` — blog listing page, add a new `<li>` link here each time a new post page is built.
- **12 more blog posts added 2026-08-17**, converting every previously-published GBP post (#3-14 in `GBP_Post_Log.md`) that hadn't made it to the website yet: price-cut worry, Zestimate accuracy, 20% down myth, net-proceeds breakdown, buyer-agent compensation/AB 2992, Prop 13 assessed value (disclaimer), spring-vs-now timing, staging/photography ROI above $1M, CA outmigration, sibling inheritance disputes (disclaimer, cross-linked with the original inherited-house post), FHA loan limits, and homeowners insurance/fire zones. Same template and schema conventions as the first 2 posts. All 14 published GBP posts now have a matching website page, logged in `GBP_Post_Log.md`.

**Decision: no standalone Market Guide page.** Built one (`market-guide.html`) with hard current stats, then deleted it on Jonathan's call: a page titled "Market Guide" implies always-current, and he doesn't want to own a monthly manual-update task he knows he'll forget. Current, sourced market numbers live only in dated blog posts, which are expected to age by their timestamp and already get refreshed on the weekday automated content run. Don't rebuild a stats-bearing evergreen market page unless Jonathan asks for it again with a real update plan attached.

- `first-time-buyers.html` — Service + HowTo + FAQPage schema. Covers qualifying conversation, a written Buyer Plan of Action, pre-approval, the 2024 NAR buyer representation agreement requirement, touring/offers/inspection/closing, and a qualitative (no hard numbers) note on CA first-time buyer assistance programs like CalHFA, same staleness reasoning as the deleted market guide. Step 2 (Plan of Action) is now built from a real source: `Buyer_POA_Template_Reference_Adam_Carpenter.pdf`, uploaded by Jonathan 2026-07-28 and filed in `06_Appointments_and_Listings/`. It's Adam Carpenter's (a different agent, Richmond VA) sample Buyer POA, the same "Adam's version, 22-point" template referenced in `Setting_Appointments_SOP.md`, used the same way Jim's website was used for the Seller's Guide: structural/conceptual reference, not copied text. Per Jonathan's explicit instruction ("don't give away all my golden nuggets... be strategic"), the page describes the *category* of what a Buyer POA covers (proactive search, vendor connections, weekly updates, negotiation, contract-to-close) and does not list out the specific internal tactics or numeric habits (call volume, prospecting hours, daily MLS-check cadence) from the source document. **Still outstanding:** `JLJS script with questions.docx` from the same June 25 email was not uploaded, only the Buyer POA was. Rebuild again if/when Jonathan sends that one too.

## Backend / Technical SEO (added 2026-07-28, per direct review of Scott Cheng's live AgentSpotlight-powered site)

Every page now carries, in addition to its per-page JSON-LD schema:
- A permissive `robots` meta tag (`index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1`).
- Geo meta tags (`ICBM`, `geo.position`, `geo.region`, `geo.placename`) pinned to Woodland Hills, 34.1684, -118.6059.
- Full Open Graph + Twitter Card tags (previously only `index.html` had partial OG tags).
- `about.html` also carries a name-collision disambiguation FAQ (correct phone number, brokerage, "is this the same Jonathan Lopez," who to contact), with its own FAQPage schema, matching the exact pattern Scott Cheng's site uses to fight entity confusion.

`sitemap.xml` and `robots.txt` are built and sitting in this folder, ready to go live the moment there's a real domain. `robots.txt` explicitly allows GPTBot, ChatGPT-User, Google-Extended, PerplexityBot, ClaudeBot, anthropic-ai, and CCBot by name, not just the wildcard, since the known Cloudflare-blocking-crawlers trap (see `AI_Search_GEO_SOP.md` Step 2.5) means this needs to be double-checked against whatever host/CDN is chosen, this file alone doesn't override a host-level block.

`og:image`, favicon, and header logo are now real assets (see Brand Colors / Logo section above), not placeholders. See `AI_Search_GEO_SOP.md` Step 4 for the full list of what was checked, what was added, and what's genuinely unclear (AI-content-disclosure rules, review schema) rather than assumed.

## Not Yet Built (next up, one at a time per Jonathan's pace)

- Blog pages for the remaining `Content_*.md` files already drafted (Zestimate accuracy, price-cut/pricing, and whatever the automated weekday drafts produce)

## How to Deploy When Ready (no ongoing cost beyond the domain)

1. Buy a domain (~$12-15/year) from any registrar (Jonathan completes checkout himself, payment info required).
2. Host for free on GitHub Pages or Cloudflare Pages — both support a custom domain and free SSL, no monthly fee.
3. Point the domain's DNS at the host per that host's instructions.
4. Replace every `https://REPLACE-WITH-DOMAIN.com/` placeholder in the HTML/schema/sitemap/robots.txt with the real domain (find-and-replace across all files).
5. Confirm the host/CDN isn't silently blocking crawlers (Rich Results Test, see `AI_Search_GEO_SOP.md` Step 2.5), then submit `sitemap.xml` to Google Search Console.
6. Update `05_Marketing/AI_Search_GEO_SOP.md` Step 3 status once live, and add the URL to the GBP "Website" field.

## Pre-Launch Backend Checklist (added 2026-07-28, cross-checked against the full Scott Cheng/AgentSpotlight transcript)

Jonathan asked specifically for confidence nothing breaks once this goes live. Everything below was checked against that full transcript, not just the earlier paraphrase, so this list is the actual answer to "did we miss anything."

**Already done, nothing more to do:**
- Per-page JSON-LD: Article, FAQPage, Service, HowTo, ProfilePage, RealEstateAgent (whichever apply per page).
- BreadcrumbList schema on every page (added 2026-07-28, this was the one real gap found against Scott's "15 items" Rich Results checklist).
- Contextual internal links between related pages (Seller's Guide ↔ both blog posts), the free version of the auto-backlinking his tool does.
- Permissive robots meta tag, geo meta tags, full Open Graph/Twitter tags, all pages.
- Name-collision disambiguation FAQ on `about.html`.
- `sitemap.xml` and `robots.txt` with AI crawlers explicitly allowed.
- Visible legal/tax disclaimer block where applicable.
- No fabricated stats, no dashes, Woodland Hills always leads, three-element review-ask structure ready for when reviews start (still blocked on a first closed deal).

**Can't be finished until there's a live URL, do this at deploy time, not before:**
- Replace every `REPLACE-WITH-DOMAIN.com` placeholder (step 4 above).
- Run the Rich Results Test and Schema Validator against the real, live URL, not this local folder, neither tool can check files that aren't hosted yet.
- Submit `sitemap.xml` to Google Search Console.
- Start linking future GBP posts back to their website page (see `Hyperlocal_GBP_Post_Workflow_SOP.md` step 2.5, added 2026-07-28).

**Confirmed as vendor-proprietary, deliberately not built here, not a gap:**
- "Friday" AI assistant, "Agent Vault" persistent memory, the cross-subscriber backlink network, the multi-LLM inference tool, auto-connection to a CRM like Follow Up Boss. These only work inside AgentSpotlight's paid platform and don't have a free DIY equivalent. Listed here so it's clear they were reviewed and intentionally skipped, not missed. Full reasoning in `00_Coaching_and_Training/Office_Training_Log.md`.

**Still needs Jonathan, not a backend item:**
- Confirming with his brokerage whether AI-content disclosure is required (see `AI_Search_GEO_SOP.md` Step 4).
- Once the FUB "Corrections Needed" review clears: check Business Registration status again in a day or two after resubmitting with the new privacy-policy.html/contact.html URLs.

## Brand Colors (set 2026-08-17)

Jonathan confirmed real brand colors, replacing the placeholder green scheme every page had been built with unreviewed:
- Deep Navy `#0B1F33` (primary, `--brand`/`--ink`)
- Warm White `#F8F6F2` (page background, `--bg`)
- Soft Gold `#C9A24D` (accent only, `--gold`) — used sparingly: link-hover underline color, FAQ item left border, disclaimer box left border. Not used as a background or button color anywhere, by design.

All colors live as CSS variables in `style.css`, so this was a single-file update that rethemed every page.

**Logo (added 2026-08-17):** Jonathan's real navy/gold-framed "JL" monogram logo is now in `assets/` (`logo.jpg` original, `logo.png` for the header) and wired into all 8 pages' header, replacing the plain text wordmark (text still shows next to it for clarity, since "JL" alone doesn't spell out the name to a first-time visitor). Also generated from it: `assets/favicon.ico` (16/32/48px) linked in every page's `<head>`, and `assets/og-image.jpg` (1200x630, logo centered on navy) replacing the placeholder path every page's Open Graph/Twitter meta tags already pointed to. Nothing left open on branding assets.

## Rules Carried Over From the Rest of the Content System

- Woodland Hills leads every page/post opening — see `AI_Search_GEO_SOP.md` Rule #0.
- No em-dashes/dash-separated clauses in body copy.
- No fabricated stats — every page sources real data.
- No AI-generated images.
- **Legal/tax content gets a visible disclaimer block** (added 2026-07-28, new `.disclaimer` class in `style.css`): any page touching probate, tax rates, Prop 19, or similar legal/tax specifics needs a standalone disclaimer stating Jonathan isn't an attorney/CPA and that the cited laws/figures can change, not just a passing mention folded into prose. First applied to `blog/inherited-a-house-woodland-hills.html`. Apply to any future content on the same kind of topic.

## NEIGHBORHOOD PAGES (first published 12/7/2026)
- Neighborhood guides live under `neighborhoods/` and are served at clean URLs, e.g. `neighborhoods/walnut-acres.html` -> `/neighborhoods/walnut-acres`.
- The hub page is `neighborhoods/index.html` -> `/neighborhoods/` (lists published neighborhood guides; linked from the homepage footer under "Explore" and from each guide's visible breadcrumb). Keep the URL slug `/neighborhoods/<neighborhood>` (neighborhood name; city is in the title/H1).
- Each new neighborhood page: add it to `sitemap.xml` (clean `<loc>`, publish-date `<lastmod>`) and add one internal link from a relevant page (the Walnut Acres page is linked from `/woodland-hills-market-update`, 91364 vs 91367 section).
- Run the clean-URL checks below before pushing. Each page needs Jonathan's yes before publishing.
- Menu links (Jonathan 12/29/2026, "looks good to me", replacing the 12/7/2026 top-bar rule): every public page that had a nav menu now uses the simplified grouped menu. Desktop top bar: Selling (Home Value `/#valuation`, Seller Calculator `/net-sheet`, Seller's Guide `/free-sellers-guide`, Market Update `/woodland-hills-market-update`), Buying (First-Time Buyers, Search Homes), Neighborhoods (dropdown grouped by city: Woodland Hills, Calabasas, Encino, plus See all neighborhoods), Blog, small About and Contact links, and a gold "Book a 15-Minute Call" button. Phones: a hamburger opens a full-screen menu with the same groups (one group open at a time), small About and Contact links, the booking button and tap-to-call 310.861.4572. No item numbers. The markup is generated by `tools/apply_simple_menu.py` and styled by `assets/simple-menu.css` with behavior in `assets/simple-menu.js`. Pages with no menu keep none: `/free-sellers-guide`, the thank-you pages, and the hidden door-knocker pages `home-value-c/d/m/w` (never add those to the menu). `/rules` keeps its own approved header and is not in the menu. When a neighborhood page is published, add it to `tools/neighborhoods_nav.json` with its city and run `python3 tools/update_neighborhood_nav.py .`; that refreshes the Neighborhoods group on every page with the simplified menu (`--check` reports pending changes). The old numbered-menu generation in that script was retired on 12/29/2026. If a page still has an old menu, run `python3 tools/apply_simple_menu.py --all`.

## CLEAN URLS ONLY (Jonathan, 12/7/2026: "make sure all are like that moving forward")
Cloudflare Pages serves pages at extensionless addresses and 308-redirects the `.html` versions. Every public URL must be the clean form:
- sitemap `<loc>`, `<link rel="canonical">`, `<meta property="og:url">`, JSON-LD `url` / `@id` / `item` / `mainEntityOfPage`, and internal `<a href>` links.
- `/blog/xyz.html` -> `/blog/xyz`; `/about.html` -> `/about`; `/blog/index.html` -> `/blog/`; `/index.html` -> `/`. File names on disk stay `*.html`.
- **Before any push**, run the check (exit 1 = problem found):
  `python3 /workspace/seo-weekly/tools/clean_site_urls.py <repo-root> --check`
  `python3 /workspace/seo-weekly/tools/check_canonical.py` (sitemap vs canonical/og:url)
- To fix a tree in place: `python3 /workspace/seo-weekly/tools/clean_site_urls.py <repo-root>`
- The blog/sitemap generator scripts under `/workspace` (e.g. `/workspace/gbp-run/build180.py`) now end with a clean-URL guard that runs this automatically.
