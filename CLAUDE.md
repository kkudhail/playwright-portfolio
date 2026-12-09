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

## Before finishing any change
- Run the tests: `npx playwright test`.
- Report the results honestly: passes, failures and anything skipped, with the failing output.
