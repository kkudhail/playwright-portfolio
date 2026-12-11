import type { Locator, Page } from '@playwright/test';
import { Header } from './components/Header';

export class InventoryPage {
  readonly page: Page;
  readonly header: Header;
  readonly title: Locator;
  readonly inventoryList: Locator;
  readonly inventoryItems: Locator;
  readonly sortDropdown: Locator;

  constructor(page: Page) {
    this.page = page;
    this.header = new Header(page);
    this.title = page.getByTestId('title');
    this.inventoryList = page.getByTestId('inventory-list');
    this.inventoryItems = page.getByTestId('inventory-item');
    this.sortDropdown = page.getByTestId('product-sort-container');
  }

  async goto() {
    await this.page.goto('/inventory.html');
  }

  /** The inventory item whose product name matches exactly. */
  item(productName: string): Locator {
    return this.inventoryItems.filter({
      has: this.page.getByTestId('inventory-item-name').getByText(productName, { exact: true }),
    });
  }

  async addToCart(productName: string) {
    // Button test ids are add-to-cart-<product-slug>.
    await this.item(productName).getByTestId(/^add-to-cart-/).click();
  }

  async removeFromCart(productName: string) {
    // Button test ids are remove-<product-slug>.
    await this.item(productName).getByTestId(/^remove-/).click();
  }

  async openProductDetails(productName: string) {
    await this.item(productName).getByTestId('inventory-item-name').click();
  }
}
