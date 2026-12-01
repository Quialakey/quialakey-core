const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const vm = require("node:vm");

async function main() {
  const root = path.resolve(__dirname, "..");
  const source = await fs.readFile(path.join(root, "sw.js"), "utf8");
  const { version } = JSON.parse(await fs.readFile(path.join(root, "app-version.json"), "utf8"));
  const manifest = JSON.parse(await fs.readFile(path.join(root, "manifest.webmanifest"), "utf8"));
  const sessionMigration = await fs.readFile(path.join(root, "quialakey-supabase-session-persistante.sql"), "utf8");
  assert.equal(manifest.name, "Quialakey");
  assert.equal(manifest.short_name, "Quialakey");
  const generatedSite = await fs.mkdtemp(path.join(os.tmpdir(), "quialakey-manifest-"));
  try {
    await fs.writeFile(path.join(generatedSite, "agency.json"), JSON.stringify({
      agencyId: "agency-test", agencyName: "Agence Test",
      supabaseUrl: "https://example.supabase.co", supabasePublishableKey: "sb_publishable_test",
    }));
    await fs.writeFile(path.join(generatedSite, "manifest.webmanifest"), JSON.stringify(manifest));
    execFileSync(process.execPath, [path.join(root, "scripts", "configure-agency.mjs"),
      path.join(generatedSite, "agency.json"), generatedSite]);
    const publishedManifest = JSON.parse(await fs.readFile(path.join(generatedSite, "manifest.webmanifest"), "utf8"));
    assert.equal(publishedManifest.name, "Quialakey");
    assert.equal(publishedManifest.short_name, "Quialakey");
  } finally {
    await fs.rm(generatedSite, { recursive: true, force: true });
  }
  assert.match(sessionMigration, /where auth_user_id = \(select auth\.uid\(\)\)/);
  assert.doesNotMatch(sessionMigration, /expires_at\s*>\s*now\(\)/);
  assert.match(sessionMigration, /delete from public\.agency_sessions where agency_id = account\.agency_id/);
  const base = "https://example.test/tableau/";
  const cacheEntries = new Map();
  const cache = {
    match: async (request) => cacheEntries.get(request.url)?.clone(),
    put: async (request, response) => cacheEntries.set(request.url, response.clone()),
  };
  const requestedUrls = [];
  const context = vm.createContext({
    self: { location: { href: `${base}sw.js?v=${version}&agency=test` }, addEventListener() {} },
    URL, Request, Response, AbortController, setTimeout, clearTimeout,
    caches: { open: async () => cache },
    fetch: async (request) => {
      requestedUrls.push(request.url);
      return new Response("new stylesheet", { status: 200 });
    },
  });
  vm.runInContext(source, context);

  const currentRequest = new Request(`${base}styles.css?v=${version}`);
  cacheEntries.set(currentRequest.url, new Response("old stylesheet", { status: 200 }));
  const futureRequest = new Request(`${base}styles.css?v=${version}-next`);
  const response = await context.serveCoreAsset(futureRequest, new URL(futureRequest.url), { waitUntil() {} });
  assert.equal(await response.text(), "new stylesheet");
  assert.deepEqual(requestedUrls, [futureRequest.url]);
  assert.equal(await (await cache.match(futureRequest)).text(), "new stylesheet");
  assert.equal(await (await cache.match(currentRequest)).text(), "old stylesheet");

  const rootRequest = new Request(base);
  cacheEntries.set(rootRequest.url, new Response("<main>tableau</main>", { status: 200 }));
  context.fetch = async () => new Response("<main>attestation</main>", { status: 200 });
  const receiptRequest = new Request(`${base}receipt.html?v=${version}`);
  const receipt = await context.serveNavigation(receiptRequest, new URL(receiptRequest.url), { waitUntil() {} });
  assert.equal(await receipt.text(), "<main>attestation</main>");
  assert.equal(await (await cache.match(rootRequest)).text(), "<main>tableau</main>");
  assert.equal(await (await cache.match(receiptRequest)).text(), "<main>attestation</main>");

  context.fetch = async () => { throw new Error("offline"); };
  const uncachedReceipt = new Request(`${base}receipt.html?v=uncached`);
  await assert.rejects(context.serveNavigation(uncachedReceipt, new URL(uncachedReceipt.url), { waitUntil() {} }),
    /Page indisponible/);

  context.fetch = async () => new Response("<main>nouveau tableau</main>", { status: 200 });
  const freshRoot = await context.serveNavigation(rootRequest, new URL(rootRequest.url), { waitUntil() {} });
  assert.equal(await freshRoot.text(), "<main>nouveau tableau</main>");
  assert.equal(await (await cache.match(rootRequest)).text(), "<main>nouveau tableau</main>");
  const indexRequest = new Request(`${base}index.html?v=${version}`);
  await context.serveNavigation(indexRequest, new URL(indexRequest.url), { waitUntil() {} });
  assert.equal(await (await cache.match(rootRequest)).text(), "<main>nouveau tableau</main>");
  context.fetch = async () => { throw new Error("offline"); };
  const offlineRoot = await context.serveNavigation(rootRequest, new URL(rootRequest.url), { waitUntil() {} });
  assert.equal(await offlineRoot.text(), "<main>nouveau tableau</main>");
  console.log("Versioned assets and receipt navigation keep the table cache intact.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
