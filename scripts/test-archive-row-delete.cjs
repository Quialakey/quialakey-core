const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function main() {
  const root = path.resolve(__dirname, "..");
  const server = http.createServer(async (request, response) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const file = path.resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`);
    if (!file.startsWith(root + path.sep)) return response.writeHead(403).end();
    try {
      const type = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css",
        ".json": "application/json" }[path.extname(file)];
      response.writeHead(200, { "Content-Type": type || "application/octet-stream" });
      response.end(await fs.readFile(file));
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
    const page = await browser.newPage({ serviceWorkers: "block" });
    await page.route("**/agency-config.js*", (route) => route.fulfill({ status: 200,
      contentType: "text/javascript", body: 'window.QUIALAKEY_CONFIG = { agencyId: "archive-test", agencyName: "Test", supabaseUrl: "", supabasePublishableKey: "" };' }));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => indexedStorageHydrated && !document.body.classList.contains("is-access-loading"));
    await page.evaluate(() => {
      const key = normalizeKey({ id: "T2-4", category: "T2", number: 4, owner: "TEST",
        property: "Rue Test", sets: [makeKeySet("main")] });
      archives = [{ id: "archive-delete-test", reason: "removed", archivedAt: new Date().toISOString(), key }];
      saveArchives();
      archivesPanel.hidden = false;
      renderArchivesPanel();
    });
    const row = page.locator("#removedList li.is-clickable");
    assert.equal(await row.count(), 1);
    page.once("dialog", (dialog) => dialog.dismiss());
    await row.click({ modifiers: ["Control"] });
    assert.equal(await row.count(), 1);
    page.once("dialog", (dialog) => dialog.accept());
    await row.click({ modifiers: ["Control"] });
    assert.equal(await row.count(), 0);
    const state = await page.evaluate(() => ({
      visible: loadArchives().some((record) => record.id === "archive-delete-test"),
      tombstone: JSON.parse(getRuntimeStorageValue(getRegistryConfig().archivesStorageKey))
        .some((record) => record.id === "archive-delete-test" && record._quialakeyArchiveDeletedAt),
    }));
    assert.equal(state.visible, false);
    assert.ok(state.tombstone);
    console.log("Ctrl-click removes the archive after confirmation and preserves its deletion marker.");
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
