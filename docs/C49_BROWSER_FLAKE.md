# C49 browser flake investigation

Status: OPEN. Investigated 2026-12-01 on frontend origin/dev `6fb010756d78083c9eefff23f46750f1faec713d`, branch `fix/c49-coins-cold-flake`. No app or test workaround is qualified. The backend C49 row must remain unresolved.

## Confirmed hanging step

The coins test hangs at `coins.spec.ts:137`, `await page.goto(base)`, waiting for `load`. This occurs before its first UI assertion, before ledger pagination and before the coin API requests. `scenario(page)` registers its route before navigation.

The saved `before-cold-1..20.json` baseline contains 20 passing project cases out of 40: ten of twenty cold invocations failed in both desktop and mobile Chromium. The earlier full browser result was 487/490. Each native invocation starts and stops the three preview servers; repeats within a running server are not cold proof.

Local CLI-only tracing reproduced the failure on the second cold invocation. The failed trace records HTML responses in 26–38 ms, then static JS/CSS requests with approximately 10,000 ms gaps or no completed response before the 30 s test deadline. Temporary preview middleware recorded fast HTML/entry-JS finishes, followed by a 10 s gap before further asset requests reached the server. Chromium NetLog records direct IPv4 loopback connections and a reused socket read error (`net_error: -101`, Windows `10054`); it does not establish that DNS caused this failure.

## Isolation and rejected changes

A temporary navigation-only test, with no API route registration or coin assertions, reproduced the navigation timeout on its third cold invocation. Full Chromium reproduced the same hang as the default headless shell. A minimal Node HTTP server serving the same compiled fixture bytes also reproduced it. These isolate the observed failure to local browser/loopback resource delivery rather than coin logic or Vite readiness. They do not establish the underlying operating-system or Chromium defect.

Disabling HTTP connection reuse did not fix it. A Chromium loopback-only resolver policy also failed: three of five fresh-server proof invocations passed and two timed out in navigation on both projects. That policy is not retained. The temporary static-server comparison was repeated after correcting Windows path normalization and still reproduced the same navigation timeout. The temporary Vite middleware, filesystem timing instrumentation and diagnostic test were removed. No timeout, retry, sleep, skip, assertion, tracing, screenshot or video policy change is retained. Diagnostics remain only under ignored `test-results/flaky-ci/c49-*` and ignored Playwright output.

## Earlier full-run failures

The previously unnamed failures are recoverable from `test-results/flaky-ci/final-playwright.log`:

- Desktop, `templates.spec.ts:363`, "uncertain result preserves same request and resets confirmation on retry": 30 s test timeout; `locator.click` waited for `Review Synthetic premium` at helper line 261, invoked at line 369.
- Desktop, `templates.spec.ts:388`, "transient command survives in-app navigation and never auto posts": `expect(...).toBeVisible()` could not find heading `Coins` within 5 s at line 397 after navigation.
- Mobile, `checkout.spec.ts:182`, "amount picks and custom input feed both primary methods above the alternate checkout": 30 s test timeout at `page.goto` line 187, waiting for `domcontentloaded`.

The checkout failure also occurs during navigation, but the old log alone cannot prove the same network cause. The two template failures have no retained request trace establishing their cause; no speculative app fix follows from this evidence.

## Verification and next action

The unchanged source passed `npm run check`, including lint, typecheck/public/staff builds, architecture/contracts/CI/operator checks and all 524 Vitest tests in 45 files. Local evidence is `test-results/flaky-ci/c49-check.log`.

After the diagnostic experiments, twenty further cold invocations of the original Playwright configuration passed: 20/20 invocations and 40/40 desktop/mobile project cases. Each invocation used a new Playwright process and three fresh preview servers, with no retries, added waits or retained correction. Logs are `test-results/flaky-ci/c49-current-{a,b,c,d}-{1..5}.log`; the aggregate is `c49-current-summary.json`. This passing stretch on unchanged code does not establish a fix for the earlier locally reproduced hangs. The saved earlier baseline remains 20/40 project cases.

The first requested `npm run test:e2e` completed in 5.4 minutes: 493/494 passed. Its only failure was mobile `contributions.spec.ts:290`, "synthetic expiry hides previously read private money on deliberate refresh": `locator.click` timed out at line 297 after the `Receipt details` summary detached during actionability checks. Receipt data had already rendered, so this is distinct from the cold fixture-navigation failure. No fix is made for it. All three failures from the earlier 487/490 run passed in this run. The complete log is `test-results/flaky-ci/c49-full-browser.log`.

The final `npm run test:e2e`, after the twenty cold invocations, completed in 5.9 minutes: 492/494 passed. Its two failures were the first desktop cases, both 30 s navigation timeouts:

- `coins.spec.ts:135`, "shows six real-contract mission states and exact paginated history": `page.goto` at line 137 waited for `load`.
- `checkout.spec.ts:182`, "amount picks and custom input feed both primary methods above the alternate checkout": `page.goto` at line 187 waited for `domcontentloaded`.

All other cases, including the contribution expiry case and both older template failures, passed in the final run. The complete log is `test-results/flaky-ci/c49-final-browser.log`. This directly disproves resolution from the passing twenty-run stretch. Both full runs were bounded to stop below ten minutes and completed before that limit.

C49 remains open until the browser/loopback resource-delivery cause is established, a targeted correction survives twenty fresh-server cold invocations with both projects, and the final full browser suite and frontend gate pass. The next investigation needs to explain the network-service gaps and socket reset, with a controlled comparison on an independent runtime or lower-level Windows/Chromium network diagnostics; neither an application bug nor a specific DNS defect is established here. A passing stretch alone cannot qualify a correction. The unrelated dirty `.gitignore` edit is outside this branch's changes. No backend application, data, backlog row or CI state is changed. The deliverable on this branch is an investigation note and an OPEN tracker entry, not a flake fix.
