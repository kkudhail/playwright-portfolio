import type { Locator, Page } from '@playwright/test';

/** The header shared by every page after login. */
export class Header {
  readonly page: Page;
  readonly cartLink: Locator;
  /** Shown only when the cart has at least one item. */
  readonly cartBadge: Locator;

  constructor(page: Page) {
    this.page = page;
    this.cartLink = page.getByTestId('shopping-cart-link');
    this.cartBadge = page.getByTestId('shopping-cart-badge');
  }

  async openCart() {
    await this.cartLink.click();
  }
}
