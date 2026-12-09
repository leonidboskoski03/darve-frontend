# Founder design port

The founder's `design/founder` branch is the visual template for the creator app. It is **not merged at once**: each screen is ported onto current `dev` in its own small branch and PR, compared side by side, and adjusted before the next screen. Our newer features win in conflicts and are rebuilt in the new look unless a decision below says otherwise. Logic problems found on the way go to the backend cleanup backlog, not into the port.

## Side-by-side preview

| Port | What                                           | Start                                                            |
| ---- | ---------------------------------------------- | ---------------------------------------------------------------- |
| 5178 | Founder design (`design/founder`, sample data) | In a `design/founder` checkout: `npm run dev:design`             |
| 5179 | Current `dev` with the same sample data        | `$env:DARVE_DESIGN_PORT='5179'; npm run dev:design` (PowerShell) |
| 5173 | Live app against the local stack (real data)   | `npm run dev`                                                    |

Both previews need no backend. Pick a screen or situation in **Design states** (bottom right). The shop route shows "Page not found" on 5179 until its batch is ported.

## Batches

| #   | Screen                                                    | Status               | Notes                                                                                    |
| --- | --------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------- |
| 0   | Design preview tool on `dev`                              | ✅ Done              | `tools/design`, `vite.design.config.ts`; port set by `DARVE_DESIGN_PORT` (default 5178)  |
| 1   | Foundation: tokens, fonts, spacing, logo, base components | ✅ Done, review next | Founder palette, typography and shared controls apply to creator and staff surfaces      |
| 2   | Landing and legal pages                                   | ✅ Done, review next | Compressed showcase video, illustrative quotes; legal texts as published on darve.gg     |
| 3   | Workspace frame: menu, layout, session status, coin chip  | ✅ Done, review next | Grouped sidebar, account menu, phone tabs; workspace notifications for coins and support |
| 4   | Sign-in, account, connections                             | Sign-in reviewed     | Account and Connections redesigns remain open                                            |
| 5   | Wizard (new 5-step onboarding)                            | ✅ Done, review next | Replaces the setup guide with the real creator wizard                                    |
| 6   | Payout settings                                           | ⏳                   |                                                                                          |
| 7   | Viewer contribution page and receipts                     | ⏳                   | Most important for the pilot                                                             |
| 8   | Collection (start and run a round)                        | ⏳                   | Conflict: keep newer round changes                                                       |
| 9   | Review ideas and accept dialog                            | ⏳                   |                                                                                          |
| 10  | Dashboard, reporting, past challenges                     | ⏳                   | Conflict: reporting period (backlog B43)                                                 |
| 11  | OBS settings, OBS display, templates                      | ✅ Done, review next | Design and position, owned looks, private Browser Source URL, desktop landing demo       |
| 12  | Coins and Shop                                            | 🟡 pages done        | Card checkout (D, Stripe sandbox only) done; family ownership (C) still open             |
| 13  | Creator support                                           | ⏳                   | Conflict: keep Related context, paging and live updates                                  |
| —   | Staff portal                                              | Later                | Separate plan                                                                            |

## Decision log

### Batch 0 — design preview (2026-12-03)

- Ported the founder's preview tool unchanged, except that its port can be set with `DARVE_DESIGN_PORT` so both previews run at once.
- The normal `vite.config.ts` now refuses `--mode design`, as on the founder branch, so the sample-data server can only start through `npm run dev:design`.
- No screen, style or runtime behaviour changed.

### Batch 1 — design foundation (2026-12-03)

- Ported the founder’s tokens, shared styles and controls, brand marks and favicon, PageIntro, MenuSelect, ConnectionLoading and moneyDisplay. Both creator Suspense boundaries use the new fallback. The staff portal’s look changes too because it uses the shared styles.
- Kept the founder’s compatibility aliases. `--color-brand-readable` and `--color-brand-heading` resolve to `--color-brand-text`. `--font-size-small`, `--font-size-body`, `--font-size-title` and `--font-size-page` resolve to `--font-size-sm`, `--font-size-base`, `--font-size-lg` and `--font-size-2xl`, respectively. The quiet control class shares its rules with ghost.
- The shared font stack now uses Geist and Geist Mono at 5.3.0 and Syne at 5.2.6. The Inter files stay in place. The overlay still uses the Latin subset, and the extended subset has no runtime references.
- Screen ports and Lenis remain for later batches. Newer dev components stay in place. Template asset hashes verified without regeneration.

### Batch 2 — landing and legal (2026-12-03)

- Ported the founder’s landing and public legal pages. The compressed showcase video went from 72.8 MB to 8.7 MB. Added Lenis 1.3.27 and preserved the reduced-motion experience.
- Terms, Privacy and Safety keep the founder’s texts and dates unchanged: they match the documents already published on darve.gg (effective March 24, 2026). A draft notice was added first and removed after checking darve.gg. Labelled the streamer carousel “Illustrative examples.”
- Checked the Twitch, YouTube and Kick links against dev. All three enter through `/authorize`, which offers the existing provider flows. Dev’s signed-in and OAuth return routes stay in place.
- The landing’s interactive OBS sample: on phones it matches the founder (his small card). On desktop the founder iframes `/tests/fixtures/showcase.html`, which shows the real Darve Compact overlay but does not exist in a production build (it would be a broken frame on darve.gg). Batch 11 renders Darve Compact inline above 720 px and retains the small card on phones.
- Raised the “How it works” heading and timeline text contrast to pass the existing landing accessibility check.

### Batch 4+5 — sign-in and setup wizard

- Kept the founder’s five-step layout with a CSS backdrop. The signed-in wizard replaces the setup guide. Account terms use the exact server document and precede both optional setup steps.
- Reused the OBS display lookup and private link issue flow. For an existing display, the wizard links to OBS settings. The current API does not expose active grant status or return an existing private link.
- Reused Stripe and PayPal receiving setup and status. For provider returns, the browser keeps a tab-scoped setup marker and the payouts page offers **Continue setup**. The return uses the configured provider destination and the marker carries no provider data.
- The sign-in card already matched the founder branch. Removed the Alpha badge from its shared header to match the founder’s sign-in page. Kept the permission note, provider starts, and notices. Signed-in entry now resolves to setup, the dashboard, or a safe requested route. The session supplies the creator display name, and the OAuth return can identify the provider.
- Added named wizard states to the design preview. The Ready step uses current streaming connection status and links to Connections.
- Review fixes (2026-12-03): every step now uses the founder's screen and copy, with only the behaviour made real.
  - Welcome has no status notices or extra buttons.
  - The progress line is clipped to the card's rounded corners.
  - Terms is one checkbox plus **Continue**. Continue records acceptance of the exact server document; the link opens that document (`/terms`) and names its version.
  - Overlay always offers **Create overlay URL**, which issues a new private link even when a display exists, as OBS settings does.
  - Payouts shows the two founder buttons, which only **link an account the creator already has** (decision 2026-12-03). **Link Stripe account** goes straight to Stripe's sign-in for an existing account; **Link PayPal account** goes straight to PayPal after one consent tick box. Neither asks for a country: the backend records the country Stripe or PayPal reports. Creating a new account through Darve stays in payout settings. Connected accounts show _connected_; other states link to payout settings. **Skip for now** becomes **Continue** once an account is connected. The PayPal consent wording reuses the existing setup text; final wording is a founder/legal item.
  - The fee line says "A platform fee" instead of "10%" while the fee stays configurable.
  - Ready keeps the founder's tips. Its mobile panel says "dashboard" instead of the "Live tab" until the workspace frame (batch 3) lands. A chat-reading notice appears only when no connection can read chat.

### Batch 11 — OBS settings and landing preview (2026-12-08)

- Used the founder's Design & position layout, with a draggable stream preview, corner shortcuts, size and opacity sliders, and the Browser Source setup steps. Kept the versioned display selection and layout saves, stream delay, and editable margins for keyboard placement.
- The Style and Colour controls use the same catalogue, ownership and supported-template checks as the Shop. Browser Source access uses the existing explicit issue, copy, reveal and revoke flows. The display lookup only establishes whether a display exists.
- Reused the registered founder card and its production renderer in the stream placement preview and the inline desktop landing demo. Kept the renderer's title and contributor overflow fixes and all approved asset hashes. The landing demo uses synthetic challenge data and production components.
- The design menu offers Overlay and Overlay · First setup. Use 5178 for the founder and 5179 for this port.
- Local verification passed: dev gate, 34 architecture cases, acceptance build, and all 114 Playwright cases in the overlay, landing and affected core walkthrough specs. Side-by-side preview confirmed the placement canvas, owned colour selection, drag and first setup. Founder review and a native OBS smoke test remain open.

- Founder review follow-up: matched the Style, Shop and Save controls to 5178 and put the corner choices directly below Colour. Layout saves apply immediately; keyboard arrow keys on the preview still place the card. Removed the delay and margin fields, display-selection panel and standalone grant controls from this screen. Browser Source retains the issued-link actions. Colour changes keep the placement panel and any unsaved draft visible through the preference refresh.

- Browser Source follow-up: the shared Style menu shows Active and Locked looks. The overlay URL and setup steps open in design-system dialogs. Replacement issues a new URL, then revokes the previously issued grant. A failed revocation can be retried using that grant ID while the page is open. The API supplies no way to recover an earlier private URL or enumerate active grants after a reload.

- Moved the URL and guide buttons below Opacity and placed a full-width Save button at the bottom. The URL dialog uses an icon to reveal the link, shows copy feedback on the button, and groups replacement and revocation under URL settings with tooltips.

- The OBS link button issues a link on the first click and reopens that same link during the visit. Removed the setup guide from Overlay and simplified the Overlay and Shop headings.

- Branded the native Size and Opacity sliders and moved URL settings to the far right of the Overlay page’s OBS link row. The Save button provides the success confirmation.

- A single gear beside Save opens the OBS link dialog. View, replace and revoke sit beside the URL, and Copy stays below it. Replacement and revocation still require confirmation.

- Removed the standalone Revoke icon. Replace opens a compact Yes/No confirmation without moving or resizing the link dialog and still revokes the prior URL after issuing a new one.

- The centered replacement confirmation stays in place through the request. After the server confirms revocation of the old URL, the Replace arrows turn 180 degrees and give way to a green checkmark. Screen readers announce the result.

- B83 makes the OBS link a stable creator setting. The gear loads the current link and creates one only when the server reports it missing. Confirming Replace creates a new link and revokes every previous link in the same server transaction.

- B85 makes the wizard reuse the saved OBS link. The Create overlay URL button appears only when lookup confirms the link is missing and uses create-if-missing so concurrent setup cannot replace it.
