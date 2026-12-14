# dapp-test-kit

[![Tests](https://github.com/eeethann/dapp-test-kit/actions/workflows/tests.yml/badge.svg)](https://github.com/eeethann/dapp-test-kit/actions/workflows/tests.yml)
[![MetaMask](https://github.com/eeethann/dapp-test-kit/actions/workflows/metamask.yml/badge.svg)](https://github.com/eeethann/dapp-test-kit/actions/workflows/metamask.yml)

End-to-end tests for a dapp front end, using Playwright, a mock wallet, a local chain and the real MetaMask extension.

Testing a dapp is awkward because the wallet sits outside the page: it is a browser extension with its own popups, and the person can reject, speed up or cancel anything they are asked to sign. This kit shows one way to test those flows quickly and without flakiness. It contains a small sample dapp and the suites that cover it.

![One test run, step by step: two mock wallets, a rejected approval, a deposit that waits and is sped up](docs/demo.gif)

Each frame shows the sample dapp and, underneath, the line of test code that produced it.

## What it covers

| Area | Cases |
|---|---|
| Connecting | connects and shows balances; the person rejects; connects after a rejection; access removed in the wallet |
| Several wallets | a wallet that only announces itself; choosing between two; transactions go only to the chosen one; a wallet that appears late; a wallet that announces twice; changing wallet |
| Networks | wallet on another network; switching; rejecting the switch; network changes while connected |
| Transactions | approve then deposit; withdraw; the person rejects a transaction |
| Failures before sending | deposit without approval; amount above the balance; withdrawal above the deposit; zero amount |
| Waiting transactions | shown as waiting until a block arrives; buttons locked meanwhile; never confirmed |
| Replaced transactions | sped up in the wallet; cancelled in the wallet |
| Failures after sending | a transaction that reverts on chain |
| Real MetaMask | connect through the approval screen; approve and deposit; reject a transaction |

Money-moving tests check the result twice: what the page shows, and what the chain holds, read directly.

## Two suites, two questions

**The mock-wallet suite** (`tests/`, 28 tests, under ten seconds) asks: does the dapp behave correctly in every situation a wallet can put it in?

- **Local chain.** Each Playwright worker starts its own [anvil](https://book.getfoundry.sh/anvil/) chain and deploys the contracts. The chain is put back to its starting state before every test, so tests run in parallel and in any order.
- **Mock wallet.** The page gets a `window.ethereum` that passes each request to the test process, which signs with a local test account. The dapp's real wallet code runs; only the extension and its popups are replaced. A test decides in advance what the person would do, for example `wallet.rejectNext('eth_sendTransaction')` or `wallet.cancelPending()`.
- **Several wallets at once.** A mock wallet can also announce itself the way current wallets do ([EIP-6963](https://eips.ethereum.org/EIPS/eip-6963)), and a test can put two of them in one page with different accounts. That covers the wallet list, and checks that a wallet the person did not choose is never asked for anything.
- **Control of time and blocks.** A test can stop new blocks (`chain.holdBlocks()`), produce one (`chain.mineBlock()`), and move the page's clock forward, so slow and stuck transactions are tested in milliseconds and without sleeping.

**The MetaMask suite** (`tests-metamask/`, 3 tests, under a minute) asks: does the dapp still work with the wallet people actually use? It installs the real extension with [dAppwright](https://github.com/TenKeyLabs/dappwright) and clicks through MetaMask's own screens. It is deliberately small, because every test through the extension is slower and depends on screens this repo does not control.

Both suites share the page object, the chain setup and the contracts. Each test carries a criticality tag (`@C0` to `@C2`), so a quick run can take only the most critical cases.

## Design decisions

**A mock wallet for most tests, the real one for a few.** A test through the MetaMask extension takes seconds, and can break when MetaMask changes a screen. A test through the mock wallet takes about half a second and only breaks when the dapp does. So the mock covers every case, and three tests through the real extension confirm that the mock still behaves like the real thing.

**The mock replaces the wallet, not the dapp's wallet code.** The dapp calls `request()` on a provider exactly as it would in a person's browser. Mocking one level higher, inside the dapp, would be simpler and would leave the code most likely to break untested.

**The wallet signs in the test process, not in the page.** The page passes each request out to the test, which signs it and sends it to the chain. The test therefore sees every request the dapp made, and can assert on what was not asked: no transaction request after a zero amount, nothing sent to the wallet that was not chosen.

**One chain per worker, put back before every test.** Starting a chain for each test would be slow; sharing one chain would make tests depend on each other. Each worker starts one chain, saves its state after setup and returns to that state before each test. The suite is run ten times over before a change is called stable, since one pass does not show a test that fails one time in twenty.

**No sleeping and no retries.** A slow network is made by stopping blocks, and a timeout is reached by moving the page's clock, so a "stuck for a minute" case runs in milliseconds. Retries are off, because a retry that passes hides the flaky test it was meant to report.

**Two checks for anything that moves money.** A page can show the right number for the wrong reason, for example a stale value. Tests that move tokens check what the page shows and then read the balance from the chain directly.

**The MetaMask suite checks changes, not totals.** MetaMask keeps its own record of the account's transactions. Returning the chain to an earlier state underneath it leaves the two out of step, so that suite never resets the chain and asserts on how much a balance changed.

**What the wallet tells the page is treated as untrusted.** A wallet's name comes from whatever extension is installed. The dapp shows it as text, never as markup, and ignores an announcement that is missing its id, its name or its provider.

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
docs/             the picture at the top of this page
shared/           contract addresses and interfaces used by the dapp and the tests
support/          chain setup, mock wallet, fixtures, page object
tests/            the mock-wallet suite, in TypeScript
tests-js/         part of it again, in JavaScript
tests-metamask/   the suite against the real MetaMask extension
```
