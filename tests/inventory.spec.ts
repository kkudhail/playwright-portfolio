import { test, expect } from '@playwright/test';
import { InventoryPage } from '../pages/InventoryPage';

// These tests use the saved standard_user session (see tests/auth.setup.ts),
// so they start logged in with an empty cart.
test.describe('Product list', () => {
  let inventoryPage: InventoryPage;

  test.beforeEach(async ({ page }) => {
    inventoryPage = new InventoryPage(page);
    await inventoryPage.goto();
    await expect(inventoryPage.title).toHaveText('Products');
  });

  test('all 6 products show a name, description, price and image', async () => {
    await expect(inventoryPage.inventoryItems).toHaveCount(6);

    for (const item of await inventoryPage.inventoryItems.all()) {
      const name = item.getByTestId('inventory-item-name');
      await expect(name).toHaveText(/\S/);
      await expect(item.getByTestId('inventory-item-desc')).toHaveText(/\S/);
      await expect(item.getByTestId('inventory-item-price')).toHaveText(/^\$\d+\.\d{2}$/);

      const image = item.getByRole('img');
      await expect(image).toBeVisible();
      await expect(image).toHaveAttribute('alt', (await name.innerText()).trim());
      // A broken image has no natural width once loading has finished.
      await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
        .toBeGreaterThan(0);
    }
  });

  test('adding a product changes its button to Remove and the badge shows 1', async () => {
    const product = 'Sauce Labs Backpack';
    // The image and title links also have role="button", so match the button's
    // test id, which is add-to-cart-<slug> and becomes remove-<slug>.
    const button = inventoryPage.item(product).getByTestId(/^(add-to-cart|remove)-/);

    await expect(button).toHaveText('Add to cart');
    await expect(inventoryPage.header.cartBadge).toBeHidden();

    await inventoryPage.addToCart(product);

    await expect(button).toHaveText('Remove');
    await expect(inventoryPage.header.cartBadge).toHaveText('1');
  });
});
