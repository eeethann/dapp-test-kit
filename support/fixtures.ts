import { test as base } from '@playwright/test';
import { user } from './accounts';
import { startChain, type LocalChain } from './chain';
import { MockWallet } from './mock-wallet';
import { DappPage } from './pages/dapp-page';

const BASE_PORT = Number(process.env.CHAIN_BASE_PORT ?? 18545);

type TestFixtures = {
  /** The mock wallet in this test's page, holding the user's account. */
  wallet: MockWallet;
  /** The sample dapp, already open, with the wallet in place but not yet connected. */
  dapp: DappPage;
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
});

export { expect } from '@playwright/test';
export { user } from './accounts';
export { STARTING_TOKENS } from './chain';
