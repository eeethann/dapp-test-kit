/** Where the sample dapp is served during a test run. */
export const APP_PORT = Number(process.env.APP_PORT ?? 4173);
export const APP_URL = `http://127.0.0.1:${APP_PORT}`;
