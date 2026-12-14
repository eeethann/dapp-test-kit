import { parseAbi } from 'viem';

export const tokenAbi = parseAbi([
  'function balanceOf(address account) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function mint(address to, uint256 amount)',
]);

export const vaultAbi = parseAbi([
  'constructor(address token)',
  'function balanceOf(address account) view returns (uint256)',
  'function deposit(uint256 amount)',
  'function withdraw(uint256 amount)',
]);
