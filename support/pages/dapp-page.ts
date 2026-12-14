import { expect, type Locator, type Page } from '@playwright/test';

/** Page object for the sample vault dapp. */
export class DappPage {
  readonly connectButton: Locator;
  readonly walletList: Locator;
  readonly walletOptions: Locator;
  readonly walletName: Locator;
  readonly accountAddress: Locator;
  readonly networkId: Locator;
  readonly wrongNetworkBanner: Locator;
  readonly switchNetworkButton: Locator;
  readonly tokenBalance: Locator;
  readonly allowance: Locator;
  readonly vaultBalance: Locator;
  readonly actions: Locator;
  readonly amountInput: Locator;
  readonly approveButton: Locator;
  readonly depositButton: Locator;
  readonly withdrawButton: Locator;
  readonly status: Locator;

  constructor(readonly page: Page) {
    this.connectButton = page.getByTestId('connect-button');
    this.walletList = page.getByTestId('wallet-list');
    this.walletOptions = page.getByTestId('wallet-option');
    this.walletName = page.getByTestId('wallet-name');
    this.accountAddress = page.getByTestId('account-address');
    this.networkId = page.getByTestId('network-id');
    this.wrongNetworkBanner = page.getByTestId('wrong-network-banner');
    this.switchNetworkButton = page.getByTestId('switch-network-button');
    this.tokenBalance = page.getByTestId('token-balance');
    this.allowance = page.getByTestId('allowance');
    this.vaultBalance = page.getByTestId('vault-balance');
    this.actions = page.getByTestId('actions');
    this.amountInput = page.getByTestId('amount-input');
    this.approveButton = page.getByTestId('approve-button');
    this.depositButton = page.getByTestId('deposit-button');
    this.withdrawButton = page.getByTestId('withdraw-button');
    this.status = page.getByTestId('status');
  }

  /** Opens the dapp. The address is only needed in a browser that was not given a base address. */
  async goto(url = '/') {
    await this.page.goto(url);
  }

  /** Connects and waits until the balances have loaded. */
  async connect() {
    await this.connectButton.click();
    await expect(this.status).toHaveText('Connected');
    await expect(this.tokenBalance).not.toHaveText('-');
  }

  /** With several wallets in the browser: opens the list, picks one and waits for its balances. */
  async connectWith(walletName: string) {
    await this.connectButton.click();
    await this.walletOptions.filter({ hasText: walletName }).click();
    await expect(this.status).toHaveText('Connected');
    await expect(this.walletName).toHaveText(walletName);
    await expect(this.tokenBalance).not.toHaveText('-');
  }

  async approve(amount: string) {
    await this.amountInput.fill(amount);
    await this.approveButton.click();
  }

  async deposit(amount: string) {
    await this.amountInput.fill(amount);
    await this.depositButton.click();
  }

  async withdraw(amount: string) {
    await this.amountInput.fill(amount);
    await this.withdrawButton.click();
  }
}
