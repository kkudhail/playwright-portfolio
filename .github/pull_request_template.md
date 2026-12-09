## Summary

<!-- What changed and why. -->

## Review checklist

- [ ] Locators use `data-test` (`getByTestId`) or `getByRole`; no long CSS or XPath chains
- [ ] No `waitForTimeout` or fixed sleeps; waits rely on auto-waiting and web-first assertions
- [ ] Every test has meaningful `expect()` assertions; none were weakened or deleted to make a test pass
- [ ] New or changed tests were checked to fail when they should (e.g. by breaking an expected value)
- [ ] Tests are independent and pass in any order
- [ ] Known bugs are marked with `test.fail()` and a comment linking to `docs/exploratory-notes.md`
- [ ] Page objects live in `pages/`, tests in `tests/`
- [ ] `npx playwright test` was run locally and the results are reported below

## Test results

<!-- Paste the summary line (e.g. "8 passed") and any failures. -->
