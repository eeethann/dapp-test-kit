import { parseUnits } from 'viem';
import { STARTING_TOKENS, expect, test, user } from '../support/fixtures';

const tokens = (amount: string) => parseUnits(amount, 18);

test.describe('Approve and deposit', () => {
  test('moves tokens from the wallet into the vault', { tag: ['@stable', '@C0'] }, async ({ dapp, chain }) => {
    await dapp.connect();

    await dapp.approve('100');
    await expect(dapp.status).toHaveText('Approval confirmed');
    await expect(dapp.allowance).toHaveText('100');

    await dapp.deposit('100');
    await expect(dapp.status).toHaveText('Deposit confirmed');

    // What the page shows...
    await expect(dapp.tokenBalance).toHaveText('900');
    await expect(dapp.vaultBalance).toHaveText('100');
    await expect(dapp.allowance).toHaveText('0');
    // ...and what the chain holds, read without going through the page.
    expect(await chain.tokenBalance(user.address)).toBe(STARTING_TOKENS - tokens('100'));
    expect(await chain.vaultBalance(user.address)).toBe(tokens('100'));
  });

  test('a deposit without an approval fails and says why', { tag: ['@stable', '@C1'] }, async ({ dapp, chain }) => {
    await dapp.connect();

    await dapp.deposit('100');

    await expect(dapp.status).toContainText('Deposit failed');
    await expect(dapp.status).toContainText('allowance too low');
    await expect(dapp.tokenBalance).toHaveText('1000');
    expect(await chain.vaultBalance(user.address)).toBe(0n);
  });

  test('a deposit larger than the wallet balance fails', { tag: ['@stable', '@C2'] }, async ({ dapp, chain }) => {
    await dapp.connect();
    await dapp.approve('5000');
    await expect(dapp.status).toHaveText('Approval confirmed');

    await dapp.deposit('5000');

    await expect(dapp.status).toContainText('balance too low');
    expect(await chain.tokenBalance(user.address)).toBe(STARTING_TOKENS);
  });

  test('rejecting the transaction in the wallet changes nothing', { tag: ['@stable', '@C1'] }, async ({ dapp, chain, wallet }) => {
    await dapp.connect();
    wallet.rejectNext('eth_sendTransaction');

    await dapp.approve('100');

    await expect(dapp.status).toHaveText('Approval rejected in wallet');
    await expect(dapp.allowance).toHaveText('0');
    expect(await chain.allowance(user.address)).toBe(0n);
  });

  test('an amount of zero is refused before the wallet is asked', { tag: ['@stable', '@C2'] }, async ({ dapp, wallet }) => {
    await dapp.connect();

    await dapp.approve('0');

    await expect(dapp.status).toHaveText('Enter an amount greater than zero');
    expect(wallet.requestsFor('eth_sendTransaction')).toHaveLength(0);
  });
});

test.describe('Withdraw', () => {
  test('returns tokens from the vault to the wallet', { tag: ['@stable', '@C0'] }, async ({ dapp, chain }) => {
    await chain.seedDeposit(tokens('250')); // set up on the chain, not through the page
    await dapp.connect();
    await expect(dapp.vaultBalance).toHaveText('250');

    await dapp.withdraw('100');

    await expect(dapp.status).toHaveText('Withdrawal confirmed');
    await expect(dapp.vaultBalance).toHaveText('150');
    await expect(dapp.tokenBalance).toHaveText('850');
    expect(await chain.vaultBalance(user.address)).toBe(tokens('150'));
  });

  test('withdrawing more than was deposited fails and says why', { tag: ['@stable', '@C1'] }, async ({ dapp, chain }) => {
    await chain.seedDeposit(tokens('50'));
    await dapp.connect();

    await dapp.withdraw('100');

    await expect(dapp.status).toContainText('deposit too low');
    expect(await chain.vaultBalance(user.address)).toBe(tokens('50'));
  });
});

test.describe('Test isolation', () => {
  test('every test starts from the same chain state', { tag: ['@stable', '@C2'] }, async ({ chain }) => {
    expect(await chain.tokenBalance(user.address)).toBe(STARTING_TOKENS);
    expect(await chain.vaultBalance(user.address)).toBe(0n);
    expect(await chain.allowance(user.address)).toBe(0n);
  });
});
