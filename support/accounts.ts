import { mnemonicToAccount } from 'viem/accounts';

// The published development phrase that anvil, Hardhat and others use for their local
// accounts. It is public: never send real funds to an account derived from it.
export const DEV_PHRASE = 'test test test test test test test test test test test junk';

/** Deploys the contracts. Also the first account a wallet shows when given the phrase above. */
export const deployer = mnemonicToAccount(DEV_PHRASE, { addressIndex: 0 });

/** The person using the dapp in the mock-wallet tests. */
export const user = mnemonicToAccount(DEV_PHRASE, { addressIndex: 1 });

/** A second person, for tests with more than one wallet in the browser. Starts with no tokens. */
export const secondUser = mnemonicToAccount(DEV_PHRASE, { addressIndex: 2 });
