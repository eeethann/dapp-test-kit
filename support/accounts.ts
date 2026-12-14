import { mnemonicToAccount } from 'viem/accounts';

// The published development phrase that anvil, Hardhat and others use for their local
// accounts. It is public: never send real funds to an account derived from it.
const DEV_PHRASE = 'test test test test test test test test test test test junk';

/** Deploys the contracts. */
export const deployer = mnemonicToAccount(DEV_PHRASE, { addressIndex: 0 });

/** The person using the dapp in the tests. */
export const user = mnemonicToAccount(DEV_PHRASE, { addressIndex: 1 });
