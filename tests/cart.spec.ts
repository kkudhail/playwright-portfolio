import { test, expect } from '@playwright/test';
import { CartPage } from '../pages/CartPage';
import { InventoryPage } from '../pages/InventoryPage';

// These tests use the saved standard_user session (see tests/auth.setup.ts),
// so they start logged in with an empty cart.
test.describe('Cart', () => {
  let inventoryPage: InventoryPage;
  let cartPage: CartPage;

  test.beforeEach(async ({ page }) => {
    inventoryPage = new InventoryPage(page);
    cartPage = new CartPage(page);
    await inventoryPage.goto();
    await expect(inventoryPage.title).toHaveText('Products');
  });

  test('a product added from the list appears in the cart with the same name and price, quantity 1', async ({
    page,
  }) => {
    const product = 'Sauce Labs Bolt T-Shirt';
    const listPrice = await inventoryPage.item(product).getByTestId('inventory-item-price').innerText();

    await inventoryPage.addToCart(product);
    await inventoryPage.header.openCart();

    await expect(page).toHaveURL('/cart.html');
    await expect(cartPage.cartItems).toHaveCount(1);
    const details = cartPage.itemDetails(product);
    await expect(details.name).toHaveText(product);
    await expect(details.price).toHaveText(listPrice);
    await expect(details.quantity).toHaveText('1');
  });

  test('removing the item in the cart empties the cart and removes the badge', async ({ page }) => {
    const product = 'Sauce Labs Bike Light';

    await inventoryPage.addToCart(product);
    await inventoryPage.header.openCart();
    await expect(page).toHaveURL('/cart.html');
    await expect(cartPage.item(product)).toBeVisible();
    await expect(cartPage.header.cartBadge).toHaveText('1');

    await cartPage.removeItem(product);

    await expect(cartPage.cartItems).toHaveCount(0);
    await expect(cartPage.header.cartBadge).toBeHidden();
  });

  test('adding a product from its details page updates the badge and it appears in the cart', async ({
    page,
  }) => {
    const product = 'Sauce Labs Fleece Jacket';

    await inventoryPage.openProductDetails(product);
    await expect(page).toHaveURL(/\/inventory-item\.html\?id=\d+$/);
    // The URL changes before the details view renders; wait for a details-only element.
    await expect(page.getByTestId('back-to-products')).toBeVisible();
    await expect(page.getByTestId('inventory-item-name')).toHaveText(product);
    const detailsPrice = await page.getByTestId('inventory-item-price').innerText();
    await expect(inventoryPage.header.cartBadge).toBeHidden();

    await page.getByTestId('add-to-cart').click();

    await expect(page.getByTestId('remove')).toHaveText('Remove');
    await expect(inventoryPage.header.cartBadge).toHaveText('1');

    await inventoryPage.header.openCart();

    await expect(page).toHaveURL('/cart.html');
    await expect(cartPage.cartItems).toHaveCount(1);
    const details = cartPage.itemDetails(product);
    await expect(details.name).toHaveText(product);
    await expect(details.price).toHaveText(detailsPrice);
    await expect(details.quantity).toHaveText('1');
  });
});
