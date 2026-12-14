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
const NO_WALLET = 'No wallet found in this browser';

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

// ---- Finding wallets -------------------------------------------------------------------

/** A wallet the person can pick. */
type FoundWallet = { id: string; name: string; provider: EIP1193Provider };

/**
 * Wallets that announced themselves (EIP-6963), by the id each one gave. A browser can hold
 * several wallets, and each announces itself with an event, so none of them has to win the
 * single `window.ethereum` slot.
 */
const announced = new Map<string, FoundWallet>();

function availableWallets(): FoundWallet[] {
  if (announced.size > 0) return [...announced.values()];
  // Older wallets only set window.ethereum. It is read when needed, not once at the start,
  // because an extension may set it after this script has run.
  const legacy = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
  return legacy ? [{ id: 'window.ethereum', name: 'Browser wallet', provider: legacy }] : [];
}

function showAvailability() {
  const none = availableWallets().length === 0;
  el<HTMLButtonElement>('connect-button').disabled = none;
  if (none) setStatus(NO_WALLET);
  else if (el('status').textContent === NO_WALLET) setStatus('');
}

function showChooser() {
  const list = el('wallet-list');
  list.replaceChildren(
    ...availableWallets().map((found) => {
      const button = document.createElement('button');
      button.dataset.testid = 'wallet-option';
      // The name comes from the wallet, so it is shown as text and never as markup.
      button.textContent = found.name;
      button.addEventListener('click', () => {
        list.hidden = true;
        void connect(found);
      });
      return button;
    }),
  );
  list.hidden = false;
  setStatus('Choose a wallet');
}

window.addEventListener('eip6963:announceProvider', (event) => {
  const detail = (event as CustomEvent<{ info?: { uuid?: unknown; name?: unknown }; provider?: EIP1193Provider }>).detail;
  const id = detail?.info?.uuid;
  const name = detail?.info?.name;
  if (typeof id !== 'string' || typeof name !== 'string' || typeof detail?.provider?.request !== 'function') return;
  if (announced.has(id)) return; // wallets announce again every time any page asks
  announced.set(id, { id, name, provider: detail.provider });
  showAvailability();
  if (!el('wallet-list').hidden) showChooser();
});
window.dispatchEvent(new Event('eip6963:requestProvider'));
showAvailability();

// ---- The connected wallet --------------------------------------------------------------

/** The wallet in use. Every read and write goes through it, as in a dapp with no server of its own. */
type Session = {
  found: FoundWallet;
  wallet: ReturnType<typeof createWalletClient>;
  reader: ReturnType<typeof createPublicClient>;
};

let session: Session | undefined;
let account: Address | undefined;

const onChainChanged = () => void refresh();
const onAccountsChanged = (accounts: Address[]) => {
  account = accounts[0];
  void refresh();
};

function use(found: FoundWallet): Session {
  if (session?.found.provider === found.provider) return session;
  // Stop listening to the wallet used before, or its events would redraw the page for an
  // account that is no longer the one shown.
  session?.found.provider.removeListener('chainChanged', onChainChanged);
  session?.found.provider.removeListener('accountsChanged', onAccountsChanged);
  account = undefined;
  found.provider.on('chainChanged', onChainChanged);
  found.provider.on('accountsChanged', onAccountsChanged);
  session = {
    found,
    wallet: createWalletClient({ chain, transport: custom(found.provider) }),
    reader: createPublicClient({ chain, transport: custom(found.provider), pollingInterval: 250 }),
  };
  return session;
}

async function refresh() {
  if (!session || !account) {
    el('account-panel').hidden = true;
    el('actions').hidden = true;
    el('wrong-network-banner').hidden = true;
    return;
  }
  const { wallet, reader, found } = session;
  const shown = account;
  el('account-panel').hidden = false;
  el('wallet-name').textContent = found.name;
  el('account-address').textContent = shown;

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
    reader.readContract({ address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'balanceOf', args: [shown] }),
    reader.readContract({ address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'allowance', args: [shown, VAULT_ADDRESS] }),
    reader.readContract({ address: VAULT_ADDRESS, abi: vaultAbi, functionName: 'balanceOf', args: [shown] }),
  ]);
  // The person may have changed wallet or account while these were being read.
  if (session?.found !== found || account !== shown) return;
  el('token-balance').textContent = formatUnits(balance, DECIMALS);
  el('allowance').textContent = formatUnits(allowance, DECIMALS);
  el('vault-balance').textContent = formatUnits(deposited, DECIMALS);
}

async function connect(found: FoundWallet) {
  const { wallet } = use(found);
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
  if (!session) return;
  try {
    await session.wallet.switchChain({ id: CHAIN_ID });
    setStatus('Network switched');
  } catch (error) {
    setStatus(wasRejected(error) ? 'Network switch rejected in wallet' : `Network switch failed: ${reason(error)}`);
  }
  await refresh();
}

type Submit = (wallet: Session['wallet'], amount: bigint, from: Address) => Promise<`0x${string}`>;

/** Sends one transaction and reports each stage, so a test can tell where a failure happened. */
async function send(label: string, submit: Submit) {
  if (!session || !account) return;
  const { wallet, reader } = session;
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
    const hash = await submit(wallet, amount, account);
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

el('connect-button').addEventListener('click', () => {
  const wallets = availableWallets();
  if (wallets.length === 1) void connect(wallets[0]);
  else if (wallets.length > 1) showChooser();
});
el('switch-network-button').addEventListener('click', switchNetwork);
el('approve-button').addEventListener('click', () =>
  send('Approval', (wallet, amount, from) =>
    wallet.writeContract({ chain, account: from, address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'approve', args: [VAULT_ADDRESS, amount] }),
  ),
);
el('deposit-button').addEventListener('click', () =>
  send('Deposit', (wallet, amount, from) =>
    wallet.writeContract({ chain, account: from, address: VAULT_ADDRESS, abi: vaultAbi, functionName: 'deposit', args: [amount] }),
  ),
);
el('withdraw-button').addEventListener('click', () =>
  send('Withdrawal', (wallet, amount, from) =>
    wallet.writeContract({ chain, account: from, address: VAULT_ADDRESS, abi: vaultAbi, functionName: 'withdraw', args: [amount] }),
  ),
);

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
