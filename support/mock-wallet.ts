import type { Page } from '@playwright/test';
import { BaseError, createPublicClient, createWalletClient, defineChain, http, numberToHex, type Hex, type LocalAccount } from 'viem';
import { CHAIN_ID } from '../shared/addresses';

type WalletRequest = { method: string; params?: unknown[] };
type WalletReply = { result: unknown } | { error: { code: number; message: string } };

/** Standard wallet error codes (EIP-1193 and EIP-3326). */
const USER_REJECTED = 4001;
const UNKNOWN_CHAIN = 4902;
const INTERNAL_ERROR = -32603;

const NEEDS_APPROVAL = ['eth_requestAccounts', 'eth_sendTransaction', 'personal_sign', 'wallet_switchEthereumChain'];

/**
 * A stand-in for a browser wallet.
 *
 * The page gets a `window.ethereum` that passes every request to this object, which runs in
 * the test process. It signs with a local test account and sends to the local chain, so a
 * test covers the dapp's real wallet code without an extension, a popup or a seed phrase.
 * Where a real wallet would ask the person, the test decides the answer in advance.
 */
export class MockWallet {
  /** Every request the dapp made, in order. */
  readonly requests: WalletRequest[] = [];

  private connected = false;
  private reportedChainId = CHAIN_ID;
  private rejections = new Set<string>();
  private simulate = true;
  private lastSent?: Hex;
  private nextId = 1;

  constructor(
    private readonly page: Page,
    private readonly rpcUrl: string,
    private readonly account: LocalAccount,
  ) {}

  get address() {
    return this.account.address;
  }

  /** Call before the page loads. */
  async install() {
    await this.page.exposeBinding('__walletRequest', (_source, request: WalletRequest) => this.handle(request));
    await this.page.addInitScript(injectProvider);
  }

  /** The person will press "Reject" the next time the dapp asks for this. */
  rejectNext(method: 'eth_requestAccounts' | 'eth_sendTransaction' | 'personal_sign' | 'wallet_switchEthereumChain') {
    this.rejections.add(method);
  }

  /** The wallet is set to another network, as when the person last used a different dapp. */
  async useNetwork(chainId: number) {
    this.reportedChainId = chainId;
    await this.emit('chainChanged', numberToHex(chainId));
  }

  /**
   * The person sends anyway when the wallet warns that the transaction is likely to fail.
   * Without this the wallet tries the transaction first and refuses one that would revert.
   */
  sendWithoutChecking() {
    this.simulate = false;
  }

  /** The hash of the last transaction the wallet sent for the dapp. */
  get lastTransaction() {
    return this.lastSent;
  }

  /**
   * The person presses "Speed up" on the waiting transaction: the same transaction is sent
   * again at a higher fee and takes the place of the first. Returns the new hash.
   */
  async speedUpPending() {
    const waiting = await this.pendingTransaction();
    return this.signer().sendTransaction({
      to: waiting.to ?? undefined,
      data: waiting.input,
      value: waiting.value,
      gas: waiting.gas,
      nonce: waiting.nonce,
      ...higherFees(waiting),
    });
  }

  /**
   * The person presses "Cancel" on the waiting transaction: the wallet replaces it with a
   * transfer of nothing to the person's own address. Returns the new hash.
   */
  async cancelPending() {
    const waiting = await this.pendingTransaction();
    return this.signer().sendTransaction({
      to: this.address,
      value: 0n,
      nonce: waiting.nonce,
      ...higherFees(waiting),
    });
  }

  requestsFor(method: string) {
    return this.requests.filter((request) => request.method === method);
  }

  private async pendingTransaction() {
    if (!this.lastSent) throw new Error('The wallet has not sent a transaction yet.');
    const reader = createPublicClient({ transport: http(this.rpcUrl) });
    const transaction = await reader.getTransaction({ hash: this.lastSent });
    if (transaction.blockNumber !== null) throw new Error('The last transaction is already in a block.');
    return transaction;
  }

  private async emit(event: string, data: unknown) {
    await this.page.evaluate(
      ([name, payload]) => (window as unknown as { __walletEmit?: (n: string, p: unknown) => void }).__walletEmit?.(name as string, payload),
      [event, data],
    );
  }

  private async handle({ method, params = [] }: WalletRequest): Promise<WalletReply> {
    this.requests.push({ method, params });
    try {
      if (NEEDS_APPROVAL.includes(method) && this.rejections.delete(method)) {
        return { error: { code: USER_REJECTED, message: 'User rejected the request.' } };
      }
      switch (method) {
        case 'eth_requestAccounts':
          this.connected = true;
          return { result: [this.address] };

        case 'eth_accounts':
          return { result: this.connected ? [this.address] : [] };

        case 'eth_chainId':
          return { result: numberToHex(this.reportedChainId) };

        case 'wallet_switchEthereumChain': {
          const wanted = Number((params[0] as { chainId: Hex }).chainId);
          if (wanted !== CHAIN_ID) {
            return { error: { code: UNKNOWN_CHAIN, message: `Unrecognized chain ID ${wanted}.` } };
          }
          this.reportedChainId = wanted;
          await this.emit('chainChanged', numberToHex(wanted));
          return { result: null };
        }

        case 'eth_sendTransaction': {
          if (this.reportedChainId !== CHAIN_ID) {
            return { error: { code: INTERNAL_ERROR, message: 'The wallet is on a different network.' } };
          }
          const tx = params[0] as { to?: Hex; data?: Hex; value?: Hex };
          const hash = await this.signer().sendTransaction({
            to: tx.to,
            data: tx.data,
            value: tx.value ? BigInt(tx.value) : undefined,
            // With a gas limit given, the transaction is sent without being tried first.
            gas: this.simulate ? undefined : 300_000n,
          });
          this.lastSent = hash;
          return { result: hash };
        }

        case 'personal_sign':
          return { result: await this.account.signMessage({ message: { raw: params[0] as Hex } }) };

        default:
          // Reads (balances, calls, receipts, block numbers) go straight to the chain.
          return await this.forward(method, params);
      }
    } catch (error) {
      const message = error instanceof BaseError ? error.shortMessage : error instanceof Error ? error.message : String(error);
      return { error: { code: INTERNAL_ERROR, message } };
    }
  }

  private signer() {
    const chain = defineChain({
      id: CHAIN_ID,
      name: 'Local test chain',
      nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: { default: { http: [this.rpcUrl] } },
    });
    return createWalletClient({ account: this.account, chain, transport: http(this.rpcUrl) });
  }

  private async forward(method: string, params: unknown[]): Promise<WalletReply> {
    const response = await fetch(this.rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method, params }),
    });
    const body = (await response.json()) as { result?: unknown; error?: { code: number; message: string } };
    return body.error ? { error: { code: body.error.code, message: body.error.message } } : { result: body.result };
  }
}

/** A replacement is only accepted at a clearly higher fee than the transaction it replaces. */
function higherFees(waiting: { maxFeePerGas?: bigint | null; maxPriorityFeePerGas?: bigint | null }) {
  const GWEI = 1_000_000_000n;
  return {
    maxFeePerGas: (waiting.maxFeePerGas ?? GWEI) * 2n + 2n * GWEI,
    maxPriorityFeePerGas: (waiting.maxPriorityFeePerGas ?? 0n) * 2n + GWEI,
  };
}

/** Runs inside the page before any of its own scripts. Must not use anything from outside itself. */
function injectProvider() {
  type Listener = (data: unknown) => void;
  type Reply = { result?: unknown; error?: { code: number; message: string } };
  const listeners: Record<string, Listener[]> = {};
  const page = window as unknown as {
    ethereum: unknown;
    __walletEmit: (event: string, data: unknown) => void;
    __walletRequest: (request: { method: string; params?: unknown[] }) => Promise<Reply>;
  };

  page.__walletEmit = (event, data) => {
    for (const listener of listeners[event] || []) listener(data);
  };

  page.ethereum = {
    isMockWallet: true,
    async request(request: { method: string; params?: unknown[] }) {
      const reply = await page.__walletRequest({ method: request.method, params: request.params });
      if (reply.error) {
        throw Object.assign(new Error(reply.error.message), { code: reply.error.code });
      }
      return reply.result;
    },
    on(event: string, listener: Listener) {
      (listeners[event] = listeners[event] || []).push(listener);
    },
    removeListener(event: string, listener: Listener) {
      listeners[event] = (listeners[event] || []).filter((existing) => existing !== listener);
    },
  };
}
