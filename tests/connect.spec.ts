import { expect, test, user } from '../support/fixtures';

test.describe('Connecting a wallet', () => {
  test('shows the account and its balances', { tag: ['@stable', '@C0'] }, async ({ dapp }) => {
    await dapp.connect();

    await expect(dapp.accountAddress).toHaveText(user.address);
    await expect(dapp.networkId).toHaveText('31337');
    await expect(dapp.tokenBalance).toHaveText('1000');
    await expect(dapp.allowance).toHaveText('0');
    await expect(dapp.vaultBalance).toHaveText('0');
    await expect(dapp.wrongNetworkBanner).toBeHidden();
  });

  test('says so when the person rejects the connection', { tag: ['@stable', '@C1'] }, async ({ dapp, wallet }) => {
    wallet.rejectNext('eth_requestAccounts');

    await dapp.connectButton.click();

    await expect(dapp.status).toHaveText('Connection rejected in wallet');
    await expect(dapp.accountAddress).toBeHidden();
    await expect(dapp.actions).toBeHidden();
  });

  test('can connect after a rejected first attempt', { tag: ['@stable', '@C2'] }, async ({ dapp, wallet }) => {
    wallet.rejectNext('eth_requestAccounts');
    await dapp.connectButton.click();
    await expect(dapp.status).toHaveText('Connection rejected in wallet');

    await dapp.connect();

    await expect(dapp.accountAddress).toHaveText(user.address);
  });

  test('hides the account when access is removed in the wallet', { tag: ['@stable', '@C1'] }, async ({ dapp, wallet }) => {
    await dapp.connect();

    await wallet.disconnect();

    await expect(dapp.accountAddress).toBeHidden();
    await expect(dapp.actions).toBeHidden();
  });
});

test.describe('Wallet on another network', () => {
  test('blocks the actions and offers a switch', { tag: ['@stable', '@C1'] }, async ({ dapp, wallet }) => {
    await wallet.useNetwork(1);

    await dapp.connectButton.click();

    await expect(dapp.wrongNetworkBanner).toBeVisible();
    await expect(dapp.networkId).toHaveText('1');
    await expect(dapp.actions).toBeHidden();
    await expect(dapp.tokenBalance).toHaveText('-');
  });

  test('works again once the person switches', { tag: ['@stable', '@C1'] }, async ({ dapp, wallet }) => {
    await wallet.useNetwork(1);
    await dapp.connectButton.click();
    await expect(dapp.wrongNetworkBanner).toBeVisible();

    await dapp.switchNetworkButton.click();

    await expect(dapp.wrongNetworkBanner).toBeHidden();
    await expect(dapp.networkId).toHaveText('31337');
    await expect(dapp.tokenBalance).toHaveText('1000');
    expect(wallet.requestsFor('wallet_switchEthereumChain')).toHaveLength(1);
  });

  test('stays blocked when the person rejects the switch', { tag: ['@stable', '@C2'] }, async ({ dapp, wallet }) => {
    await wallet.useNetwork(1);
    await dapp.connectButton.click();
    wallet.rejectNext('wallet_switchEthereumChain');

    await dapp.switchNetworkButton.click();

    await expect(dapp.status).toHaveText('Network switch rejected in wallet');
    await expect(dapp.wrongNetworkBanner).toBeVisible();
    await expect(dapp.actions).toBeHidden();
  });

  test('notices when the wallet changes network while connected', { tag: ['@stable', '@C2'] }, async ({ dapp, wallet }) => {
    await dapp.connect();

    await wallet.useNetwork(1);

    await expect(dapp.wrongNetworkBanner).toBeVisible();
    await expect(dapp.actions).toBeHidden();
  });
});
