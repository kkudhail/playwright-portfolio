# Playwright Portfolio

Playwright test automation built with AI-assisted coding: UI tests for [SauceDemo](https://www.saucedemo.com) and API tests for [Restful Booker](https://restful-booker.herokuapp.com).

[![Playwright Tests](https://github.com/kkudhail/playwright-portfolio/actions/workflows/playwright.yml/badge.svg)](https://github.com/kkudhail/playwright-portfolio/actions/workflows/playwright.yml)

## What's tested

### SauceDemo UI: 14 tests, run on Chromium and WebKit

**Login**: 4 tests

- Valid login (`standard_user`) lands on the products page
- `locked_out_user` is blocked with the correct error message
- A wrong password shows an error and stays on the login page
- Opening `/inventory.html` while logged out redirects to login with an error

**Product list**: 2 tests

- All 6 products show a name, description, price and image
- Adding a product changes its button to Remove and the cart badge shows 1

**Cart**: 3 tests

- A product added from the list appears in the cart with the same name and price, quantity 1
- Removing the item empties the cart and removes the badge
- Adding a product from its details page updates the badge, and it appears in the cart

**Checkout**: 5 tests

- Happy path: a product can be ordered from the cart to the confirmation page
- Totals (item total, tax and total) are correct for baskets of one and three items
- After the order completes, the cart badge is gone and the cart is empty
- Known bug: checkout should be blocked when the cart is empty

Test priorities come from the [exploratory testing notes](docs/exploratory-notes.md), which also record the bugs found on SauceDemo.

### Restful Booker API: 13 tests, run once with no browser

**P0**: 8 tests

- Health check, and getting an auth token
- Create, get, search by name, full update (PUT), partial update (PATCH) and delete a booking

**Negative**: 4 tests, plus 1 known-bug test

- Bad credentials return no token (checked in the body, because the status is still 200)
- PUT and PATCH without auth return 403 and leave the booking unchanged
- DELETE with an invalid token returns 403 and the booking still exists
- Getting a deleted booking returns 404
- Known bug: creating a booking with a required field missing should return 400

Each API test creates its own bookings and deletes them afterwards, even if the test fails. The [API notes](docs/api-notes.md) record each endpoint's actual status codes and where the API departs from REST conventions.

### Known bugs

Two tests check the correct behaviour for a known bug and are marked `test.fail()`, so they pass while the bug exists and flag it when it's fixed:

- **SauceDemo:** an empty cart can be checked out. See [exploratory notes, finding 4](docs/exploratory-notes.md#4-an-empty-cart-can-be-checked-out).
- **Restful Booker:** a booking with a required field missing returns 500 instead of 400. See [API notes, section 2](docs/api-notes.md#2-surprises-and-departures-from-rest-conventions).

## Performance checks

These run by hand only. They're kept out of `npx playwright test` and CI. The plan, the baselines and the findings are in [docs/perf-notes.md](docs/perf-notes.md).

**What's measured**

- **Restful Booker load test (k6):** 10 virtual users for 1 minute. Each one creates, reads, searches for, updates and deletes a booking. Thresholds: p95 under 500 ms overall and for each endpoint, under 1% failed requests, over 99% checks passed. The load is capped at 10 requests per second, every booking is deleted, and the run stops early if errors pass 10%.
- **SauceDemo page-load timings (Playwright, Chromium):** 7 pages, each loaded 10 times in a fresh browser context and timed with the browser's Navigation Timing API. Two more rows time logging in (from the click until the products page shows) for `standard_user` and `performance_glitch_user`. The report gives the median and the worst run for each row, slowest first, and flags rows that are SLOW (median over the 1000 ms budget) or UNSTABLE.

**How to run**

```bash
# k6 load test (needs k6: brew install k6). Start it just after the
# sandbox's ~10-minute reset; see docs/perf-notes.md.
npm run perf:api

# Page-load timings: table in perf/results/page-load.md, and in the
# HTML report at perf/results/html-report
npm run perf:pages
```

**Latest results (2026-12-15)**

- **k6, 10 VUs:** passed every threshold. p95 132 ms overall and 111–144 ms per endpoint, 0% errors, 100% checks, 612 requests. An earlier run failed because the sandbox reset partway through. Re-running after a reset, rather than raising the threshold, is now a rule.
- **Page loads:** 208–302 ms median full load, none flagged. One round only, not yet a baseline.
- **`performance_glitch_user`:** a fixed delay of about 5.1 s before the products page appears, flagged SLOW in the login-action row. Navigation Timing can't see it: the page's load event fires at about 210 ms, and the page is drawn about 5 s later.

## Tech stack

- [Playwright Test](https://playwright.dev) with TypeScript
- Page object model
- GitHub Actions for CI on every push and pull request to `main`

## Project structure

```
tests/                  SauceDemo UI test specs
tests/api/              Restful Booker API test specs
tests/support/          Shared helpers: saved login, money maths, booking API helpers
pages/                  Page objects for SauceDemo
perf/k6/                k6 load test for Restful Booker
perf/page-load/         SauceDemo page-load timings (own config: playwright.perf.config.ts)
docs/                   Exploratory testing notes and bug findings
docs/api-notes.md       Restful Booker endpoints, status codes and API test plan
docs/perf-notes.md      Performance plan, baselines, thresholds and findings
CLAUDE.md               Rules for writing tests in this repo (used by Claude Code)
.github/                CI workflow and pull request checklist
```

## Running locally

Requires Git and Node.js (LTS).

```bash
# Get the code and move into the project folder
git clone https://github.com/kkudhail/playwright-portfolio.git
cd playwright-portfolio

# Install dependencies
npm ci

# Install the browsers Playwright uses
npx playwright install

# Run all the tests
npx playwright test

# Run only the API tests
npx playwright test --project=api

# Open the HTML report
npx playwright show-report
```

## How I work with AI

Claude Code writes the code, following the rules in [CLAUDE.md](CLAUDE.md): `data-test` locators, no fixed waits, meaningful assertions, and independent tests. I set those standards and review every change against a [pull request checklist](.github/pull_request_template.md). I also check that tests fail when they should, for example by breaking an expected value and confirming the test catches it. Every change is merged through a pull request with CI.

## Known limitations

- **Firefox is disabled.** It fails to launch on my development machine, so the Firefox project is commented out in `playwright.config.ts` and doesn't run in CI either. Details are in [docs/exploratory-notes.md](docs/exploratory-notes.md#known-limitations).
