import council from "../council-test-entry.mjs";

const origin="https://jonaxi-test.damiendethoor.workers.dev";
const route="/api/p0/council";
const hidden=()=>new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
/**
 * Call this before the unrelated router, only on the regular JONAXI TEST Worker.
 * Reuses AUTH_DB in the worker that already owns it. Deployment configuration
 * must add only the named cross-Worker SQLite binding and the explicit TEST flag.
 * No cookies, secrets or messages are forwarded to a public cross-origin endpoint.
 */
export async function routeCouncilTest(request,env){
 const url=new URL(request.url);
 if(url.pathname!==route)return null;
 if(url.origin!==origin||env.JONAXI_TEST_MODE!=="true"||env.COUNCIL_TEST_GATEWAY!=="isolated-only"||
    !env.AUTH_DB||!env.P0_TEST_LEDGER)return hidden();
 return council.fetch(request,{
  P0_ISOLATED_TEST:"yes",
  P0_TEST_SESSIONS:env.AUTH_DB,
  P0_TEST_LEDGER:env.P0_TEST_LEDGER,
 });
}
