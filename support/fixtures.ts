import { test as base } from '@playwright/test';
import { user } from './accounts';
import { startChain, type LocalChain } from './chain';
import type { LocalAccount } from 'viem';
import { MockWallet, type MockWalletOptions } from './mock-wallet';
import { DappPage } from './pages/dapp-page';

const BASE_PORT = Number(process.env.CHAIN_BASE_PORT ?? 18545);

type TestFixtures = {
  /** The mock wallet in this test's page, holding the user's account. */
  wallet: MockWallet;
  /** The sample dapp, already open, with the wallet in place but not yet connected. */
  dapp: DappPage;
  /**
   * Puts another mock wallet in the page, for tests about which wallets the dapp finds.
   * Call it before opening the page. Such a test opens the page itself and does not use
   * the `wallet` and `dapp` fixtures above.
   */
  addWallet: (account: LocalAccount, options: MockWalletOptions) => Promise<MockWallet>;
  /** Puts the chain back to its starting state before the test. */
  cleanChain: void;
};

type WorkerFixtures = {
  /** This worker's private chain. It is put back to its starting state before every test. */
  chain: LocalChain;
};

export const test = base.extend<TestFixtures, WorkerFixtures>({
  chain: [
    async ({}, use, workerInfo) => {
      const chain = await startChain(BASE_PORT + workerInfo.parallelIndex);
      await use(chain);
      await chain.stop();
    },
    { scope: 'worker' },
  ],

  // Runs for every test, including ones that never open the page.
  cleanChain: [
    async ({ chain }, use) => {
      await chain.reset();
      await use();
    },
    { auto: true },
  ],

  wallet: async ({ page, chain, cleanChain: _clean }, use) => {
    const wallet = new MockWallet(page, chain.rpcUrl, user);
    await wallet.install();
    await use(wallet);
  },

  dapp: async ({ page, wallet: _wallet }, use) => {
    const dapp = new DappPage(page);
    await dapp.goto();
    await use(dapp);
  },

  addWallet: async ({ page, chain, cleanChain: _clean }, use) => {
    await use(async (account, options) => {
      const wallet = new MockWallet(page, chain.rpcUrl, account, options);
      await wallet.install();
      return wallet;
    });
  },
});

export { expect } from '@playwright/test';
export { secondUser, user } from './accounts';
export { DappPage } from './pages/dapp-page';
export { STARTING_TOKENS } from './chain';
