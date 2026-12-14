// Used by both the sample dapp and the tests.
//
// The local chain always starts empty and the same account deploys the same two contracts
// in the same order, so their addresses are the same on every run. The test setup checks this
// after deploying and fails with the real addresses if it ever stops being true.

export const CHAIN_ID = 31337;

export const TOKEN_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3' as const;
export const VAULT_ADDRESS = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512' as const;
