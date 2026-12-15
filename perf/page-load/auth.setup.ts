import fs from 'fs';
import { test as setup, expect } from '@playwright/test';
import { LoginPage } from '../../pages/LoginPage';
import { ROWS_DIR, authFile } from './timing';

// Setup for the perf run only (playwright.perf.config.ts). It doesn't share
// anything with the main suite's tests/auth.setup.ts.
//
// Sauce Demo's session-username cookie expires 10 minutes after login, so
// these saved logins only last for one perf run. That's why they're made
// fresh at the start of every run.

const USERS = ['standard_user', 'performance_glitch_user'] as const;

setup('start a clean perf run', async () => {
  // Rows from an earlier run must not end up in this run's table.
  fs.rmSync(ROWS_DIR, { recursive: true, force: true });
  expect(fs.existsSync(ROWS_DIR), 'old rows removed').toBe(false);
});

for (const user of USERS) {
  setup(`log in as ${user}`, async ({ page }) => {
    // performance_glitch_user's products page takes about 5.2 s to draw (on
    // purpose): longer than the default 5 s wait. Only that user gets 30 s.
    const titleTimeout = user === 'performance_glitch_user' ? 30_000 : undefined;
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    // Public demo password, shown on the SauceDemo login page.
    await loginPage.login(user, 'secret_sauce');

    // Only save the session once login has definitely succeeded.
    await expect(page).toHaveURL('/inventory.html');
    await expect(page.getByTestId('title')).toHaveText('Products', { timeout: titleTimeout });

    await page.context().storageState({ path: authFile(user) });
  });
}
