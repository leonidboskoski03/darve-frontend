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
| 4   | Sign-in, account, connections                             | Sign-in reviewed     | Connections redesigned. Account redesign remains open.                                   |
| 5   | Wizard (new 5-step onboarding)                            | ✅ Done, review next | Replaces the setup guide with the real creator wizard                                    |
| 6   | Payout settings                                           | ⏳                   |                                                                                          |
| 7   | Viewer contribution page and receipts                     | ⏳                   | Most important for the pilot                                                             |
| 8   | Collection (start and run a round)                        | ⏳                   | Conflict: keep newer round changes                                                       |
| 9   | Review ideas and accept dialog                            | ⏳                   |                                                                                          |
| 10  | Dashboard, reporting, past challenges                     | ⏳                   | Conflict: reporting period (backlog B43)                                                 |
| 11  | OBS settings, OBS display, templates                      | ✅ Done, review next | Design and position, owned looks, private Browser Source URL, desktop landing demo       |
| 12  | Coins and Shop                                            | 🟡 pages done        | Card checkout (D, Stripe sandbox only) done; family ownership (C) still open             |
| 13  | Creator support                                           | ✅ Done, review next | Own relayout; keeps linked items, paging and live updates                                |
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

### Batch 4 — Connections

Connections uses the Payouts card structure, with one status panel per linked account and separate chat, bot and live-context rows. Reconnect, unavailable and unconfirmed states keep the three permission rows greyed out with one shared tag (**Paused** for reconnect), and Not connected cards list the rows without tags, so all cards keep the same structure. The status badge sits at the right of the card header. The main action follows the current state, and additional permission grants and Disconnect are in **More actions**. `/account/connections` opens the same screen as the existing `/integrations` OAuth return route.

On port 5179, use **Connections · All ready**, **Needs reconnect**, **Not connected**, **DarveBot not configured**, **Checking**, or **Request error and retry**. The fixtures exercise the presentation with synthetic accounts and do not contact providers.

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

### Batch 13 — Creator support (2026-12-10)

- Not a straight port: the founder version dropped linked items, subjects, paging and live state, which the backend support contract needs. The relayout keeps all of them.
- Overview (revised 2026-12-10): small page heading, a "How can we help?" hero with New ticket, six topic cards that open the form with that topic, Your conversations with status filters and counts (backend `status` filter and `/api/support/summary`, backend commit b1d30b1), 5 per page with the shared pager, and Quick fixes that link to Connections, Overlay and Payouts. Status guide is an info tip; sound mute is an icon button.
- New ticket is its own view: topic cards with a one-line scope each, optional subject, message, optional linked item, and a "Before you send" column.
- Conversation: status explanation under the title, chat bubbles, Earlier/Newer messages only when they exist, reply box, and a Details and Linked items column. Linking an item opens behind a button; the backend still requires a reason.

### Dashboard split — first pass (2026-12-10)

- `/dashboard` is the Live dashboard (stream loop, collection stage, live challenges, OBS, Stream readiness, Quick links) with a "Hey, name!" greeting.
- `/dashboard/analytics` is the new Analytics view: compact filters, four stat cards, challenge performance bars, a contribution breakdown per currency (EUR/USD switch), timing review folded away, broadcast summary and recent activity. Wording is plainer; exact definitions sit in info tips. No new metrics or backend changes.
- `/challenges` (History) gets the same tab bar. Route tabs: Live dashboard · Analytics · History.
- Support conversation: chat fills the screen, loads every message page, keeps the draft on live replies; "Link an item" is a three-step popup.
- Challenge selection: up to four recommended ideas as cards (top one highlighted, full-width Accept), the rest a compact numbered list; pin/dismiss are icon buttons; filters sit next to the list heading. Link popup no longer jumps when switching type.
- Challenge completed stage: for 12 h after the streamer marks a challenge completed, the Live dashboard ticks all four steps and shows a summary card (raised vs goal, time, Start next collection, View challenge); the × hides it for this tab. Preview state: "Dashboard · challenge completed".
- Still open: history search/filters.

### Live dashboard landing — studio layout (2026-12-10)

- Tabs are now Live dashboard + Analytics only (History stays in the sidebar); roomier tab padding.
- Hero: "Welcome back, {name}." with a status pill (Ready to collect / Setup incomplete / Collecting ideas / Funding is live / …).
- Left (65%): start hero card (normal-size Start collection button, status check as an icon, `#darve` chat hint with copy), compact "How it works" loop, Recent activity (from `/api/dashboard/summary`, challenge names from loaded challenges).
- Right (35%): Stream readiness checklist (streaming, payments, OBS overlay; counts real states only), Stream overlay card with a still sample of the creator's own template + Copy OBS link / Open OBS setup, Need help card (support + setup guide). Quick links removed.
- New shared `ReadyRow` (design-system). Overlay preview helper moved to `src/routes/overlay-preview.tsx`.
- Fix: the overlay renderer's `body { overflow: hidden }` no longer breaks the sticky sidebar on workspace pages.
- Not done (needs product data): "Collection settings" readiness row, first-time onboarding vs returning-creator variants.
- Round 2 (same day): tabs centred with less top gap; hero title uses the brand font; start card is one compact row (no `#darve` copy hint); the "How it works" loop is removed; overlay card has one "Copy OBS link" button plus check/setup icons and no longer flickers on refresh; collection setup is a compact form (platform chips, live-stream row, duration chips 15–60s, extra options folded under "More options").

### Analytics — charts and one-row filters (2026-12-10)

- Backend (commit `7799601` on `feat/support-overview`): `/api/dashboard/summary` gains `series` — gap-free day/week/month/year buckets (day ≤ 92 days, week ≤ 2 years) with accepted/funded/completed counts and exact gross contributions per currency in the reporting time zone. Contract artifact repacked at that revision; API map moved to it.
- Filters: period presets (7 days / 30 days / 90 days / 12 months / Custom), broadcast picker applies at once with "Show all broadcasts", refresh icon. Time zone comes from the browser (still in the URL). No "Apply filters" button.
- Content: four stat tiles, "Contributions per {bucket}" column chart (currency switch when there are two), "From accepted to completed" funnel, "Challenges accepted per {bucket}" chart (hover shows funded/completed), recent activity, broadcast summary when one is picked. Every chart has a hover tooltip and a screen-reader table.
- Removed: refunded/reversed/adjusted rows and the eligible/late/unclear breakdown. Payments without a reliable time are now one footnote line instead of a card.

### Live dashboard — round 3 (2026-12-10/11)

- Tab bar removed; Analytics is a sidebar item after Dashboard (also first in the mobile More menu). Page content starts closer to the top bar.
- Left column: start card, then "Last N days" snapshot (four stats + contributions-per-bucket chart from the shared `/api/dashboard/summary` query), then Recent activity. The column ends level with Need help; the snapshot chart takes the spare height.
- Start card (idle): compact row, no icon, no border, no button glow, over a slow CSS light field (static with reduced motion). The status-check icon is gone; a failed check shows a "Check again" link instead.
- Gear button opens **Stream settings** (platform, round length 15–60s, stream context, replace pinned Twitch message). Saved values prefill the start step, which still confirms the live stream and permissions. Values last until reload (no persistence yet); stream delay stays in overlay settings. Direct start from saved settings (as in the design template) is not ported.
- Stream overlay card title lines up with the other cards.
- Checks: `npm run check` passes. Playwright reporting/collection/core-walkthrough/overlay: 142 passed, 20 failed. The 20 are the same 10 reporting tests on desktop and mobile that failed before this round (challenge-detail Funding/consent/value assertions and the operational-home `displayId` URL check).
