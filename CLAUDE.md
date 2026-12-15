# Playwright test rules

## Stack and layout
- TypeScript with Playwright Test (`@playwright/test`).
- Tests go in `tests/`; page objects go in `pages/`.
- `baseURL` is `https://www.saucedemo.com` (set in `playwright.config.ts`). Use relative paths: `page.goto('/')`.

## Locators
1. Prefer `data-test` attributes via `page.getByTestId(...)` (`testIdAttribute` is set to `data-test` in the config).
2. Otherwise use `page.getByRole(...)` with an accessible name.
3. Never use long CSS or XPath chains.

## Waiting
- Never use `page.waitForTimeout()` or any fixed sleep.
- Rely on Playwright's auto-waiting and web-first assertions (`await expect(locator).toBeVisible()`, `toHaveText`, `toHaveURL`, etc.).

## Assertions
- Every test must have meaningful `expect()` assertions that check the behaviour under test.
- Never weaken, loosen or delete an assertion to make a test pass. If a test fails, find out why.

## Independence
- Each test must be independent and pass when run alone or in any order.
- No shared state between tests; set up what a test needs in the test or in `beforeEach`/fixtures.

## Known bugs
- Mark tests for known bugs with `test.fail()` and a comment linking to the entry in `docs/exploratory-notes.md`, e.g.:
  ```ts
  // Known bug: see docs/exploratory-notes.md#6-the-sort-choice-resets
  test.fail();
  ```

## API tests
- API tests for Restful Booker go in `tests/api/` and run only in the `api` project (no browser). Shared helpers are in `tests/support/bookingApi.ts`. The demo credentials are defined only in `tests/support/booker-credentials.json`, which `bookingApi.ts` imports and the k6 script reads; never copy them elsewhere. API behaviour is recorded in `docs/api-notes.md`.
- Each test creates its own data and cleans up after itself (delete what it created, e.g. in `afterEach` or a `finally`). The sandbox is shared, so use `buildBooking()` for unique names.
- Never rely on fixed booking IDs; use the ID returned when the test creates a booking.
- Check the status AND the body of every response.
- For `/auth`, always check the body (`token` present, or `reason: "Bad credentials"`): bad credentials return 200, so the status alone proves nothing.
- Test what the API docs say. Mark clear bugs with `test.fail()` and a comment linking to the entry in `docs/api-notes.md`, e.g.:
  ```ts
  // Known bug: see docs/api-notes.md#2-surprises-and-departures-from-rest-conventions
  test.fail();
  ```

## Performance
- Perf code lives in `perf/` (k6 in `perf/k6/`, page-load timings in `perf/page-load/` with `playwright.perf.config.ts`). Never put it in `tests/`, and never add it to CI or the main config. Run it with `npm run perf:api` and `npm run perf:pages`.
- Thresholds and budgets change only with a new baseline written in `docs/perf-notes.md`. Never change them to make a run pass. If a run fails at the same time as a sandbox reset, re-run it.

## Before finishing any change
- Run the tests: `npx playwright test`.
- Report the results honestly: passes, failures and anything skipped, with the failing output.
