import { parseUnits } from 'viem';
import { DappPage, STARTING_TOKENS, expect, secondUser, test, user } from '../support/fixtures';

const tokens = (amount: string) => parseUnits(amount, 18);

// A browser can hold several wallets. Current wallets announce themselves to the page
// (EIP-6963), so the dapp can list them all; older ones only set `window.ethereum`, which the
// other spec files cover. These tests put one or two announcing wallets in the page.
test.describe('Finding wallets', () => {
  test('connects to a wallet that only announces itself', { tag: ['@stable', '@C1'] }, async ({ page, addWallet }) => {
    await addWallet(user, { announceAs: 'Alpha Wallet' });
    const dapp = new DappPage(page);
    await dapp.goto();
    expect(await page.evaluate(() => 'ethereum' in window)).toBe(false);

    await dapp.connect();

    // One wallet: no list to choose from.
    await expect(dapp.walletList).toBeHidden();
    await expect(dapp.walletName).toHaveText('Alpha Wallet');
    await expect(dapp.accountAddress).toHaveText(user.address);
  });

  test('lists every wallet and connects to the one chosen', { tag: ['@stable', '@C0'] }, async ({ page, addWallet }) => {
    const alpha = await addWallet(user, { announceAs: 'Alpha Wallet' });
    const beta = await addWallet(secondUser, { announceAs: 'Beta Wallet' });
    const dapp = new DappPage(page);
    await dapp.goto();

    await dapp.connectButton.click();
    await expect(dapp.status).toHaveText('Choose a wallet');
    await expect(dapp.walletOptions).toHaveText(['Alpha Wallet', 'Beta Wallet']);
    await dapp.walletOptions.filter({ hasText: 'Beta Wallet' }).click();

    await expect(dapp.status).toHaveText('Connected');
    await expect(dapp.walletList).toBeHidden();
    await expect(dapp.walletName).toHaveText('Beta Wallet');
    await expect(dapp.accountAddress).toHaveText(secondUser.address);
    // The wallet that was not chosen was never asked for its accounts.
    expect(beta.requestsFor('eth_requestAccounts')).toHaveLength(1);
    expect(alpha.requestsFor('eth_requestAccounts')).toHaveLength(0);
  });

  test('sends transactions only through the chosen wallet', { tag: ['@stable', '@C0'] }, async ({ page, addWallet, chain }) => {
    await chain.mint(secondUser.address, tokens('500'));
    const alpha = await addWallet(user, { announceAs: 'Alpha Wallet' });
    const beta = await addWallet(secondUser, { announceAs: 'Beta Wallet' });
    const dapp = new DappPage(page);
    await dapp.goto();
    await dapp.connectWith('Beta Wallet');
    await expect(dapp.tokenBalance).toHaveText('500');

    await dapp.approve('100');
    await expect(dapp.status).toHaveText('Approval confirmed');
    await dapp.deposit('100');
    await expect(dapp.status).toHaveText('Deposit confirmed');

    await expect(dapp.vaultBalance).toHaveText('100');
    expect(await chain.vaultBalance(secondUser.address)).toBe(tokens('100'));
    expect(await chain.tokenBalance(secondUser.address)).toBe(tokens('400'));
    // The other person's money did not move, and their wallet was not asked to send anything.
    expect(await chain.tokenBalance(user.address)).toBe(STARTING_TOKENS);
    expect(await chain.vaultBalance(user.address)).toBe(0n);
    expect(beta.requestsFor('eth_sendTransaction')).toHaveLength(2);
    expect(alpha.requestsFor('eth_sendTransaction')).toHaveLength(0);
  });

  test('a wallet that appears after the page has loaded can be used', { tag: ['@stable', '@C2'] }, async ({ page, addWallet }) => {
    const late = await addWallet(user, { announceAs: 'Late Wallet', announceLater: true });
    const dapp = new DappPage(page);
    await dapp.goto();
    await expect(dapp.status).toHaveText('No wallet found in this browser');
    await expect(dapp.connectButton).toBeDisabled();

    await late.announce();

    await expect(dapp.connectButton).toBeEnabled();
    await expect(dapp.status).toHaveText('');
    await dapp.connect();
    await expect(dapp.walletName).toHaveText('Late Wallet');
  });

  test('a wallet that announces itself twice is listed once', { tag: ['@stable', '@C2'] }, async ({ page, addWallet }) => {
    const alpha = await addWallet(user, { announceAs: 'Alpha Wallet' });
    await addWallet(secondUser, { announceAs: 'Beta Wallet' });
    const dapp = new DappPage(page);
    await dapp.goto();

    await alpha.announce();
    await dapp.connectButton.click();

    await expect(dapp.walletOptions).toHaveText(['Alpha Wallet', 'Beta Wallet']);
  });

  test('after changing wallet, the first wallet no longer affects the page', { tag: ['@stable', '@C2'] }, async ({ page, addWallet }) => {
    const alpha = await addWallet(user, { announceAs: 'Alpha Wallet' });
    await addWallet(secondUser, { announceAs: 'Beta Wallet' });
    const dapp = new DappPage(page);
    await dapp.goto();
    await dapp.connectWith('Alpha Wallet');
    await expect(dapp.accountAddress).toHaveText(user.address);

    await dapp.connectWith('Beta Wallet');
    await expect(dapp.accountAddress).toHaveText(secondUser.address);
    await expect(dapp.tokenBalance).toHaveText('0');

    // The person removes the dapp's access in the first wallet. The page is using the second,
    // so it must keep showing the second wallet's account.
    await alpha.disconnect();
    await dapp.approve('0'); // a round trip through the page, so the event has been handled
    await expect(dapp.status).toHaveText('Enter an amount greater than zero');
    await expect(dapp.accountAddress).toHaveText(secondUser.address);
    await expect(dapp.actions).toBeVisible();
  });
});
