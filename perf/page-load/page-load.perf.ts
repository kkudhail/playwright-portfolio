import fs from 'fs';
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { LoginPage } from '../../pages/LoginPage';
import {
  RUNS_PER_ROW,
  authFile,
  median,
  readNavigationTiming,
  runMeta,
  worst,
  writeRow,
  type NavTiming,
  type RowResult,
} from './timing';

// Sauce Demo page-load timings: docs/perf-notes.md section 3.
// Runs only with playwright.perf.config.ts (npm run perf:pages), never in
// the main suite or CI.
//
// Each run opens the page with page.goto() in a fresh browser context, so it
// starts with a cold cache, and the document is really loaded. Clicking
// between pages wouldn't do that: Sauce Demo is a single-page app, so in-app
// navigation creates no new Navigation Timing entry.

type StorageState = Exclude<Parameters<Browser['newContext']>[0], undefined>['storageState'];

interface PageRow {
  row: string;
  url: string;
  /** null = logged out (no saved session). */
  user: 'standard_user' | 'performance_glitch_user' | null;
  /** Put one real product (Sauce Labs Backpack, id 4) in the cart first. */
  cartItem?: boolean;
  /** Web-first assertion that the page has actually rendered. */
  loaded: (page: Page) => Promise<void>;
}

const PAGE_ROWS: PageRow[] = [
  {
    row: 'Login',
    url: '/',
    user: null,
    loaded: (page) => expect(page.getByTestId('login-button')).toBeVisible(),
  },
  {
    row: 'Inventory',
    url: '/inventory.html',
    user: 'standard_user',
    loaded: (page) => expect(page.getByTestId('title')).toHaveText('Products'),
  },
  {
    row: 'Product details',
    url: '/inventory-item.html?id=4',
    user: 'standard_user',
    loaded: (page) => expect(page.getByTestId('inventory-item-name')).toHaveText('Sauce Labs Backpack'),
  },
  {
    row: 'Cart',
    url: '/cart.html',
    user: 'standard_user',
    cartItem: true,
    loaded: (page) => expect(page.getByTestId('inventory-item')).toHaveCount(1),
  },
  {
    row: 'Checkout: your information',
    url: '/checkout-step-one.html',
    user: 'standard_user',
    loaded: (page) => expect(page.getByTestId('firstName')).toBeVisible(),
  },
  {
    row: 'Checkout: overview',
    url: '/checkout-step-two.html',
    user: 'standard_user',
    cartItem: true,
    loaded: (page) => expect(page.getByTestId('total-label')).toContainText('Total: $'),
  },
  {
    row: 'Checkout: complete',
    url: '/checkout-complete.html',
    user: 'standard_user',
    loaded: (page) => expect(page.getByTestId('complete-header')).toHaveText('Thank you for your order!'),
  },
  {
    // Checks the flags work: this user is meant to be slow (section 4).
    // Its Navigation Timing load is normal (~210 ms, 2026-12-15), but the
    // products page is only drawn about 5.2 s after navigation starts. That
    // delay is after the load event, so this row's headline can't show it,
    // and it's the same delay the login-action row measures. The title needs
    // more than the default 5 s wait, so this row gets 30 s.
    row: 'Inventory (glitch user)',
    url: '/inventory.html',
    user: 'performance_glitch_user',
    loaded: (page) => expect(page.getByTestId('title')).toHaveText('Products', { timeout: 30_000 }),
  },
];

/** The saved login for a user, with one product in the cart if asked. */
function storageStateFor(user: PageRow['user'], cartItem = false): StorageState {
  if (user === null) return undefined;
  const state = JSON.parse(fs.readFileSync(authFile(user), 'utf8'));
  if (cartItem) {
    const origin = 'https://www.saucedemo.com';
    let entry = state.origins.find((o: { origin: string }) => o.origin === origin);
    if (!entry) {
      entry = { origin, localStorage: [] };
      state.origins.push(entry);
    }
    entry.localStorage.push({ name: 'cart-contents', value: '[4]' });
  }
  return state;
}

async function newContext(browser: Browser, storageState?: StorageState): Promise<BrowserContext> {
  // Contexts made from the browser fixture don't pick up `use` options, so pass baseURL.
  return browser.newContext({ baseURL: test.info().project.use.baseURL, storageState });
}

async function saveRow(result: RowResult): Promise<void> {
  const file = writeRow(result);
  await test.info().attach(`${result.row} (runs).json`, { path: file, contentType: 'application/json' });
  const w = worst(result.headlineMs);
  console.log(
    `${result.row} [${result.user}]: median ${Math.round(median(result.headlineMs))} ms, worst ${Math.round(w.value)} ms (run ${w.run})`,
  );
}

test.describe('Page-load timings', () => {
  for (const pageRow of PAGE_ROWS) {
    test(`${pageRow.row}: ${pageRow.url}`, async ({ browser, browserName }) => {
      const storageState = storageStateFor(pageRow.user, pageRow.cartItem);
      const navigation: NavTiming[] = [];

      for (let run = 1; run <= RUNS_PER_ROW; run++) {
        const context = await newContext(browser, storageState);
        try {
          const page = await context.newPage();
          await page.goto(pageRow.url);
          // A logged-out redirect or blank page must not be timed as a fast load.
          await expect(page, `run ${run}: still on ${pageRow.url}`).toHaveURL(pageRow.url);
          await pageRow.loaded(page);
          navigation.push(await readNavigationTiming(page));
        } finally {
          await context.close();
        }
      }

      expect(navigation, 'one timing per run').toHaveLength(RUNS_PER_ROW);
      await saveRow({
        row: pageRow.row,
        kind: 'page-load',
        user: pageRow.user ?? 'logged out',
        url: pageRow.url,
        headlineMs: navigation.map((n) => n.load),
        navigation,
        meta: runMeta(browserName, browser.version()),
      });
    });
  }
});

test.describe('Login action timings', () => {
  // Not a page load: logging in changes the page inside the app, so there's
  // no navigation entry. Timed with a wall-clock timer from the click until
  // the products title shows. See docs/perf-notes.md section 3.
  for (const user of ['standard_user', 'performance_glitch_user'] as const) {
    test(`Login action: ${user}`, async ({ browser, browserName }) => {
      const timesMs: number[] = [];

      for (let run = 1; run <= RUNS_PER_ROW; run++) {
        const context = await newContext(browser);
        try {
          const page = await context.newPage();
          const loginPage = new LoginPage(page);
          await loginPage.goto();
          await loginPage.usernameInput.fill(user);
          // Public demo password, shown on the SauceDemo login page.
          await loginPage.passwordInput.fill('secret_sauce');
          const productsTitle = page.getByTestId('title').filter({ hasText: 'Products' });

          // Only the click and the wait for the title are timed. waitFor()
          // reacts as soon as the element appears; an expect() retries on
          // intervals of up to 1 s, which would blur the timing.
          // The glitch user's products page takes ~5.2 s to draw, so it gets
          // 30 s. Everyone else gets the same 5 s as an expect().
          const titleTimeout = user === 'performance_glitch_user' ? 30_000 : 5_000;
          const start = performance.now();
          await loginPage.loginButton.click();
          await productsTitle.waitFor({ state: 'visible', timeout: titleTimeout });
          timesMs.push(performance.now() - start);

          await expect(page, `run ${run}: login lands on the products page`).toHaveURL('/inventory.html');
          await expect(page.getByTestId('title')).toHaveText('Products');
        } finally {
          await context.close();
        }
      }

      expect(timesMs, 'one timing per run').toHaveLength(RUNS_PER_ROW);
      for (const t of timesMs) expect(t, 'a positive login time').toBeGreaterThan(0);
      await saveRow({
        row: 'Login action',
        kind: 'login-action',
        user,
        url: '/ → /inventory.html',
        headlineMs: timesMs,
        meta: runMeta(browserName, browser.version()),
      });
    });
  }
});
