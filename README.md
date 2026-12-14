# dapp-test-kit

[![Tests](https://github.com/eeethann/dapp-test-kit/actions/workflows/tests.yml/badge.svg)](https://github.com/eeethann/dapp-test-kit/actions/workflows/tests.yml)
[![MetaMask](https://github.com/eeethann/dapp-test-kit/actions/workflows/metamask.yml/badge.svg)](https://github.com/eeethann/dapp-test-kit/actions/workflows/metamask.yml)

End-to-end tests for a dapp front end, using Playwright, a mock wallet, a local chain and the real MetaMask extension.

Testing a dapp is awkward because the wallet sits outside the page: it is a browser extension with its own popups, and the person can reject, speed up or cancel anything they are asked to sign. This kit shows one way to test those flows quickly and without flakiness. It contains a small sample dapp and the suites that cover it.

## What it covers

| Area | Cases |
|---|---|
| Connecting | connects and shows balances; the person rejects; connects after a rejection |
| Networks | wallet on another network; switching; rejecting the switch; network changes while connected |
| Transactions | approve then deposit; withdraw; the person rejects a transaction |
| Failures before sending | deposit without approval; amount above the balance; withdrawal above the deposit; zero amount |
| Waiting transactions | shown as waiting until a block arrives; buttons locked meanwhile; never confirmed |
| Replaced transactions | sped up in the wallet; cancelled in the wallet |
| Failures after sending | a transaction that reverts on chain |
| Real MetaMask | connect through the approval screen; approve and deposit; reject a transaction |

Money-moving tests check the result twice: what the page shows, and what the chain holds, read directly.

## Two suites, two questions

**The mock-wallet suite** (`tests/`, 21 tests, about five seconds) asks: does the dapp behave correctly in every situation a wallet can put it in?

- **Local chain.** Each Playwright worker starts its own [anvil](https://book.getfoundry.sh/anvil/) chain and deploys the contracts. The chain is put back to its starting state before every test, so tests run in parallel and in any order.
- **Mock wallet.** The page gets a `window.ethereum` that passes each request to the test process, which signs with a local test account. The dapp's real wallet code runs; only the extension and its popups are replaced. A test decides in advance what the person would do, for example `wallet.rejectNext('eth_sendTransaction')` or `wallet.cancelPending()`.
- **Control of time and blocks.** A test can stop new blocks (`chain.holdBlocks()`), produce one (`chain.mineBlock()`), and move the page's clock forward, so slow and stuck transactions are tested in milliseconds and without sleeping.

**The MetaMask suite** (`tests-metamask/`, 3 tests, under a minute) asks: does the dapp still work with the wallet people actually use? It installs the real extension with [dAppwright](https://github.com/TenKeyLabs/dappwright) and clicks through MetaMask's own screens. It is deliberately small, because every test through the extension is slower and depends on screens this repo does not control.

Both suites share the page object, the chain setup and the contracts. Each test carries a criticality tag (`@C0` to `@C2`), so a quick run can take only the most critical cases.

## TypeScript and JavaScript

The suites are written in TypeScript. A few of the same tests are also written in plain JavaScript (`tests-js/`), using the same fixtures, to show the difference side by side.

## Running it

You need Node.js 22 or newer and [Foundry](https://book.getfoundry.sh/getting-started/installation).

```sh
npm ci
npx playwright install chromium
npm test                # builds the contracts and the dapp, then runs the mock-wallet suite
npm run test:c0         # only the most critical cases
npm run test:ts         # only the TypeScript tests
npm run test:js         # only the JavaScript tests
npm run test:metamask   # the suite against the real MetaMask extension
npm run report          # builds an Allure report in allure-report/ from the last run
```

The MetaMask suite downloads the extension on first use. Set `METAMASK_VERSION=latest` to try the newest release instead of the pinned one, or `HEADED=1` to watch it.

To look at the sample dapp yourself, start a chain with `anvil`, then run `npm run app:dev`. Without a wallet in the browser the page says so; the tests supply one.

## Continuous integration

Every push and pull request runs the type check and the mock-wallet suite on GitHub Actions, and the [latest test report](https://eeethann.github.io/dapp-test-kit/) is published from the main branch. The MetaMask suite runs in its own workflow on every push to main and once a week, so a new MetaMask release that breaks the flow shows up without a code change.

The workflows store no secrets, their token can only read the code, and each action is pinned to an exact commit.

## Layout

```
app/              the sample dapp (TypeScript, viem, no framework)
contracts/        a test token and a vault (Solidity)
shared/           contract addresses and interfaces used by the dapp and the tests
support/          chain setup, mock wallet, fixtures, page object
tests/            the mock-wallet suite, in TypeScript
tests-js/         part of it again, in JavaScript
tests-metamask/   the suite against the real MetaMask extension
```
