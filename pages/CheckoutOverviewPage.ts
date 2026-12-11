import type { Locator, Page } from '@playwright/test';

/** Checkout step two: /checkout-step-two.html */
export class CheckoutOverviewPage {
  readonly page: Page;
  readonly items: Locator;
  /** The price of each item listed, e.g. "$29.99". */
  readonly itemPrices: Locator;
  /** Text is "Item total: $<amount>". */
  readonly itemTotal: Locator;
  /** Text is "Tax: $<amount>". */
  readonly tax: Locator;
  /** Text is "Total: $<amount>". */
  readonly total: Locator;
  readonly finishButton: Locator;
  readonly cancelButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.items = page.getByTestId('inventory-item');
    this.itemPrices = this.items.getByTestId('inventory-item-price');
    this.itemTotal = page.getByTestId('subtotal-label');
    this.tax = page.getByTestId('tax-label');
    this.total = page.getByTestId('total-label');
    this.finishButton = page.getByTestId('finish');
    this.cancelButton = page.getByTestId('cancel');
  }

  /** The overview item whose product name matches exactly. */
  item(productName: string): Locator {
    return this.items.filter({
      has: this.page.getByTestId('inventory-item-name').getByText(productName, { exact: true }),
    });
  }

  async finish() {
    await this.finishButton.click();
  }

  async cancel() {
    await this.cancelButton.click();
  }
}
