# Private family photo intake

Status on 2026-12-08: LIVE at https://hoonah.ai/upload. Real owner authorization, server-side Drive uploads, independent checksum/byte readback and whole-folder browser upload have passed. Share the private fragment capability link, never the plain route, to enable uploads.

Recovered repository: `JoeyParshley/hoonah-site`, baseline `37c1fef`, branch `codex/private-photo-upload`. Existing hosting: Vercel project `hoonah-site`, ID `prj_N3Xh2o1SuAly4BJ4elko6CFwe6BH`. The former `~/projects/hoonah.ai` checkout was absent. Claude memory and repository deploy notes corroborate this project. No separate working Duet portal was recovered.

## Behavior and boundaries

- `/upload` is a standalone static page; the home page and existing montage pages are unchanged.
- The owner shares a random 256-bit capability in the URL fragment. The browser retains the fragment so refresh and sharing keep access. A Copy private upload link control includes the complete capability; the no-referrer policy remains. A hash, expiry and fixed destination live in server environment settings. Invitation rotation revokes existing upload sessions because every request rechecks it.
- Customer requests can only check readiness, create an upload plan, start a file session, send chunks and query that session's upload offset. No customer file listing, download, delete, overwrite, arbitrary folder destination or Drive credentials.
- Folder drop walks every browser directory-reader page recursively. `webkitdirectory` is the folder-picker fallback; individual photo selection is also available.
- Supported originals: JPEG, PNG, GIF, WebP, TIFF, HEIC and HEIF. Extension and signature checks reject obvious masquerading files. These are format-header checks, not complete decoding, content moderation or malware scanning. No image conversion or restoration is performed.
- Limits per selection: 500 photos, 50 MiB each, 2 GiB total, 200 subfolders, 16 path components, 700-character paths. Hidden files/folders and unsupported files are skipped and reported. Empty files and oversized images are skipped. Unsafe paths and duplicate relative paths are rejected server-side.
- Every selection creates its own uniquely named batch folder within a dedicated **Dad’s Birthday Montage — Photo Intake**. Subfolders and original names are preserved, with relative paths also recorded in descriptions. Pre-generated Drive IDs make directory creation retries safe. Drive originals are never updated or deleted.
- Photo bytes travel through the server in 1 MiB chunks. Drive resumable URLs stay inside authenticated AES-GCM tickets. Lost responses trigger an upload-status check before resending. Completed photos are skipped on manual retry. Keep the page open; reload-resume is not implemented. Expired sessions require a new selection.
- Quotas are per selection/request, not an aggregate lifetime allocation. This is a single-family private intake, not a public multi-tenant service. Rotating the invite hash or expiring the invite closes access. No database or paid service was added.

## Google setup and release

1. Existing Google Cloud project selected by user: `project-1d6e4acb-ef64-4f3e-a97`. Brand `Hoonah Family Photo Upload`, external testing audience. User approved Gmail support contact and the Google API User Data Policy. Desktop OAuth client `Hoonah Photo Upload — owner setup` was created with explicit approval. Client JSON is stored **outside this repository**, under the chat's private `work/connection` directory.
2. Enable Google Drive API without enrolling in Scaled Tier or upgrading billing. Add only the owner's Google account as a test user. `drive.file` is the only requested scope. Google’s external testing refresh tokens can expire after seven days; publish the owner authorization app or reauthorize before expiry. Publishing does not publish any family files. Review the actual Google policy before choosing the production authorization status.
3. From the repo, run `node scripts/connect-drive.cjs /absolute/private/client.json /absolute/private/connection-output`. Open its authorization URL, complete owner consent. The PKCE callback is loopback-only. It creates a new dedicated father intake using this same OAuth app, so drive.file can access it. Do not substitute an existing folder created by another app and do not reuse sister's folder `1J1IfNYSjD2f_bx_8FkKXNma0m0n-fjJS`.
4. The helper stores `drive.env.json`, `private-link.txt`, `intake.json` with mode 0600. Keep them out of git and shared handoffs. Never paste a refresh token into chat.
5. Use `node scripts/set-vercel-env.cjs /absolute/private/drive.env.json preview` to send settings to Vercel through stdin. Use the corresponding production target only for release. Re-deploy after changing settings. The private link expires 6 days after bootstrap; rotate its hash/key and expiry as appropriate.
6. Run `npm test`. Preview-test with a harmless nested folder: valid images plus a text file, same image names in separate subfolders, and at least one image larger than 1 MiB. Confirm saved byte counts and checksums through owner-only Drive access. Test manual retry/response loss, invalid invitation, expiry and oversized/spoofed files. Check the actual mobile layout.
7. Commit reviewed changes, deploy to the existing Vercel production project, and independently check `https://hoonah.ai/upload` plus its private capability URL in a logged-out browser. Re-run the real harmless sample and verify the files in the dedicated father intake before sharing the private link. Record verified URL and evidence in Hoonah Connect.

## Verification so far

`npm test` passes six automated tests. The frontend runs with a minimal DOM harness against the real upload handler and a stateful Drive emulator; it verifies nested paths, exact original bytes, distinct parent folders, text-file skipping, lost-response recovery, completion, repeat selection without overwrites and authorization/validation failures. This is simulated integration, not a real Drive end-to-end test.

Protected preview: `https://hoonah-site-wdhi1aozi-joey-parshley-s-projects.vercel.app`. Initial hosted API check returned 503 (unconfigured) with no-store; this confirms it fails closed. Vercel's CLI automatically created a preview-testing bypass; that temporary bypass was revoked and normal Vercel authentication preserved. The preview predates the latest folder-conflict handling adjustment; redeploy before further hosted validation.

Shared status appended to Hoonah Connect — Current Session Handoff and verified by readback. No production deployment, paid purchases, photo processing or sibling project changes.


## Verified production release — 2026-12-08

- Google Drive API enabled after explicit terms approval. Owner completed Google consent. Server uses only `drive.file`; the dedicated father intake was created by this same app and independently checked to have only its owner permission. It is separate from the sister project.
- All seven server settings are sensitive production Vercel variables. No private key, refresh token, client secret, invitation capability or intake file IDs are in this repository. Source credential scan passed.
- Public `https://hoonah.ai/upload` returns 200 without Vercel login, with no-store, no-referrer, CSP and noindex headers. Plain route requires a private capability. Production node API accepts only the capability-authorized upload actions.
- Real HTTPS API smoke test uploaded two valid 1,441,103-byte PNGs with the same filename in separate nested folders. Owner readback verified byte-for-byte equality and Drive MD5 `bfa9f0be72f57dcce794a0777d775e9b`. Completed-session status retry passed.
- Actual browser folder-picker test selected a folder containing two nested PNGs and a text file. The UI reported one skipped text file, saved both images, reached 100% and displayed confirmation. Independent owner readback verified both originals and that the text file was not uploaded. Folder drop recursion and browser paginated directory traversal pass the automated test; native folder dragging was not separately exercised.
- Live security checks: bad invitation 403; list/delete actions 400; traversal path, unsupported SVG and oversized photo 400. Six automated tests pass, including interrupted-transfer recovery, encrypted-session tampering, expiry, duplicate-name isolation and signature checks.
- The first real test revealed Node fetch treating Drive's HTTP 308 Resume Incomplete as a redirect error. Fixed with `redirect: manual`, explicitly handling 308 without following redirects, and added a regression assertion. Subsequent real and browser tests passed.
- Current private invitation expires **2026-12-14 at 13:31 Eastern**. Google OAuth app remains in Testing; its Drive refresh token expires after seven days. Do not extend only the invitation expiry: renew the owner authorization or complete OAuth production publishing first. The six-day default keeps invitation validity within authorization lifetime. This is the material operational limitation.
- Diagnostic tests left a few empty/sample-only upload batches in the new intake. They contain no family photos and were not deleted. No existing files were overwritten, moved or removed. No paid purchases or billing upgrades.
- Local private evidence is in the chat workspace's `work/connection/authorized`: `smoke-result.json`, `browser-result.json`, `intake.json`; credentials and the private link are separate 0600 files. Do not commit or paste them into shared context.
- The verified source is saved to the existing main branch with explicit user approval. Production is deployed on the existing Vercel project; other page source is unchanged.


## Sharing fix — 2026-12-08

The initial page stripped the invitation after opening. Sharing the shortened address then disabled upload controls for recipients. Main commit abe794a retains the fragment and adds Copy private upload link with a selectable fallback. Seven tests pass, including copy/reopen behavior, and live browser refresh preserves upload access. The configured invitation expiry is unchanged.
