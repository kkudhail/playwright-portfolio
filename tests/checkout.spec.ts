import { test, expect, type Page } from '@playwright/test';
import { CartPage } from '../pages/CartPage';
import { CheckoutCompletePage } from '../pages/CheckoutCompletePage';
import { CheckoutInfoPage } from '../pages/CheckoutInfoPage';
import { CheckoutOverviewPage } from '../pages/CheckoutOverviewPage';
import { InventoryPage } from '../pages/InventoryPage';
import { taxInPence, toPence } from './support/money';

const TAX_RATE_PERCENT = 8;

/**
 * Adds the products from the list, then goes cart → checkout → your information
 * → overview. Checks each step loads so a failure points at the step that broke.
 */
async function goToOverviewWith(page: Page, products: string[]): Promise<CheckoutOverviewPage> {
  const inventoryPage = new InventoryPage(page);
  const cartPage = new CartPage(page);
  const infoPage = new CheckoutInfoPage(page);

  for (const product of products) {
    await inventoryPage.addToCart(product);
  }
  await expect(inventoryPage.header.cartBadge).toHaveText(String(products.length));

  await inventoryPage.header.openCart();
  await expect(page).toHaveURL('/cart.html');
  await expect(cartPage.cartItems).toHaveCount(products.length);

  await cartPage.checkout();
  await expect(page).toHaveURL('/checkout-step-one.html');

  await infoPage.fillDetails('Test', 'User', 'SW1A 1AA');
  await infoPage.continue();
  await expect(page).toHaveURL('/checkout-step-two.html');

  return new CheckoutOverviewPage(page);
}

// These tests use the saved standard_user session (see tests/auth.setup.ts),
// so they start logged in with an empty cart.
test.describe('Checkout', () => {
  test.beforeEach(async ({ page }) => {
    const inventoryPage = new InventoryPage(page);
    await inventoryPage.goto();
    await expect(inventoryPage.title).toHaveText('Products');
  });

  test('happy path: a product can be ordered from the cart to the confirmation page', async ({ page }) => {
    const product = 'Sauce Labs Backpack';
    const listPrice = await new InventoryPage(page).item(product).getByTestId('inventory-item-price').innerText();

    const overviewPage = await goToOverviewWith(page, [product]);

    await expect(overviewPage.items).toHaveCount(1);
    const overviewItem = overviewPage.item(product);
    await expect(overviewItem.getByTestId('inventory-item-name')).toHaveText(product);
    await expect(overviewItem.getByTestId('inventory-item-price')).toHaveText(listPrice);
    await expect(overviewItem.getByTestId('item-quantity')).toHaveText('1');

    await overviewPage.finish();

    const completePage = new CheckoutCompletePage(page);
    await expect(page).toHaveURL('/checkout-complete.html');
    await expect(completePage.completeHeader).toHaveText('Thank you for your order!');
  });

  const baskets = [
    { name: 'one item', products: ['Sauce Labs Backpack'] },
    {
      name: 'three items',
      products: ['Sauce Labs Bike Light', 'Sauce Labs Bolt T-Shirt', 'Sauce Labs Fleece Jacket'],
    },
  ];

  for (const basket of baskets) {
    test(`totals are correct for a basket with ${basket.name}`, async ({ page }) => {
      const overviewPage = await goToOverviewWith(page, basket.products);

      // Every product is listed once, so the item total is the sum of the prices shown.
      await expect(overviewPage.items).toHaveCount(basket.products.length);
      for (const product of basket.products) {
        await expect(overviewPage.item(product).getByTestId('item-quantity')).toHaveText('1');
      }
      // Wait for the summary to render before reading the values once.
      await expect(overviewPage.total).toBeVisible();

      const pricesPence = (await overviewPage.itemPrices.allInnerTexts()).map(toPence);
      expect(pricesPence).toHaveLength(basket.products.length);
      const expectedItemTotal = pricesPence.reduce((sum, price) => sum + price, 0);

      const itemTotal = toPence(await overviewPage.itemTotal.innerText());
      const tax = toPence(await overviewPage.tax.innerText());
      const total = toPence(await overviewPage.total.innerText());

      expect(itemTotal, 'item total = sum of item prices (pence)').toBe(expectedItemTotal);
      expect(tax, `tax = ${TAX_RATE_PERCENT}% of item total, to the penny`).toBe(
        taxInPence(itemTotal, TAX_RATE_PERCENT),
      );
      expect(total, 'total = item total + tax (pence)').toBe(itemTotal + tax);
    });
  }

  test('after the order completes, the cart badge is gone and the cart is empty', async ({ page }) => {
    const product = 'Sauce Labs Onesie';

    const overviewPage = await goToOverviewWith(page, [product]);
    await expect(overviewPage.item(product)).toBeVisible();
    await overviewPage.finish();

    const completePage = new CheckoutCompletePage(page);
    await expect(page).toHaveURL('/checkout-complete.html');
    await expect(completePage.completeHeader).toHaveText('Thank you for your order!');

    const cartPage = new CartPage(page);
    await expect(cartPage.header.cartBadge).toBeHidden();

    await cartPage.header.openCart();
    await expect(page).toHaveURL('/cart.html');
    await expect(cartPage.checkoutButton).toBeVisible();
    await expect(cartPage.cartItems).toHaveCount(0);
    await expect(cartPage.header.cartBadge).toBeHidden();

    // The cart is stored in the browser, so check it stays empty after a reload.
    await page.reload();
    await expect(cartPage.checkoutButton).toBeVisible();
    await expect(cartPage.cartItems).toHaveCount(0);
    await expect(cartPage.header.cartBadge).toBeHidden();
  });

  test('checkout is blocked when the cart is empty', async ({ page }) => {
    // Known bug 4: an empty cart can be checked out.
    // See docs/exploratory-notes.md#4-an-empty-cart-can-be-checked-out
    test.fail();

    const cartPage = new CartPage(page);
    const infoPage = new CheckoutInfoPage(page);

    await cartPage.header.openCart();
    await expect(page).toHaveURL('/cart.html');
    await expect(cartPage.cartItems).toHaveCount(0);
    await expect(cartPage.header.cartBadge).toBeHidden();

    await cartPage.checkout();

    // Correct behaviour: checkout doesn't start, so we stay on the cart.
    await expect(page).toHaveURL('/cart.html');
    await expect(infoPage.firstNameInput).toBeHidden();
  });
});
