import {
  BaseError,
  UserRejectedRequestError,
  WaitForTransactionReceiptTimeoutError,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  formatUnits,
  parseUnits,
  type Address,
  type EIP1193Provider,
} from 'viem';
import { tokenAbi, vaultAbi } from '../../shared/abi';
import { CHAIN_ID, TOKEN_ADDRESS, VAULT_ADDRESS } from '../../shared/addresses';

const DECIMALS = 18;
/** How long to wait for a transaction before telling the person it is slow. */
const CONFIRM_TIMEOUT_MS = 60_000;

const chain = defineChain({
  id: CHAIN_ID,
  name: 'Local test chain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [] } },
});

const el = <T extends HTMLElement = HTMLElement>(testId: string) =>
  document.querySelector<T>(`[data-testid="${testId}"]`)!;

const setStatus = (text: string) => {
  el('status').textContent = text;
};

const provider = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;

if (!provider) {
  setStatus('No wallet found in this browser');
  el<HTMLButtonElement>('connect-button').disabled = true;
} else {
  start(provider);
}

function start(provider: EIP1193Provider) {
  // Every read and write goes through the wallet, as it does in a dapp with no server of its own.
  const wallet = createWalletClient({ chain, transport: custom(provider) });
  const reader = createPublicClient({ chain, transport: custom(provider), pollingInterval: 250 });
  let account: Address | undefined;

  async function refresh() {
    if (!account) {
      el('account-panel').hidden = true;
      el('actions').hidden = true;
      el('wrong-network-banner').hidden = true;
      return;
    }
    el('account-panel').hidden = false;
    el('account-address').textContent = account;

    const walletChainId = await wallet.getChainId();
    el('network-id').textContent = String(walletChainId);
    const wrongNetwork = walletChainId !== CHAIN_ID;
    el('wrong-network-banner').hidden = !wrongNetwork;
    el('actions').hidden = wrongNetwork;
    if (wrongNetwork) {
      for (const id of ['token-balance', 'allowance', 'vault-balance']) el(id).textContent = '-';
      return;
    }

    const [balance, allowance, deposited] = await Promise.all([
      reader.readContract({ address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'balanceOf', args: [account] }),
      reader.readContract({ address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'allowance', args: [account, VAULT_ADDRESS] }),
      reader.readContract({ address: VAULT_ADDRESS, abi: vaultAbi, functionName: 'balanceOf', args: [account] }),
    ]);
    el('token-balance').textContent = formatUnits(balance, DECIMALS);
    el('allowance').textContent = formatUnits(allowance, DECIMALS);
    el('vault-balance').textContent = formatUnits(deposited, DECIMALS);
  }

  async function connect() {
    try {
      setStatus('Connecting: confirm in your wallet');
      [account] = await wallet.requestAddresses();
      setStatus('Connected');
    } catch (error) {
      account = undefined;
      setStatus(wasRejected(error) ? 'Connection rejected in wallet' : `Connection failed: ${reason(error)}`);
    }
    await refresh();
  }

  async function switchNetwork() {
    try {
      await wallet.switchChain({ id: CHAIN_ID });
      setStatus('Network switched');
    } catch (error) {
      setStatus(wasRejected(error) ? 'Network switch rejected in wallet' : `Network switch failed: ${reason(error)}`);
    }
    await refresh();
  }

  /** Sends one transaction and reports each stage, so a test can tell where a failure happened. */
  async function send(label: string, submit: (amount: bigint, from: Address) => Promise<`0x${string}`>) {
    if (!account) return;
    let amount: bigint;
    try {
      amount = parseUnits(el<HTMLInputElement>('amount-input').value.trim(), DECIMALS);
      if (amount <= 0n) throw new Error('not positive');
    } catch {
      setStatus('Enter an amount greater than zero');
      return;
    }
    setBusy(true); // one transaction at a time: a second click must not send a second transaction
    try {
      setStatus(`${label}: confirm in your wallet`);
      const hash = await submit(amount, account);
      setStatus(`${label}: waiting for confirmation`);

      // The person can speed up or cancel a waiting transaction in their wallet. Either one
      // replaces it with a new transaction, so the one sent above never gets a receipt.
      let replacedBecause: 'repriced' | 'cancelled' | 'replaced' | undefined;
      const receipt = await reader.waitForTransactionReceipt({
        hash,
        timeout: CONFIRM_TIMEOUT_MS,
        onReplaced: (replacement) => (replacedBecause = replacement.reason),
      });

      if (replacedBecause === 'cancelled') setStatus(`${label} cancelled in wallet`);
      else if (replacedBecause === 'replaced') setStatus(`${label} replaced by another transaction`);
      else setStatus(receipt.status === 'success' ? `${label} confirmed` : `${label} failed on chain`);
    } catch (error) {
      if (error instanceof WaitForTransactionReceiptTimeoutError) {
        setStatus(`${label} is taking longer than expected. Check your wallet.`);
      } else {
        setStatus(wasRejected(error) ? `${label} rejected in wallet` : `${label} failed: ${reason(error)}`);
      }
    } finally {
      setBusy(false);
    }
    await refresh();
  }

  function setBusy(busy: boolean) {
    for (const id of ['approve-button', 'deposit-button', 'withdraw-button']) {
      el<HTMLButtonElement>(id).disabled = busy;
    }
  }

  el('connect-button').addEventListener('click', connect);
  el('switch-network-button').addEventListener('click', switchNetwork);
  el('approve-button').addEventListener('click', () =>
    send('Approval', (amount, from) =>
      wallet.writeContract({ account: from, address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'approve', args: [VAULT_ADDRESS, amount] }),
    ),
  );
  el('deposit-button').addEventListener('click', () =>
    send('Deposit', (amount, from) =>
      wallet.writeContract({ account: from, address: VAULT_ADDRESS, abi: vaultAbi, functionName: 'deposit', args: [amount] }),
    ),
  );
  el('withdraw-button').addEventListener('click', () =>
    send('Withdrawal', (amount, from) =>
      wallet.writeContract({ account: from, address: VAULT_ADDRESS, abi: vaultAbi, functionName: 'withdraw', args: [amount] }),
    ),
  );

  provider.on('chainChanged', () => void refresh());
  provider.on('accountsChanged', (accounts) => {
    account = accounts[0];
    void refresh();
  });
}

function wasRejected(error: unknown): boolean {
  if (error instanceof BaseError && error.walk((cause) => cause instanceof UserRejectedRequestError)) return true;
  return (error as { code?: number } | null)?.code === 4001;
}

/** The most specific message available: the wallet's own words when there are any. */
function reason(error: unknown): string {
  if (error instanceof BaseError) {
    const deepest = error.walk() as { details?: string; shortMessage?: string; message: string };
    return deepest.details || deepest.shortMessage || error.shortMessage || deepest.message;
  }
  return error instanceof Error ? error.message : String(error);
}
