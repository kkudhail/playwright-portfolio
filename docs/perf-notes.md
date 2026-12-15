# Performance check plan

- **Date:** 2026-12-15
- **Status (2026-12-15):** both parts built and run. k6: baseline and
  10-VU results in section 2. Page-load timings: first round in section 4;
  not yet a baseline.
- **Decisions (2026-12-15):**
  1. Credentials live in `tests/support/booker-credentials.json`, read by
     both `bookingApi.ts` and the k6 script (was open question 1).
  2. Baseline = 3 back-to-back 1-VU runs on one day (a limitation; see
     section 2).
  3. `performance_glitch_user`: time the login action itself as its own row
     (section 3).
  4. LCP skipped for now.
- **Targets:** Restful Booker API (k6 load test) and Sauce Demo (page-load timings in Playwright)
- **Sources:** k6 docs on [thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/) and [checks](https://grafana.com/docs/k6/latest/using-k6/checks/)

> **Context:** both sites are free public demos on shared hosting. We don't
> own them and can't see their servers. The numbers we get describe "this
> sandbox, from this machine, at this time", not a product SLA. The aim is
> to show the method: a load profile, thresholds that gate the result, and
> page timings that are measured and reported honestly.

## 1. What the k6 docs tell us

Points from the two pages that shape this plan:

- **Checks never fail a run on their own.** The checks page says a failed
  check "will not return a 'failed' exit status". The script carries on. A
  check only counts towards the `checks` rate metric.
- **Thresholds decide pass or fail.** If any threshold fails, k6 exits with
  a non-zero code. To make checks count, put a threshold on them:
  `checks: ['rate>0.99']`.
- **Syntax:** `options.thresholds` maps a metric name to an array of
  expressions written as `<aggregation> <operator> <value>`. Aggregations
  depend on the metric type:
  - Trend: `avg`, `min`, `max`, `med`, `p(N)` (in milliseconds)
  - Rate: `rate`
  - Counter: `count`, `rate`
  - Gauge: `value`
- **Put all of a metric's thresholds in one array.** If the same key appears
  twice in the object, the earlier entry is silently ignored.
- **Sub-metrics:** `'http_req_duration{name:GET /booking/:id}': [...]` sets a
  threshold for requests with that tag only.
- **Stopping early:** the object form `{ threshold, abortOnFail: true,
  delayAbortEval: '10s' }` stops the run as soon as the threshold fails.
  `delayAbortEval` waits until there are enough samples to judge.

## 2. k6 load test on Restful Booker

### Profile

- **10 virtual users for 1 minute.** No ramp-up is needed at this size.
  The script doesn't set `vus` or `duration`: the size comes from the
  command line, so one script runs both the baseline and the load test:
  - baseline: `k6 run --vus 1 --duration 1m perf/k6/booking-load.js`
  - load test: `k6 run --vus 10 --duration 1m perf/k6/booking-load.js`
- **One iteration is one booking's lifecycle.** Each step mirrors a P0 API
  test from `docs/api-notes.md`:

| Step | Request | `name` tag | Checks (status AND body) |
|---|---|---|---|
| 1 | POST `/booking` | `POST /booking` | 200; `bookingid` is a number; `booking.firstname` matches what was sent |
| 2 | GET `/booking/:id` | `GET /booking/:id` | 200; `firstname` and `totalprice` match |
| 3 | GET `/booking?firstname=X&lastname=Y` | `GET /booking?name` | 200; the list contains the new `bookingid` |
| 4 | PATCH `/booking/:id` | `PATCH /booking/:id` | 200; the changed field has its new value |
| 5 | DELETE `/booking/:id` | `DELETE /booking/:id` | 201 (documented); a follow-up GET is not needed under load |

- **Once per run, in `setup()`:** GET `/ping` (expect 201) to wake the
  Heroku dyno. Then POST `/auth` once, checking the body has a `token`,
  because bad credentials also return 200. The credentials come from
  `tests/support/booker-credentials.json`, read with k6's `open()`: the
  same file `bookingApi.ts` imports, so they're defined in one place. The token goes to every VU
  through setup data, so we don't call `/auth` 600 times.
- **Not in the load test:**
  - GET `/booking` with no filter. It returns every ID in the sandbox and is
    the heaviest call for the shared server.
  - Negative and known-bug requests (the 500 on missing fields, the 405 on
    double delete). They belong in the functional API tests and would only
    add noise to the error rate.
- **The `name` tag on every request.** Without it, every booking ID makes
  its own URL and its own entry in the results. With it, all calls to one
  endpoint share one entry, so we can report and set thresholds per
  endpoint. (URL grouping is described on k6's HTTP request tags page, not
  on the two pages above.)
- **Expected statuses.** `http_req_failed` treats 200–399 as success by
  default. That covers this API's odd success codes (201 from `/ping` and
  DELETE), so we don't need a custom `responseCallback`.

### Keeping the load polite

The sandbox is shared with everyone who learns on it. Rules:

1. **Think time.** Each iteration sleeps a random 1–3 s at the end, as a
   user would pause. With 5 requests at a few hundred ms each, one VU should
   do roughly one iteration every 3–5 s.
2. **Hard request cap.** Set k6's global `rps: 10` option, so the run can
   never send more than 10 requests per second, even if the server gets fast.
   Expected total: about 600–900 requests in the minute.
   *Checked in k6 v2.4.0:* `k6 run --help` still lists `--rps`, and the
   options reference still documents `rps`, marked "discouraged, use
   arrival-rate executors instead". It's discouraged mainly because each
   load generator in a distributed or cloud run applies the cap on its own.
   We run on one machine, so a global cap is exactly what we want here.
3. **Stop if the server struggles.** Give `http_req_failed` an `abortOnFail`
   threshold with `delayAbortEval: '10s'`. If errors pass 10%, we stop at
   once instead of making things worse for 50 more seconds.
4. **Clean up every booking.** Each iteration deletes the booking it created.
   Names come from the VU number, iteration number and a timestamp (for
   example `Perf-3-17-1734270000000`), so they are unique and easy to spot.
   k6 is not Node, so it can't import `buildBooking()`. The script keeps the
   same naming idea with a `Perf-` prefix.
5. **Manual runs only.** No schedule and no CI job. One run at a time, and
   at most a few runs per session.
6. **Short and small.** 10 VUs for 1 minute is the whole test. We're not
   looking for the breaking point of someone else's server: no stress, soak
   or spike tests.

7. **Recover from a lost token.** The server keeps tokens in memory, so a
   sandbox restart invalidates them (this happened in baseline run 2). If a
   PATCH or DELETE returns 403, that VU gets a new token
   (`POST /auth (refresh)`) and retries once. Without this, every later
   DELETE fails and the bookings are left behind. The 403 is not hidden: it
   still counts in `http_req_failed`. The `token_refreshes` counter shows how
   often it happened (expected: 0). If a DELETE still fails, the booking ID
   is logged with `console.warn`, so it can be deleted by hand.
8. **Start load runs just after a reset.** The sandbox appears to reset
   about every 10 minutes: seen at 14:21:01 and 14:31:03 UTC on 2026-12-15.
   During a reset, requests stall for 3–9 s and every token is lost. A
   1-minute run that starts about 30 s after a reset finishes well before
   the next one. (The run on 2026-12-15 started at 14:41:38.) **If a run
   fails and the failure lines up with a reset** (multi-second stalls, then
   a burst of 403s and token refreshes), **the answer is to re-run, not to
   raise the threshold.** The threshold did its job: the run wasn't measuring
   normal behaviour. Keep the failed run's output and write it down.

### Thresholds (set 2026-12-15, from the baseline below)

| Metric | Threshold | Why |
|---|---|---|
| `http_req_duration` | `p(95)<500` | Response time across all requests |
| `http_req_duration{name:...}` | `p(95)<500` for each of the five iteration endpoints | Shows which endpoint is slow, and gives each endpoint its own line in the summary. The once-per-run `/ping` and `/auth` calls are covered only by the overall threshold |
| `http_req_failed` | `rate<0.01`; abort entry `{ threshold: 'rate<0.10', abortOnFail: true, delayAbortEval: '10s' }` | Under 1% errors passes. Over 10% stops the run (politeness rule 3) |
| `checks` | `rate>0.99` | Without this threshold, failed checks don't affect the exit code |

`http_req_failed` gets both entries in one array, because a repeated key is
silently ignored.

### How we pick the numbers

We don't control the server, so the thresholds come from what we measure,
not from a target someone set:

1. **Baseline:** run the same script with **1 VU for 1 minute**, three
   times back to back on the same day. Record the p95 for each endpoint and
   overall. **Limitation:** three runs within a few minutes show the
   sandbox at one moment only. They miss variation across the day (load
   from other users, data resets, Heroku dyno restarts), so the baseline may
   be too optimistic or too pessimistic. Repeat it at other times before
   trusting the thresholds.
2. **p95 threshold:** take the worst of the three baseline p95s, multiply by
   about 2, and round up to a tidy number (for example a 620 ms baseline
   gives `p(95)<1500`). The margin allows for 10 VUs instead of 1, for the
   shared host, and for the network distance to Heroku. A failure then
   means a real slowdown, not normal noise.
3. **Error rate (`rate<0.01`):** the server should handle 10 polite users
   without errors. A 1% budget allows for a few network blips in about 800
   requests.
4. **Checks (`rate>0.99`):** the same reasoning. Functionally the API should
   be right every time, and the margin is for blips. If checks fail more
   than that, the cause is a bug or a sandbox reset, so we find out why
   rather than loosening the threshold.
5. **Write the baseline down** in this file (date, numbers, machine) next to
   the thresholds, so later changes can be compared and justified.

### Baseline (2026-12-15)

- **Runs:** 3 × (1 VU, 1 minute), back to back, 14:18–14:22 UTC
- **Tool:** k6 v2.4.0 on macOS (Apple Silicon)
- **Script:** `perf/k6/booking-load.js` before the token-refresh fix and
  before thresholds were added

| p95 (ms) | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| POST /booking | 188 | 186 | 203 |
| GET /booking/:id | 172 | 205 | 205 |
| GET /booking?name | 142 | 110 | 170 |
| PATCH /booking/:id | 178 | 121\* | 208 |
| DELETE /booking/:id | 195 | 201\* | 206 |
| **Overall** | **187** | **200** | **206** |
| Requests / iterations | 132 / 26 | 107 / 21 | 122 / 24 |
| **Error rate** (`http_req_failed`) | 0.00% | **16.82%** (18/107) | 0.00% |
| **Checks passed** | 100% (316/316) | **85.94%** (220/256) | 100% (292/292) |

\* Includes 9 quick 403 errors each, so these aren't real update or delete
timings.

- **The typical request** took about 100 ms (median 98–102 ms in every run).
  p95 was about 200 ms. The once-per-run `/ping` and `/auth` took 90–104 ms.
- **Sample size:** 21–26 requests per endpoint, so each per-endpoint p95 is
  close to that endpoint's slowest request. The overall p95 (107–132
  requests) is the steadier number.
- **Overall p95** is k6's own figure. The per-endpoint p95s were computed
  from k6's JSON output with the same interpolation and match k6's overall
  value.

**What run 2 found (a bug in our script, not in the API):** at
14:21:01 UTC one POST /booking took 6.15 s, the only slow request across
the 3 runs. From the next request onwards (14:21:02), every PATCH and
DELETE returned 403 until the end of the run: 9 iterations, 18 failed
requests, 36 failed checks. Creates, reads and searches kept working. The
server had most likely restarted and forgotten the token that `setup()`
had fetched once for the whole run. The script had no way to recover, so
**9 bookings were not deleted** (names starting `Perf-1-`). Their IDs
weren't recorded: the `name` tag also replaces the `url` tag in k6's output.
Finding them would mean listing every booking in the sandbox, so they were
left for the sandbox's own resets. Fixed by politeness rule 7 (token refresh,
plus logging the ID of any booking that couldn't be deleted).

**Checking the fix:** a 20 s, 1 VU run with `setup()` temporarily returning
an invalid token. The first PATCH got 403. The VU then fetched a new token
(`POST /auth (refresh)`, 200), and the retried PATCH got 200. All 7 DELETEs
returned 201. Results: `token_refreshes` 1, `http_req_failed` 2.56% (1/39,
the 403, still counted), checks 100% (90/90). The invalid token was then
removed. The refresh after a 403 on a DELETE uses the same code but wasn't
triggered in this run, because the PATCH had already replaced the token.

**Thresholds chosen from this:** the worst p95 in the three runs was 208 ms
(PATCH, run 3). Doubled is 416 ms, rounded up to **`p(95)<500`**, overall
and per endpoint. Run 2's p95s are included in "worst of three". Its error
and check rates are not used for anything: they came from our bug, not from
the API.

### Load test: 10 VUs for 1 minute (2026-12-15)

Same script, thresholds and machine as the baseline (with the token-refresh
fix).

| | Run A (14:30:52–14:31:54 UTC) | Run B (14:41:38–14:42:43 UTC) |
|---|---|---|
| **Result** | **Failed** 2 of 9 thresholds (exit code 99) | **Passed** all 9 (exit code 0) |
| p95 overall (<500) | 114 ms ✓ | 132 ms ✓ |
| p95 POST /booking (<500) | **4.15 s ✗** | 120 ms ✓ |
| p95 GET /booking/:id (<500) | 114 ms ✓ | 132 ms ✓ |
| p95 GET /booking?name (<500) | 113 ms ✓ | 144 ms ✓ |
| p95 PATCH /booking/:id (<500) | 112 ms ✓ | 111 ms ✓ |
| p95 DELETE /booking/:id (<500) | 112 ms ✓ | 135 ms ✓ |
| `http_req_failed` (<0.01) | **1.92% ✗** (11/572) | 0.00% ✓ (0/612) |
| `http_req_failed` abort (<0.10) | 1.92% ✓ (not triggered) | 0.00% ✓ |
| `checks` (>0.99) | 99.85% ✓ (1342/1344) | 100% ✓ (1468/1468) |
| Median / max | 99 ms / 9.11 s | 97 ms / 429 ms |
| Iterations, requests/s | 110, 8.9/s | 122, 9.4/s |
| `token_refreshes` | 10 (one per VU) | 0 |

**Run A: failed because of a sandbox reset, not because of our load.**
- **The stall:** from about 14:30:59, requests stalled. 9 POST /bookings
  and one DELETE took 3.1–9.1 s, completing between 14:31:03 and
  14:31:08. 9 of the 110 POSTs is over 5%, which pushes the POST p95 into
  the stall. The other endpoints were unaffected.
- **The lost tokens:** from 14:31:03.9, the next PATCH or DELETE on each VU
  returned 403, 10 in total. Each VU fetched a new token (10 refreshes
  between 14:31:04 and 14:31:10, all 200) and its retry succeeded. This
  confirms the fix under real conditions, including a 403 on a DELETE.
- **The 11th failure:** booking 5275's DELETE got 403, and the retry after
  the refresh got 405 at 14:31:05. This API returns 405 for an ID that no
  longer exists, so the reset had already removed the booking. A later
  GET /booking/5275 returned 404. The two failed checks are this delete.
  Nothing from run A was left behind.
- **The pattern:** this is the same as baseline run 2's stall and lost
  token at 14:21:01, about 10 minutes earlier and with 1 VU, so not
  caused by load.

**Run B: passed.** It started at 14:41:38, about 30 s after the expected
reset (rule 8). There were no stalls (slowest request 429 ms), no errors
and no token refreshes. The median (97 ms) was the same as the 1-VU
baseline (98–102 ms). The overall p95 was *lower* than the baseline's
(132 ms against 187–206 ms; p90 110 ms against 165–203 ms). In the baseline
runs, about 1 request in 10 took around 200 ms; in run B fewer did. We don't
know why, and with one run each we treat it as noise, not a speed-up. **At 10 polite
VUs (9.4 requests/s, just under the 10/s cap), the API shows no slowdown.**
The thresholds have plenty of room: the worst endpoint p95 (144 ms) is
under a third of the 500 ms limit.

Run B is the result for 10 VUs. Run A stays on record as the example of a
reset-caused failure.

## 3. Page-load timings for Sauce Demo

### Which pages

| Page | URL | Needs login? | "Loaded" check |
|---|---|---|---|
| Login | `/` | No (empty context) | `login-button` visible |
| Inventory | `/inventory.html` | Yes | `title` has text "Products" |
| Product details | `/inventory-item.html?id=4` | Yes | `inventory-item-name` visible |
| Cart | `/cart.html` | Yes (one item in the cart) | `inventory-item` visible |
| Checkout: your information | `/checkout-step-one.html` | Yes | `firstName` visible |
| Checkout: overview | `/checkout-step-two.html` | Yes (one item in the cart) | `total-label` visible |
| Checkout: complete | `/checkout-complete.html` | Yes | `complete-header` visible |

Plus one row that isn't a page load:

| Row | What is timed | Start | End |
|---|---|---|---|
| Login action (`performance_glitch_user`) | Logging in, from the click to the products page | Click on `login-button` (fields already filled) | `title` has text "Products" |

This user's delay may be in the login step rather than in loading
`/inventory.html` (see section 6), so the login action gets its own row.
The browser has no navigation entry that covers "click until the title
shows", so this row uses a `performance.now()`-style wall-clock timer around
the click and the web-first assertion, not Navigation Timing. It's 10 runs
in fresh contexts, with the same median and worst-run report. For
comparison, the same row is also measured for `standard_user`.

All locators are `data-test` IDs, used through `getByTestId`. Check each
one against the live page before writing the script.

To put one item in the cart without clicking through the journey, set
localStorage `cart-contents` to `[4]` in the context's storage state. This
is the same mechanism as finding 1 in `docs/exploratory-notes.md`, but with
a real product.

### How we measure

- **API:** the W3C **Navigation Timing Level 2** entry,
  `performance.getEntriesByType('navigation')[0]`
  (a `PerformanceNavigationTiming`), read with `page.evaluate()`.
  Recorded values, in ms from the start of the navigation:
  - `responseStart`: time to first byte
  - `domContentLoadedEventEnd`: DOM ready
  - `loadEventEnd`: full load. **This is the headline number.**
  - `transferSize`: to see whether the run was cold (from the network) or
    served from cache
- **Largest Contentful Paint: skipped for now** (decision 4). It may be
  added later as a Chromium-only column.
- **Why `page.goto()` for every page:** Sauce Demo is a React single-page
  app. Clicking between pages changes the URL without loading a new
  document, so no new navigation entry is created, and Navigation Timing
  would keep reporting the first page. A direct `page.goto(url)` loads the
  whole document each time, so each page gets its own entry.
- **One run:**
  1. Create a new browser context, so each run starts with a cold HTTP
     cache.
  2. Load the saved login (and the cart item if the page needs it).
  3. `page.goto(url)`.
  4. Wait for the page's "loaded" element with a web-first assertion.
  5. Wait for `loadEventEnd > 0` with `expect.poll()`: the value can still
     be 0 just after `goto` resolves. No fixed sleeps.
  6. Read the timing entry.
  7. Close the context.
- **10 runs per page,** one after another, never in parallel, so runs don't
  compete for CPU or bandwidth and skew each other.
- **Chromium only** at first. That keeps the numbers comparable. WebKit can be added later as a separate column. We don't
  mix browsers into one median.

### What we report

For each page and each metric (TTFB, DOM ready, full load):

- **Median** of the 10 runs: the typical experience, not thrown off by one
  bad run.
- **Worst run** (maximum): the slowest a user saw in this sample. We report
  it as is, without trimming outliers.
- Also the run number of the worst run (to tell a cold first run apart from
  a random spike), the date, the browser version, and the machine and
  network (for example "home broadband, Wi-Fi").

Output:

- A Markdown table that can be pasted into this file or a PR, one row per
  page, sorted slowest first.
- The raw per-run numbers as JSON, so the medians can be checked or
  recalculated.

We don't report the mean: with 10 samples, one spike moves it too much. We
don't report a p95 either: 10 samples is too few for a meaningful 95th
percentile.

### Assertions

These are still Playwright tests, so each has real `expect()` calls. They
check what this test is responsible for:

- the page actually loaded (its "loaded" element is visible on every run)
- the timing entry exists, `loadEventEnd > 0`, and the times are in order
  (`responseStart <= domContentLoadedEventEnd <= loadEventEnd`)

The time budgets in section 4 are **reported, not asserted**, at first: one
slow run on a public site would otherwise fail the suite. Whether a budget
should become a hard `expect` later is open question 2.

## 4. Flagging the slowest pages

Each page gets one of three flags, worked out from its numbers (the full
load time):

| Flag | Rule | Meaning |
|---|---|---|
| **SLOW** | Median full load is over the budget | Slow every time: worth investigating |
| **UNSTABLE** | Worst run is more than 2 × the median, and more than 500 ms above it | Usually fine, sometimes slow |
| (none) | Neither rule applies | |

Rules for the flags:

- **The budget** comes from a baseline, the same way as the k6 thresholds.
  Do 3 rounds of 10 runs each, take the slowest page median, multiply by
  about 1.5 and round up. Until there's a baseline, use a starting budget
  of **1000 ms full load**.
- **The 500 ms floor** on UNSTABLE stops a 40 ms page with an 85 ms worst
  run from being flagged.
- **Sorting:** the report is sorted by median full load, slowest first, so
  the slowest pages head the list even when none breaks the budget.
- **Check that the flags work:** `performance_glitch_user` is meant to be
  slow. Its login-action row (section 3) should come out SLOW against
  `standard_user`'s. Also load the Inventory page as that user. If neither
  is flagged, the flag rule is wrong, or the delay is somewhere we don't
  measure.

### First round (2026-12-15)

**One round, not yet a baseline.** The budget stays at the starting
**1000 ms** until there are 3 rounds to set it from.

Run with `npm run perf:pages`: 14:51 UTC, Chromium 159.0.8154.6, macOS on
an Apple M5 Pro, network not recorded. 14 of 14 tests passed in 2.5 min.
Times are in ms, **median / worst (run number)**, 10 runs per row, each in
a fresh context.

| Row | User | Headline | TTFB | DOM ready | Cold runs | Flags |
|---|---|---|---|---|---|---|
| Login action | `performance_glitch_user` | **5106 / 5109 (run 1)** | n/a | n/a | n/a | SLOW |
| Login | logged out | **302 / 330 (run 4)** | 134 / 150 (run 4) | 302 / 330 (run 4) | 10/10 | |
| Cart | `standard_user` | **217 / 222 (run 3)** | 46 / 48 (run 4) | 216 / 222 (run 3) | 10/10 | |
| Product details | `standard_user` | **213 / 307 (run 2)** | 46 / 84 (run 2) | 213 / 307 (run 2) | 10/10 | |
| Checkout: your information | `standard_user` | **213 / 222 (run 7)** | 45 / 48 (run 7) | 213 / 221 (run 7) | 10/10 | |
| Inventory (glitch user) | `performance_glitch_user` | **213 / 232 (run 9)** | 42 / 48 (run 2) | 213 / 231 (run 9) | 10/10 | |
| Checkout: complete | `standard_user` | **212 / 216 (run 8)** | 44 / 46 (run 5) | 211 / 216 (run 8) | 10/10 | |
| Checkout: overview | `standard_user` | **210 / 258 (run 9)** | 45 / 56 (run 9) | 210 / 258 (run 9) | 10/10 | |
| Inventory | `standard_user` | **208 / 220 (run 1)** | 42 / 47 (run 1) | 208 / 219 (run 1) | 10/10 | |
| Login action | `standard_user` | **58 / 63 (run 9)** | n/a | n/a | n/a | |

Headline = Navigation Timing `loadEventEnd` for page loads, and click until
"Products" shows for the login action.

**Findings:**

- **`performance_glitch_user` has a fixed delay of about 5.1 s,** steady on
  every run (5100–5109 ms in the login action). Navigation Timing can't
  see it.
- **The delay is in drawing the products page, not in the login click.**
  A direct `page.goto('/inventory.html')` as this user, with no login,
  gives `loadEventEnd` 206–212 ms, but "Products" appears only about
  5.24 s after navigation start (3 runs, checked by hand on 2026-12-15).
  The same delay shows in the "Inventory (glitch user)" row: its headline
  is a normal 213 ms, but its 10 runs took 54 s, against about 4 s for every
  other row.
  - The delay comes after the browser's load event, so `loadEventEnd`
    misses it.
  - The login action catches it only because its timer runs until the
    title appears.
  - The flag check from earlier in this section worked as designed: one
    glitch row was flagged and one wasn't, which pointed to a delay that
    Navigation Timing can't measure.
- **Every page is a small shell plus scripts.** TTFB is 42–46 ms (134 ms on
  the login page), and DOM ready is the same as full load on every page. So
  "full load" means "app scripts loaded", not "page drawn". See open
  question 5.
- **All runs were cold** (10/10 documents came over the network). The worst
  runs were spread across run numbers, with no first-run penalty.

**Checking that a tighter budget flags rows (2026-12-15):** with
`BUDGET_MS` temporarily set to 200, 9 of 10 rows came out SLOW: every page
load (208–302 ms medians) and the glitch login. Only `standard_user`'s login
action (53 ms) stayed unflagged. The run still passed, because budgets are
reported, not asserted (section 3). The budget was put back to 1000.

**Checking that the k6 thresholds fail the run (2026-12-15):** with the
overall threshold temporarily at `p(95)<50`, a 1 VU, 20 s run reported
`✗ 'p(95)<50' p(95)=162.79ms`, logged "thresholds on metrics
'http_req_duration' have been crossed", and exited with **99**. The
threshold was put back to `p(95)<500`.

## 5. Where the files go, and keeping them out of normal runs

### Layout

```
perf/
  k6/
    booking-load.js            # the k6 script: profile, checks, thresholds
  page-load/
    auth.setup.ts              # the perf run's own logins; clears the last run's rows
    page-load.perf.ts          # Playwright: 10 runs per row, one JSON file per row
    report.teardown.ts         # combines the rows: page-load.md/.json, attached to the HTML report
    timing.ts                  # helpers: read the Navigation Timing entry, median, flags, table
  results/                     # git-ignored: k6 summary JSON, page-load JSON and Markdown
playwright.perf.config.ts      # separate Playwright config for perf/page-load only
docs/perf-notes.md             # this plan, then the baselines and chosen thresholds
```

### Kept out of `npx playwright test` and CI

1. **Outside `testDir`.** `playwright.config.ts` has `testDir: './tests'`,
   so nothing under `perf/` is ever found by the normal run. Nothing
   perf-related goes in `tests/`.
2. **Its own config.** Page timings run only with
   `npx playwright test -c playwright.perf.config.ts`. That config has:
   - `testDir: './perf/page-load'` and `testMatch: '**/*.perf.ts'`
   - one Chromium project
   - `workers: 1`, `fullyParallel: false`, and `retries: 0` (a retry would
     hide a slow run)
   - its own login setup, so it doesn't depend on the main suite's projects
3. **The `.perf.ts` suffix.** Even if a file were moved into `tests/` by
   mistake, the default config's default `testMatch` (`*.spec.ts` /
   `*.test.ts`) wouldn't pick it up.
4. **k6 isn't an npm package.** It's a separate program (installed with
   `brew install k6`), and the CI workflow never installs or calls it. Run it
   by hand with `npm run perf:api` (10 VUs, 1 minute), just after a sandbox
   reset (section 2, rule 8).
5. **npm scripts** for convenience: `perf:api` and `perf:pages`. `npm test`
   and CI don't call them.
6. **No workflow changes.** `.github/workflows/playwright.yml` stays as it
   is. Add `perf/results/` to `.gitignore`.

## 6. Open questions

1. ~~**Credentials in k6.**~~ **Decided:** they're in a shared JSON file
   (`tests/support/booker-credentials.json`). CLAUDE.md is updated to match.
2. **Should page-load budgets fail the run?** For now they're reported only
   (section 3). Once the baselines are stable, a soft `expect.soft()` against
   the budget could make breaches visible as test failures in the perf run
   only. That run is still kept out of CI.
3. ~~**Where is `performance_glitch_user`'s delay?**~~ **Answered
   (2026-12-15):** it's in drawing the products page (about 5.1–5.2 s),
   after the load event. It's caught by the login-action row, not by
   Navigation Timing (section 4, first round).
4. ~~**The `rps` option.**~~ **Checked:** it still exists in k6 v2.4.0. It's
   discouraged but fine on one machine (section 2, rule 2).
5. **Add a "rendered" column?** That would be the time from navigation start
   until the page's "loaded" element appears. It would show the ~5.2 s
   glitch delay on the Inventory row, and what users actually wait for on
   every page. `loadEventEnd` would stay as it is, next to it. Not decided.
