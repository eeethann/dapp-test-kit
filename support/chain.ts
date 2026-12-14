import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  createTestClient,
  defineChain,
  http,
  isAddressEqual,
  parseUnits,
  publicActions,
  walletActions,
  type Address,
  type Hex,
} from 'viem';
import { tokenAbi, vaultAbi } from '../shared/abi';
import { CHAIN_ID, TOKEN_ADDRESS, VAULT_ADDRESS } from '../shared/addresses';
import { deployer, user } from './accounts';

const ROOT = path.join(__dirname, '..');

/** What the user starts every test with. */
export const STARTING_TOKENS = parseUnits('1000', 18);

function bytecodeOf(contract: string): Hex {
  const file = path.join(ROOT, 'contracts', 'out', `${contract}.sol`, `${contract}.json`);
  try {
    return JSON.parse(readFileSync(file, 'utf8')).bytecode.object as Hex;
  } catch {
    throw new Error(`Compiled contract not found at ${file}. Run "npm run contracts:build" first.`);
  }
}

async function answers(rpcUrl: string): Promise<boolean> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type LocalChain = Awaited<ReturnType<typeof startChain>>;

/**
 * Starts a private chain on the given port, deploys the token and the vault and gives the
 * user their starting tokens. Each Playwright worker gets its own chain, so tests in
 * different workers cannot affect each other.
 */
export async function startChain(port: number) {
  const rpcUrl = `http://127.0.0.1:${port}`;
  if (await answers(rpcUrl)) {
    throw new Error(`Something is already listening on ${rpcUrl}. Stop it, or set CHAIN_BASE_PORT to a free port.`);
  }

  const anvil: ChildProcess = spawn(
    process.env.ANVIL_BIN ?? 'anvil',
    ['--host', '127.0.0.1', '--port', String(port), '--chain-id', String(CHAIN_ID), '--silent'],
    { stdio: 'ignore' },
  );
  let spawnError: Error | undefined;
  anvil.on('error', (error) => (spawnError = error));
  const stop = async () => {
    if (anvil.exitCode === null) anvil.kill();
  };
  process.once('exit', () => anvil.kill());

  const deadline = Date.now() + 15_000;
  while (!(await answers(rpcUrl))) {
    if (spawnError) throw new Error(`Could not start anvil (${spawnError.message}). Install Foundry or set ANVIL_BIN.`);
    if (Date.now() > deadline) {
      await stop();
      throw new Error(`anvil did not answer on ${rpcUrl} within 15 seconds.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const chain = defineChain({
    id: CHAIN_ID,
    name: 'Local test chain',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });
  const client = createTestClient({ mode: 'anvil', chain, transport: http(rpcUrl), pollingInterval: 50 })
    .extend(publicActions)
    .extend(walletActions);

  const mined = async (hash: Hex) => {
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error(`Setup transaction ${hash} failed.`);
    return receipt;
  };

  try {
    const token = await mined(
      await client.deployContract({ account: deployer, abi: tokenAbi, bytecode: bytecodeOf('TestToken') }),
    );
    const vault = await mined(
      await client.deployContract({ account: deployer, abi: vaultAbi, bytecode: bytecodeOf('Vault'), args: [TOKEN_ADDRESS] }),
    );
    const same = (a: Address | null | undefined, b: Address) => !!a && isAddressEqual(a, b);
    if (!same(token.contractAddress, TOKEN_ADDRESS) || !same(vault.contractAddress, VAULT_ADDRESS)) {
      throw new Error(
        `Contracts were deployed at ${token.contractAddress} (token) and ${vault.contractAddress} (vault), ` +
          'which is not what shared/addresses.ts says. Update that file.',
      );
    }
    await mined(
      await client.writeContract({
        account: deployer,
        address: TOKEN_ADDRESS,
        abi: tokenAbi,
        functionName: 'mint',
        args: [user.address, STARTING_TOKENS],
      }),
    );
  } catch (error) {
    await stop();
    throw error;
  }

  let cleanState = await client.snapshot();

  return {
    rpcUrl,
    client,
    stop,

    /** Puts the chain back to how it was straight after setup. Called before every test. */
    async reset() {
      await client.request({ method: 'anvil_dropAllTransactions' } as never); // nothing left waiting from the last test
      await client.setAutomine(true);
      await client.revert({ id: cleanState });
      cleanState = await client.snapshot(); // a snapshot can be used once
    },

    /**
     * Stops new blocks. Transactions sent after this wait, as they do on a busy network,
     * until the test calls mineBlock().
     */
    async holdBlocks() {
      await client.setAutomine(false);
    },

    /** Produces one block holding whatever is waiting. */
    async mineBlock() {
      await client.mine({ blocks: 1 });
    },

    /** True once the transaction is in a block. A replaced transaction never is. */
    async wasMined(hash: Hex) {
      try {
        await client.getTransactionReceipt({ hash });
        return true;
      } catch {
        return false;
      }
    },

    tokenBalance: (account: Address) =>
      client.readContract({ address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'balanceOf', args: [account] }),

    vaultBalance: (account: Address) =>
      client.readContract({ address: VAULT_ADDRESS, abi: vaultAbi, functionName: 'balanceOf', args: [account] }),

    allowance: (owner: Address) =>
      client.readContract({ address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'allowance', args: [owner, VAULT_ADDRESS] }),

    /** Gives an account test tokens. */
    async mint(to: Address, amount: bigint) {
      await mined(
        await client.writeContract({ account: deployer, address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'mint', args: [to, amount] }),
      );
    },

    /** Test data set up on the chain directly, for tests that start with a deposit already made. */
    async seedDeposit(amount: bigint) {
      await mined(
        await client.writeContract({ account: user, address: TOKEN_ADDRESS, abi: tokenAbi, functionName: 'approve', args: [VAULT_ADDRESS, amount] }),
      );
      await mined(
        await client.writeContract({ account: user, address: VAULT_ADDRESS, abi: vaultAbi, functionName: 'deposit', args: [amount] }),
      );
    },
  };
}
