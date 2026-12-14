// The same checks as the first tests in tests/connect.spec.ts and tests/deposit.spec.ts,
// written in plain JavaScript (CommonJS). Compare the two to see what TypeScript adds:
// the fixtures, page object and mock wallet are shared, only the spec file differs.
const { parseUnits } = require('viem');
const { STARTING_TOKENS, expect, test, user } = require('../support/fixtures');

test.describe('Connecting a wallet (JavaScript)', () => {
  test('shows the account and its balances', { tag: ['@stable', '@C0'] }, async ({ dapp }) => {
    await dapp.connect();

    await expect(dapp.accountAddress).toHaveText(user.address);
    await expect(dapp.tokenBalance).toHaveText('1000');
    await expect(dapp.vaultBalance).toHaveText('0');
  });

  test('says so when the person rejects the connection', { tag: ['@stable', '@C1'] }, async ({ dapp, wallet }) => {
    wallet.rejectNext('eth_requestAccounts');

    await dapp.connectButton.click();

    await expect(dapp.status).toHaveText('Connection rejected in wallet');
    await expect(dapp.actions).toBeHidden();
  });
});

test.describe('Approve and deposit (JavaScript)', () => {
  test('moves tokens from the wallet into the vault', { tag: ['@stable', '@C0'] }, async ({ dapp, chain }) => {
    await dapp.connect();

    await dapp.approve('100');
    await expect(dapp.status).toHaveText('Approval confirmed');
    await dapp.deposit('100');
    await expect(dapp.status).toHaveText('Deposit confirmed');

    await expect(dapp.tokenBalance).toHaveText('900');
    await expect(dapp.vaultBalance).toHaveText('100');
    expect(await chain.vaultBalance(user.address)).toBe(parseUnits('100', 18));
    expect(await chain.tokenBalance(user.address)).toBe(STARTING_TOKENS - parseUnits('100', 18));
  });
});
