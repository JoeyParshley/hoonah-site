# Deploy notes: hoonah.ai

## 2026-11-30

- Made `hoonah-site/` as its own folder (not the `hoonah.ai` umbrella folder, which holds other repos and a `.env`).
- No hoonah.ai home page existed, so drafted `index.html` with DRAFT NOTE comments for Joey to fill in.
- Copied Dad's page from `../hoonah-montage/joe/index.html` to `hoonah-montage/joe/index.html` so it serves at hoonah.ai/hoonah-montage/joe. The original in `../hoonah-montage/` is the working copy; re-copy it here after edits.
- Checked: gh signed in as JoeyParshley, no `hoonah-site` repo yet; Vercel CLI 65.15.0 already signed in.
- Waiting on Joey to fill in the DRAFT NOTEs before step 2 (git + GitHub).
- Removed the montage card from the home page: each montage is reached only by its own direct link (e.g. /hoonah-montage/joe).
- Set Dad's page occasionLine to "For Joe's birthday" (share-by date still to add) and re-copied it.
- occasionLine now "For Joe's birthday party on Dec 20 · please share by Dec 13" (Dec 13 is a suggested deadline Joey can change); re-copied.
- Joey said ship the home page as drafted. Scanned files for secrets: only the Apps Script /exec URL (fine to publish). Added .gitignore (.DS_Store, .vercel, .env*).
- `git init`, first commit, `gh repo create hoonah-site --public --push`: https://github.com/JoeyParshley/hoonah-site
- `vercel link` created project `hoonah-site` (joey-parshley-s-projects), connected to the GitHub repo, so pushes to `main` deploy to production. `vercel deploy --prod`: https://hoonah-site.vercel.app (home and /hoonah-montage/joe both return 200).
- `vercel domains add` hoonah.ai and www.hoonah.ai to hoonah-site. DNS at GoDaddy needed:
  - Delete the existing parking `A @` records (13.248.243.5, 76.223.105.230)
  - `A @ 216.198.79.1` and `A @ 64.29.17.1`
  - Change `CNAME www` (now `@`) to `cb3ffd0bdc984a88.vercel-dns-017.com`
  - Leave `CNAME kitchen` alone.
  - Then check with `vercel domains verify hoonah.ai` and `vercel domains verify www.hoonah.ai`.
- 20:45 UTC: Joey updated GoDaddy DNS. Both domains verify in Vercel; HTTPS live a minute later. https://hoonah.ai, https://www.hoonah.ai and https://hoonah.ai/hoonah-montage/joe all return 200; http redirects to https.

## 2026-12-05

- Added `main-attraction/index.html`: a one-page AI concierge proposal from Hoonah.ai to Mane Attraction Wigs (Peabody, MA). It is reached only by its direct link (https://hoonah.ai/main-attraction/), is not linked from the home page, and has `noindex` set. Placeholders for Joey to fill in before sharing: the retainer price and the contact details (marked `PLACEHOLDER` in HTML comments).
- 2026-12-06: Updated the 'How we'd work together' section to match the concept episode's method (free chat, 45-minute AI Tools Assessment, AI analysis, a simple report reviewed together, then build and monthly care). New placeholders: the assessment fee and an optional reply-time promise.
- 2026-12-06: Added the Mane Attraction silhouette logo (`main-attraction/mane-attraction-logo.png`, taken from their website at Joey's request), a 'One-shot build' badge, and content from their 2023 handout: awards, consult and try-on facts, the 3-step insurance process, Wine & Wig events, causes, one short client quote, and a website-vs-handout consistency quick win.
- 2026-12-06: Added the founding case-study offer, with pricing modeled on mariahgalecreative.com (a paid strategy session, a fixed-price build week, Feature Days, monthly care) and the concept episode: Assessment $750, Build Week $2,500, Feature Day $500, Concierge Care $600/mo. Total value $5,550, offered free in exchange for case-study rights, weekly time logs and an honest review after 90 days. The retainer and assessment placeholders are gone; the contact details placeholder remains.
- 2026-12-06: Added a 'Why Hoonah' section (working with us is fun; fun, friendly, creative, intelligent, attentive) and the name story: 'Hoonah' is what Joey's granddaughter calls him. Also added a fun line to the hero and the call to action.
- 2026-12-06: Added a 'Hoonah at home' section: the same approach applied to everyday life (budgeting, communicating, recipes and meal planning, entertainment, education). It is presented as separate from the business offer, with no prices.
- 2026-12-06: Added an 'AI training' card to Hoonah at home.
- 2026-12-06: Replaced the draft home page with the Hoonah.ai landing page: business AI concierge, home help and AI training, how it works, pricing (business: $750 / $2,500 / $500 / $600 per month; home: $150 session, $300 for 3 training lessons, $75 per month care), founding case-study spots, Why Hoonah and the name story. The Kitchen link moved to the footer. Contact is hoonah@hoonah.ai on both the home page and the Main Attraction page; forwarding to Joey's Gmail must be set up at GoDaddy (the domain's MX points to Microsoft 365).
- 2026-12-06: Set up Google Workspace Business Starter (14-day trial; billing via PayPal from Dec 20) with hoonah@hoonah.ai. Google's GoDaddy connector changed DNS: MX is now smtp.google.com (priority 1), a google-site-verification TXT record was added, and SPF now includes _spf.google.com. The website records (A @, www, kitchen) are unchanged and all sites return 200. To do: DKIM (Admin > Gmail > Authenticate email) once Google finishes verifying the domain.
- 2026-12-06: Google verified hoonah.ai and activated Gmail. Gmail's own forwarding option wasn't offered on the new account, so forwarding is an Admin routing rule instead (Apps > Gmail > Routing, "Forward hoonah@ to personal Gmail"): inbound and internal inbound mail is also delivered to Joey's Gmail, and the original stays in the hoonah@ inbox. Tested: a message from hoonah@ to itself arrived in both inboxes.
- 2026-12-06: DKIM is on. Google's GoDaddy connector had already published the `google._domainkey` TXT record (2048-bit), so Start authentication was all that was needed. Admin status: "Authenticating email with DKIM."
- 2026-12-06: Added `about/index.html`, a conversational About / resume page for Joey, built from his LinkedIn experience and Boston University MET course list (course names only, no grades; the withdrawn course is left out). Contact is hoonah@hoonah.ai and LinkedIn; no phone number. The home page now links to it from the nav ("About") and the footer ("About Joey").


## 2026-12-08 — Private photo intake

- Added standalone `/upload` and Node `/api/photo-upload` on the existing Vercel project. Existing home, About, proposal and montage pages are unchanged.
- Expiring private upload capability, no customer login; recursive folders and picker fallback; original bytes, names and nested paths; progress, status recovery and manual retry. Only upload actions are exposed. Drive authorization and upload session URLs stay server-side/encrypted.
- Dedicated father birthday intake, separate from the sister montage. Credentials and folder configuration are sensitive server environment variables, never public source.
- Six automated tests pass. Real HTTPS and whole-folder browser tests passed with harmless >1 MB images; independent Drive readback verified bytes and checksums, nested paths and text-file exclusion. Invalid access, unsafe paths, unsupported files and size limits were blocked live.
- Owner-only Google OAuth is currently in Testing. Current private link expires Dec 14 at 13:31 Eastern, before the seven-day Google test token expiry. Renew authorization or finish OAuth publishing before extending access. See UPLOAD_HANDOFF.md for operational details.
- Production deployed through the Vercel CLI, with verified source saved to the existing main branch after explicit user approval. No purchases or billing upgrades.

- 2026-12-08 sharing fix (abe794a): preserve the private URL fragment, add Copy private upload link and fallback, clarify missing-link message. Seven tests pass; live refresh keeps upload buttons enabled. Existing no-referrer/CSP and server authorization remain.

## 2026-12-11

- Added `hoonah-montage/joe/photos/` (hoonah.ai/hoonah-montage/joe/photos): unlisted, noindex page for Nancy showing every photo in the Drive intake folder "Dad's Birthday Montage — Photo Intake" (live, via the joe Apps Script's new `?action=gallery`), with an "Upload more photos" button to /hoonah-montage/joe and a slot for the draft montage video (`draft1.mp4` beside the page; hidden until the file is added). Added a robots noindex meta tag to `hoonah-montage/joe/index.html`. Apps Script change notes: ~/projects/montages/joe/APPS_SCRIPT_CHANGE.md.
