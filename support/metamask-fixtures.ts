import { test as base, type BrowserContext } from '@playwright/test';
import { MetaMaskWallet, bootstrap, getWallet, type Dappwright } from '@tenkeylabs/dappwright';
import { CHAIN_ID } from '../shared/addresses';
import { DEV_PHRASE, deployer } from './accounts';
import { APP_URL } from './app-url';
import { STARTING_TOKENS, startChain, type LocalChain } from './chain';
import { DappPage } from './pages/dapp-page';

// Kept well away from the ports the mock-wallet suite uses, so both can run at once.
const BASE_PORT = Number(process.env.CHAIN_BASE_PORT ?? 18545) + 100;

/** The account MetaMask shows first when it is set up with the development phrase. */
export const walletAccount = deployer;

type TestFixtures = {
  /** The real MetaMask extension: approve, confirm or reject what the dapp asks for. */
  wallet: Dappwright;
  /** The sample dapp, open in the browser that has MetaMask installed. */
  dapp: DappPage;
};

type WorkerFixtures = {
  chain: LocalChain;
  walletContext: BrowserContext;
};

/**
 * Fixtures for the suite that drives the real MetaMask extension.
 *
 * Unlike the mock-wallet suite, the chain is not reset between tests: MetaMask keeps its own
 * record of the account's transactions, and rewinding the chain underneath it leaves the two
 * out of step. The tests here therefore check changes, not absolute balances.
 */
export const test = base.extend<TestFixtures, WorkerFixtures>({
  chain: [
    async ({}, use, workerInfo) => {
      const chain = await startChain(BASE_PORT + workerInfo.parallelIndex);
      await chain.mint(walletAccount.address, STARTING_TOKENS);
      await use(chain);
      await chain.stop();
    },
    { scope: 'worker' },
  ],

  walletContext: [
    async ({ chain }, use) => {
      // Downloads the extension on first use, starts a browser with it and sets up the wallet.
      const [wallet, , context] = await bootstrap('', {
        wallet: 'metamask',
        version: process.env.METAMASK_VERSION ?? MetaMaskWallet.recommendedVersion,
        seed: DEV_PHRASE,
        headless: process.env.HEADED !== '1',
      });
      await wallet.addNetwork({ networkName: 'Local test chain', rpc: chain.rpcUrl, chainId: CHAIN_ID, symbol: 'ETH' });
      await use(context);
      await context.close();
    },
    { scope: 'worker', timeout: 240_000 },
  ],

  context: async ({ walletContext }, use) => {
    await use(walletContext);
  },

  wallet: async ({ walletContext }, use) => {
    await use(await getWallet('metamask', walletContext));
  },

  dapp: async ({ page }, use) => {
    const dapp = new DappPage(page);
    await dapp.goto(APP_URL);
    await use(dapp);
  },
});

export { expect } from '@playwright/test';
