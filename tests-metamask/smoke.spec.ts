import type { Dappwright } from '@tenkeylabs/dappwright';
import { parseUnits } from 'viem';
import { expect, test, walletAccount } from '../support/metamask-fixtures';
import type { DappPage } from '../support/pages/dapp-page';

// A small suite against the real MetaMask extension. The mock-wallet suite covers the dapp's
// behaviour in depth; this one answers a different question: does the dapp still work with
// the wallet people actually use, including its approval screens?

const tokens = (amount: string) => parseUnits(amount, 18);
const SLOW = { timeout: 45_000 }; // the extension's screens take a few seconds each

test.describe.configure({ mode: 'serial' });

/** Connects, approving in MetaMask the first time. Later page loads are already trusted. */
async function connect(dapp: DappPage, wallet: Dappwright) {
  await dapp.connectButton.click();
  const alreadyTrusted = await dapp.tokenBalance
    .filter({ hasNotText: '-' })
    .waitFor({ timeout: 4_000 })
    .then(() => true, () => false);
  if (!alreadyTrusted) await wallet.approve();
  await expect(dapp.status).toHaveText('Connected', SLOW);
  await dapp.page.bringToFront();
}

test.describe('With the real MetaMask extension', () => {
  test('connects through the MetaMask approval screen', { tag: ['@metamask', '@C0'] }, async ({ dapp, wallet }) => {
    await connect(dapp, wallet);

    await expect(dapp.accountAddress).toHaveText(walletAccount.address);
    // MetaMask announces itself by name (EIP-6963); the mock wallets in tests/ imitate this.
    await expect(dapp.walletName).toHaveText('MetaMask');
    await expect(dapp.networkId).toHaveText('31337');
    await expect(dapp.wrongNetworkBanner).toBeHidden();
    await expect(dapp.tokenBalance).not.toHaveText('-');
  });

  test('approves and deposits with both transactions confirmed in MetaMask', { tag: ['@metamask', '@C0'] }, async ({ dapp, wallet, chain }) => {
    await connect(dapp, wallet);
    const walletBefore = await chain.tokenBalance(walletAccount.address);
    const vaultBefore = await chain.vaultBalance(walletAccount.address);

    await dapp.approve('100');
    await wallet.confirmTransaction();
    await expect(dapp.status).toHaveText('Approval confirmed', SLOW);

    await dapp.page.bringToFront();
    await dapp.deposit('100');
    await wallet.confirmTransaction();
    await expect(dapp.status).toHaveText('Deposit confirmed', SLOW);

    expect(await chain.tokenBalance(walletAccount.address)).toBe(walletBefore - tokens('100'));
    expect(await chain.vaultBalance(walletAccount.address)).toBe(vaultBefore + tokens('100'));
  });

  test('a transaction rejected in MetaMask changes nothing', { tag: ['@metamask', '@C1'] }, async ({ dapp, wallet, chain }) => {
    await connect(dapp, wallet);
    const vaultBefore = await chain.vaultBalance(walletAccount.address);

    await dapp.withdraw('1');
    await wallet.reject();

    await expect(dapp.status).toHaveText('Withdrawal rejected in wallet', SLOW);
    expect(await chain.vaultBalance(walletAccount.address)).toBe(vaultBefore);
  });
});
