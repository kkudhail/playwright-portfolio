# Playwright Portfolio

Playwright UI and API test automation for [SauceDemo](https://www.saucedemo.com), built with AI-assisted coding.

[![Playwright Tests](https://github.com/kkudhail/playwright-portfolio/actions/workflows/playwright.yml/badge.svg)](https://github.com/kkudhail/playwright-portfolio/actions/workflows/playwright.yml)

## What's tested

**Login (P0)**: 4 tests, run on Chromium and WebKit:

- Valid login (`standard_user`) lands on the products page
- `locked_out_user` is blocked with the correct error message
- A wrong password shows an error and stays on the login page
- Opening `/inventory.html` while logged out redirects to login with an error

**Planned next**

- Product list and sorting
- Cart
- Checkout
- API tests against [Restful Booker](https://restful-booker.herokuapp.com)

Test priorities come from the [exploratory testing notes](docs/exploratory-notes.md), which also record the bugs found on SauceDemo.

## Tech stack

- [Playwright Test](https://playwright.dev) with TypeScript
- Page object model
- GitHub Actions for CI on every push and pull request to `main`

## Project structure

```
tests/      Test specs
pages/      Page objects
docs/       Exploratory testing notes and bug findings
CLAUDE.md   Rules for writing tests in this repo (used by Claude Code)
.github/    CI workflow and pull request checklist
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

# Run the tests
npx playwright test

# Open the HTML report
npx playwright show-report
```

## How I work with AI

Claude Code writes the code, following the rules in [CLAUDE.md](CLAUDE.md): `data-test` locators, no fixed waits, meaningful assertions, and independent tests. I set those standards and review every change against a [pull request checklist](.github/pull_request_template.md). I also check that tests fail when they should, for example by breaking an expected value and confirming the test catches it. Every change is merged through a pull request with CI.

## Known limitations

- **Firefox is disabled.** It fails to launch on my development machine, so the Firefox project is commented out in `playwright.config.ts` and doesn't run in CI either. Details are in [docs/exploratory-notes.md](docs/exploratory-notes.md#known-limitations).
