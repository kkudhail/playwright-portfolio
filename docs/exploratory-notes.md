# Exploratory testing notes: SauceDemo

- **Site:** https://www.saucedemo.com
- **Date:** 2026-12-08
- **User:** `standard_user` (public demo credentials shown on the login page)
- **Scope:** login, product list, sorting, product details, cart, checkout, logout
- **Method:** manual exploration with the Playwright MCP browser, then a manual review

> **Context:** SauceDemo is a practice site whose defects are put there on
> purpose. The bugs below are seeded defects on a demo site, not production
> issues. They are written up as real findings because finding and reporting
> them well is the point of the exercise.

## Priority and severity

- **P0:** core journey; a failure blocks login, browsing, the cart or buying.
  Automate first and run on every change.
- **P1:** important behaviour or likely user error. Automate next.
- **P2:** edge cases, cosmetic issues, or paths that need unusual input such as
  editing the URL.

Severity (how bad the result is) and priority (how soon to test or fix it) are
rated separately. A defect can be high severity but low priority when users
are unlikely to reach it.

## Findings

| # | Finding | Severity | Priority | Notes |
|---|---------|----------|----------|-------|
| 1 | A product that doesn't exist can be added to the cart | Medium | P2 | See review notes |
| 2 | Cart badge count disagrees with the cart contents | Medium | P2 | Caused by 1 |
| 3 | Checkout overview crashes to a blank page | High | P2 | Caused by 1; see review notes |
| 4 | An empty cart can be checked out | Medium | P1 | Reachable through the normal UI |
| 5 | Whitespace-only checkout details are accepted | Medium | P2 | |
| 6 | Sort choice resets after visiting a product's page | Low | P2 | UX |
| 7 | `unload` permissions-policy error on every page | Low | P2 | Console noise |

### 1. A product that doesn't exist can be added to the cart

**Steps:** log in, then open `/inventory-item.html?id=999`.

**Actual:** an "ITEM NOT FOUND" page (price shown as `$√-1`) still has an
**Add to cart** button. Clicking it stores the ID in the cart: localStorage
`cart-contents` becomes `[1,999]`.

**Expected:** an unknown ID can't be added to the cart.

### 2. The cart badge disagrees with the cart

With ID 999 in the cart, the badge shows **2** but the cart page lists only
**1** item.

### 3. The checkout overview crashes to a blank page

With ID 999 in the cart, `/checkout-step-two.html` renders nothing and logs:

```
TypeError: Cannot read properties of undefined (reading 'price')
```

Removing 999 from localStorage and reloading makes the page render normally,
which confirms the phantom item is the cause.

### 4. An empty cart can be checked out

Empty cart → Checkout → fill in details → Continue → Finish reaches
"Thank you for your order!".

### 5. Whitespace-only checkout details are accepted

First name, last name and postal code each set to spaces pass validation.

### 6. The sort choice resets

Choose Name (Z to A), open a product, then click "Back to products": the list
is back in A→Z order.

### 7. Console error on every page

`Permissions policy violation: unload is not allowed in this document.`
Tests that fail on console errors need to ignore this message.

### Behaved correctly

- **Login errors:** the right message for a missing username, a wrong
  password and `locked_out_user`.
- **Logged-out access:** opening a page directly, or pressing Back after
  logout, redirects to login with an error.
- **Sorting:** all four options order correctly. Two items both cost $15.99,
  so price-sort tests shouldn't depend on their relative order.
- **Totals:** $15.99 + $29.99 = $45.98, plus 8% tax ($3.68), comes to $49.66.
- **After an order:** the cart is cleared.

## Review notes

- **Bug 1:** reproduced manually with IDs like 999. It is a real validation
  gap, but **low priority, not P0**: it can only be reached by editing the URL,
  not through the normal UI.
- **Bug 3:** **high severity**, because the checkout page breaks completely.
  However, it can only be reached by the same URL editing as bug 1, so its
  priority is low as well.
- **Seeded defects:** all of these are seeded defects on a demo site (see
  Context above).

## Test ideas

### Login and authentication
- **P0:** valid login lands on the product list.
- **P0:** `locked_out_user` is blocked with the right message.
- **P0:** a wrong password shows an error and stays on the login page.
- **P0:** each logged-in page redirects to login when opened while logged out.
- **P1:** empty username, empty password and both empty each show a specific
  message.
- **P1:** logout ends the session, so Back doesn't get the user back in.
- **P2:** the error message can be dismissed.

### Burger menu
- **P1:** the menu opens and closes. Its items are All Items, About, Logout
  and Reset App State.
- **P1:** **Reset App State** empties the cart, removes the badge, and sets the
  product list's Remove buttons back to Add to cart *without a page reload*.
- **P1:** All Items goes back to the product list from the cart, checkout and
  details pages.
- **P2:** About goes to the Sauce Labs site. Assert only the link target so
  the test doesn't depend on a third-party page.

### Product list
- **P0:** all 6 products show a name, description, price and image.
- **P1:** each product's details on the list match its details page.
- **P1:** Add/Remove switches the button and updates the badge.
- **P2:** footer social links point to the expected URLs.

### Sorting
- **P1:** each of the 4 sort options orders correctly, checked against the
  data rather than a hard-coded list.
- **P1:** the default sort is Name (A to Z).
- **P2:** the sort choice survives visiting a product's page and returning
  (currently fails, bug 6).

### Product details
- **P0:** Add to cart on the details page updates the badge and the cart.
- **P1:** Back to products returns to the list with the cart unchanged.
- **P2:** an invalid ID shows "not found" and can't be added to the cart
  (currently fails, bug 1). Needs URL editing.

### Cart
- **P0:** added items appear with the right name, price and quantity.
- **P0:** Remove takes the item out and updates the badge.
- **P1:** the cart survives a page reload.
- **P1:** Continue Shopping goes back to the product list.
- **P2:** the badge count always equals the number of cart items (currently
  fails, bug 2, which is only reachable through bug 1).
- **P2:** an empty cart shows no badge.

### Checkout
- **P0:** full happy path: cart → your information → overview → Finish →
  confirmation.
- **P0:** item total, tax and total are correct for several baskets.
- **P0:** the cart is empty after the order completes.
- **P1:** each required field shows its own error when left empty.
- **P1:** Cancel on the information and overview pages goes to the right
  page.
- **P1:** checkout with an empty cart is blocked (currently fails, bug 4).
- **P2:** the overview never renders blank (currently fails, bug 3; high
  severity, but only reachable through bug 1).
- **P2:** whitespace-only details are rejected (currently fails, bug 5).
- **P2:** opening `/checkout-step-two.html` directly without filling in the
  information page.

### Other demo users
These users are built to misbehave. Their tests should assert that the
problem is detected, not that the user works.

- **P1, `problem_user`:** product images are correct and distinct; Add/Remove
  works for every product; sorting changes the order; every checkout field
  keeps what was typed and the form can be submitted.
- **P1, `performance_glitch_user`:** login and the main journeys complete
  without flaky failures. Use Playwright's auto-waiting rather than fixed
  sleeps, and record how long login takes so a slowdown shows up as a number,
  not a timeout.
- **P2, `error_user` and `visual_user`:** treat as known-fault variants
  (functional errors and visual changes, respectively).

### Mobile viewport
- **P1:** run the P0 happy path at a mobile viewport (for example Playwright's
  `devices['iPhone 13']` or `devices['Pixel 7']`). Check that the burger menu,
  cart icon, sort dropdown and checkout buttons are visible and usable without
  horizontal scrolling.
- **P2:** visually compare key pages at mobile width.

### Cross-cutting
- **P1:** no unexpected console errors on the main journeys (ignoring bug 7).
- **P2:** basic accessibility checks on each page.

## Notes for automation

- Use `data-test` attributes for locators. A loose text locator for
  "Sauce Labs Bolt T-Shirt" also matches that product's description.
- Start with the P0 happy path and the cart and badge tests.
- Mark tests that cover known bugs as expected failures (`test.fail()`) with
  the bug number, so they record the defect without blocking the build.

## Known limitations

- **Firefox does not run (2026-12-09).** The Firefox project is commented out
  in `playwright.config.ts` because Firefox fails to launch before any test
  starts: `browserType.launch: Failed to launch the browser process` with
  `Could not find profile folder.` (Playwright 1.65.2, Firefox build 1572,
  macOS). Chromium and WebKit run normally. It fails outside the sandbox too,
  and after a forced reinstall (`npx playwright install --force firefox`);
  cause unknown.
