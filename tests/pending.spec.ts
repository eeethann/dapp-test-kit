import { parseUnits } from 'viem';
import { STARTING_TOKENS, expect, test, user } from '../support/fixtures';
import type { DappPage } from '../support/pages/dapp-page';
import type { MockWallet } from '../support/mock-wallet';

const tokens = (amount: string) => parseUnits(amount, 18);

/**
 * Waits until the dapp has looked the waiting transaction up. It can only notice a
 * replacement of a transaction it has already seen, so acting before this would test a race.
 */
async function dappIsWatching(dapp: DappPage, wallet: MockWallet) {
  await expect(dapp.status).toHaveText(/waiting for confirmation/);
  await expect.poll(() => wallet.requestsFor('eth_getTransactionByHash').length).toBeGreaterThan(0);
}

test.describe('Transactions that do not confirm straight away', () => {
  test('a transaction shows as waiting until its block arrives', { tag: ['@stable', '@C1'] }, async ({ dapp, chain }) => {
    await dapp.connect();
    await chain.holdBlocks();

    await dapp.approve('100');

    await expect(dapp.status).toHaveText('Approval: waiting for confirmation');
    await expect(dapp.allowance).toHaveText('0');
    expect(await chain.allowance(user.address)).toBe(0n);

    await chain.mineBlock();

    await expect(dapp.status).toHaveText('Approval confirmed');
    await expect(dapp.allowance).toHaveText('100');
  });

  test('the buttons are locked while a transaction is waiting', { tag: ['@stable', '@C1'] }, async ({ dapp, chain, wallet }) => {
    await dapp.connect();
    await chain.holdBlocks();

    await dapp.approve('100');
    await expect(dapp.status).toHaveText('Approval: waiting for confirmation');

    await expect(dapp.approveButton).toBeDisabled();
    await expect(dapp.depositButton).toBeDisabled();
    await expect(dapp.withdrawButton).toBeDisabled();

    await chain.mineBlock();

    await expect(dapp.approveButton).toBeEnabled();
    expect(wallet.requestsFor('eth_sendTransaction')).toHaveLength(1);
  });

  test('a transaction sped up in the wallet still confirms', { tag: ['@stable', '@C1'] }, async ({ dapp, chain, wallet }) => {
    await dapp.connect();
    await chain.holdBlocks();
    await dapp.approve('100');
    await dappIsWatching(dapp, wallet);
    const original = wallet.lastTransaction!;

    const replacement = await wallet.speedUpPending();
    await chain.mineBlock();

    await expect(dapp.status).toHaveText('Approval confirmed');
    await expect(dapp.allowance).toHaveText('100');
    expect(await chain.wasMined(original)).toBe(false);
    expect(await chain.wasMined(replacement)).toBe(true);
    expect(await chain.allowance(user.address)).toBe(tokens('100'));
  });

  test('a transaction cancelled in the wallet is not shown as confirmed', { tag: ['@stable', '@C1'] }, async ({ dapp, chain, wallet }) => {
    await dapp.connect();
    await chain.holdBlocks();
    await dapp.approve('100');
    await dappIsWatching(dapp, wallet);

    await wallet.cancelPending();
    await chain.mineBlock();

    await expect(dapp.status).toHaveText('Approval cancelled in wallet');
    await expect(dapp.allowance).toHaveText('0');
    expect(await chain.allowance(user.address)).toBe(0n);
    await expect(dapp.approveButton).toBeEnabled();
  });

  test('a transaction that never confirms is reported as slow, not as failed', { tag: ['@stable', '@C2'] }, async ({ dapp, chain, page }) => {
    await dapp.connect();
    await chain.holdBlocks();
    await page.clock.install();
    await dapp.approve('100');
    await expect(dapp.status).toHaveText('Approval: waiting for confirmation');

    await page.clock.fastForward('02:00'); // two minutes pass with no block

    await expect(dapp.status).toHaveText('Approval is taking longer than expected. Check your wallet.');
    await expect(dapp.approveButton).toBeEnabled();
    expect(await chain.allowance(user.address)).toBe(0n);
  });
});

test.describe('Transactions that fail after being sent', () => {
  test('a transaction that reverts on chain is reported as failed', { tag: ['@stable', '@C1'] }, async ({ dapp, chain, wallet }) => {
    await dapp.connect();
    wallet.sendWithoutChecking(); // the person sends despite the wallet's warning

    await dapp.deposit('100'); // no approval was given, so the vault cannot take the tokens

    await expect(dapp.status).toHaveText('Deposit failed on chain');
    expect(await chain.wasMined(wallet.lastTransaction!)).toBe(true);
    await expect(dapp.tokenBalance).toHaveText('1000');
    expect(await chain.tokenBalance(user.address)).toBe(STARTING_TOKENS);
    expect(await chain.vaultBalance(user.address)).toBe(0n);
  });
});
