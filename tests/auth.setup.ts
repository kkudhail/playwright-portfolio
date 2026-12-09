import { test as setup, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { STANDARD_USER_AUTH } from './support/auth';

setup('log in as standard_user', async ({ page }) => {
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  // Public demo password, shown on the SauceDemo login page.
  await loginPage.login('standard_user', 'secret_sauce');

  // Only save the session once login has definitely succeeded.
  await expect(page).toHaveURL('/inventory.html');
  await expect(page.getByTestId('title')).toHaveText('Products');

  await page.context().storageState({ path: STANDARD_USER_AUTH });
});
