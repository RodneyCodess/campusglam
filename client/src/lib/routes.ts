// URLs for pages that need an id.
//
// The id goes in the query string (/provider?id=7), never in the path
// (/providers/7). Our host (AWS Amplify) only serves files that exist and
// has no "send everything to index.html" rule, so a refresh only works on
// fixed paths that scripts/copy-spa-routes.mjs made a copy for. /provider
// is one of those; /providers/7 can't be.
export const PROVIDER_PATH = "/provider";

export function providerUrl(id: number | string): string {
  return `${PROVIDER_PATH}?${new URLSearchParams({ id: String(id) })}`;
}
