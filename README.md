# dapp-test-kit

[![Tests](https://github.com/eeethann/dapp-test-kit/actions/workflows/tests.yml/badge.svg)](https://github.com/eeethann/dapp-test-kit/actions/workflows/tests.yml)

End-to-end tests for a dapp front end, using Playwright, a mock wallet and a local chain.

Testing a dapp is awkward because the wallet sits outside the page: it is a browser extension with its own popups, and the person can reject any request. This kit shows one way to test those flows quickly and without flakiness. It contains a small sample dapp and the test suite that covers it.

## What it covers

| Area | Cases |
|---|---|
| Connecting | connects and shows balances; the person rejects; connects after a rejection |
| Networks | wallet on another network; switching; rejecting the switch; network changes while connected |
| Transactions | approve then deposit; withdraw; the person rejects a transaction |
| Failures | deposit without approval; amount above the balance; withdrawal above the deposit; zero amount |

Money-moving tests check the result twice: what the page shows, and what the chain holds, read directly.

## How it works

- **Local chain.** Each Playwright worker starts its own [anvil](https://book.getfoundry.sh/anvil/) chain and deploys the contracts. The chain is put back to its starting state before every test, so tests run in parallel and in any order.
- **Mock wallet.** The page gets a `window.ethereum` that passes each request to the test process, which signs with a local test account. The dapp's real wallet code runs; only the extension and its popups are replaced. A test decides in advance what the person would press, for example `wallet.rejectNext('eth_sendTransaction')`.
- **Page object and fixtures.** Tests ask for `dapp`, `wallet` and `chain` and get them ready to use.
- **Tags.** Each test carries a suite tag (`@stable`) and a criticality tag (`@C0` to `@C2`), so a quick run can take only the most critical cases.

The mock wallet does not prove that a real wallet extension works with the dapp. A small suite against the real MetaMask extension is planned for that.

## TypeScript and JavaScript

The suite is written in TypeScript (`tests/`). A few of the same tests are also written in plain JavaScript (`tests-js/`), using the same fixtures, to show the difference side by side.

## Running it

You need Node.js 22 or newer and [Foundry](https://book.getfoundry.sh/getting-started/installation).

```sh
npm ci
npx playwright install chromium
npm test            # builds the contracts and the dapp, then runs everything
npm run test:c0     # only the most critical cases
npm run test:ts     # only the TypeScript suite
npm run test:js     # only the JavaScript suite
npm run report      # builds an Allure report in allure-report/ from the last run
```

Every push and pull request runs the type check and the whole suite on GitHub Actions, and the [latest test report](https://eeethann.github.io/dapp-test-kit/) is published from the main branch. The workflow uses no secrets, its token can only read the code, and each action is pinned to an exact commit.

To look at the sample dapp yourself, start a chain with `anvil`, then run `npm run app:dev`. Without a wallet in the browser the page says so; the tests supply one.

## Layout

```
app/          the sample dapp (TypeScript, viem, no framework)
contracts/    a test token and a vault (Solidity)
shared/       contract addresses and interfaces used by the dapp and the tests
support/      chain setup, mock wallet, fixtures, page object
tests/        the suite, in TypeScript
tests-js/     part of the suite, in JavaScript
```

## Status

Working: the sample dapp, the mock-wallet suite and the CI run. Planned: stuck and replaced transactions, and a smoke suite against the real MetaMask extension.
