import type { Locator, Page } from '@playwright/test';

export class CartPage {
  readonly page: Page;
  readonly cartItems: Locator;
  readonly itemNames: Locator;
  readonly itemPrices: Locator;
  readonly itemQuantities: Locator;
  readonly continueShoppingButton: Locator;
  readonly checkoutButton: Locator;
  readonly cartBadge: Locator;

  constructor(page: Page) {
    this.page = page;
    this.cartItems = page.getByTestId('inventory-item');
    this.itemNames = page.getByTestId('inventory-item-name');
    this.itemPrices = page.getByTestId('inventory-item-price');
    this.itemQuantities = page.getByTestId('item-quantity');
    this.continueShoppingButton = page.getByTestId('continue-shopping');
    this.checkoutButton = page.getByTestId('checkout');
    // The badge is in the shared page header.
    this.cartBadge = page.getByTestId('shopping-cart-badge');
  }

  async goto() {
    await this.page.goto('/cart.html');
  }

  /** The cart item whose product name matches exactly. */
  item(productName: string): Locator {
    return this.cartItems.filter({
      has: this.page.getByTestId('inventory-item-name').getByText(productName, { exact: true }),
    });
  }

  /** Name, price and quantity locators for one cart item. */
  itemDetails(productName: string) {
    const item = this.item(productName);
    return {
      name: item.getByTestId('inventory-item-name'),
      price: item.getByTestId('inventory-item-price'),
      quantity: item.getByTestId('item-quantity'),
    };
  }

  async removeItem(productName: string) {
    // Button test ids are remove-<product-slug>.
    await this.item(productName).getByTestId(/^remove-/).click();
  }

  async continueShopping() {
    await this.continueShoppingButton.click();
  }

  async checkout() {
    await this.checkoutButton.click();
  }
}
