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

### Planned next

- k6 performance check
- Page-load timings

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
docs/                   Exploratory testing notes and bug findings
docs/api-notes.md       Restful Booker endpoints, status codes and API test plan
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
