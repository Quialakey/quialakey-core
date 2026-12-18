const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function main() {
  const root = path.resolve(__dirname, "..");
  const server = http.createServer(async (request, response) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const file = path.resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`);
    if (!file.startsWith(root + path.sep)) return response.writeHead(403).end();
    try {
      const type = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css",
        ".json": "application/json", ".webp": "image/webp" }[path.extname(file)];
      const contents = await fs.readFile(file);
      response.writeHead(200, { "Content-Type": type || "application/octet-stream" });
      response.end(contents);
    } catch { if (!response.headersSent) response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
    const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: "block" });
    const page = await context.newPage();
    await page.route("**/agency-config.js*", (route) => route.fulfill({ status: 200,
      contentType: "text/javascript", body: 'window.QUIALAKEY_CONFIG = { agencyId: "receipt-test", agencyName: "Test", supabaseUrl: "", supabasePublishableKey: "" };' }));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => indexedStorageHydrated && !document.body.classList.contains("is-access-loading"));
    await page.evaluate(() => {
      const current = normalizeKey({ id: "T2-7", category: "T2", number: 7, owner: "LEBAILLY",
        property: "Rue Test", sets: [makeKeySet("main")] });
      const old = normalizeKey({ id: "T2-7", category: "T2", number: 7, owner: "MARTINEZ",
        property: "Rue Test", sets: [{ ...makeKeySet("main"), history: [
          { id: "old-out", type: "out", person: "Manon DEMOYEN", date: "17/12/2026 12:20" },
        ] }] });
      setRuntimeStorageValue(registryConfig.transaction.keysStorageKey, JSON.stringify([current]));
      setRuntimeStorageValue(registryConfig.transaction.archivesStorageKey, JSON.stringify([
        { id: "old-archive", reason: "removed", archivedAt: "2026-12-17T12:30:00Z", key: old },
      ]));
      setRuntimeStorageValue(appActivityLogStorageKey, JSON.stringify([
        { id: "activity-old-out", action: "Sorti", date: "2026-12-17T11:20:00Z",
          title: "T2 #7 - MARTINEZ - Jeu 1", details: "Manon DEMOYEN", registry: "transaction",
          keyId: "T2-7", setId: "main", movementId: "old-out" },
      ]));
      renderGlobalHistoryPanel("transaction");
      globalHistoryPanel.hidden = false;
    });
    await page.locator('#globalHistoryList li[data-history-movement-id="old-out"]').click();
    assert.equal(await page.evaluate(() => selectedArchiveRecord?.id), "old-archive");
    await page.evaluate(() => {
      renderGlobalHistoryPanel("transaction");
      globalHistoryPanel.hidden = false;
      const row = globalHistoryList.querySelector('li[data-history-movement-id="old-out"]');
      row.dataset.historyMovementId = "missing-old-movement";
    });
    await page.locator('#globalHistoryList li[data-history-movement-id="missing-old-movement"]').click();
    assert.equal(await page.evaluate(() => selectedArchiveRecord?.id), "old-archive");
    await page.evaluate(() => {
      setRuntimeStorageValue(registryConfig.transaction.archivesStorageKey, "[]");
      archives = [];
      selectedArchiveRecord = null;
      renderGlobalHistoryPanel("transaction");
      globalHistoryPanel.hidden = false;
    });
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator('#globalHistoryList li[data-history-movement-id="old-out"]').click();
    assert.equal(await page.evaluate(() => globalHistoryPanel.hidden), false);

    const popupPromise = page.waitForEvent("popup");
    await page.evaluate(() => {
      const key = normalizeKey({ id: "T2-1", category: "T2", number: 1, owner: "TEST",
        property: "1 rue Test", sets: [{ ...makeKeySet("main"), history: [
          { id: "pdf-out", type: "out", person: "Test", date: "17/12/2026 14:00" },
        ] }] });
      openMovementReceipt(key, key.sets[0], key.sets[0].history[0]);
    });
    const popup = await popupPromise;
    await popup.locator("body > .receipt-page").waitFor();
    const underlineStyles = await popup.evaluate(() => [
      document.querySelector(".receipt-evidence-frame h3"),
    ].map((node) => ({ decoration: getComputedStyle(node).textDecorationLine,
      border: getComputedStyle(node).borderBottomWidth,
      gap: getComputedStyle(node).paddingBottom })));
    assert.deepEqual(underlineStyles, [
      { decoration: "none", border: "1px", gap: "0px" },
    ]);
    assert.equal(await popup.locator(".receipt-stamp-group").count(), 0);
    await popup.locator(".receipt-share-button:not(:disabled)").waitFor();
    await popup.evaluate(() => {
      Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
    });
    const pdfCheck = await popup.evaluate(async () => {
      try { return { size: (await window.__receiptPdfPromise).size }; }
      catch (error) { return { error: String(error), stack: error.stack }; }
    });
    assert.ok(pdfCheck.size > 10000, JSON.stringify(pdfCheck));
    const downloadPromise = popup.waitForEvent("download");
    await popup.locator(".receipt-share-button").click();
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), "Attestation de remise de jeu de clés - T2 #1 - 1 Rue Test.pdf");
    assert.equal(await popup.title(), "Attestation de remise de jeu de clés - T2 #1 - 1 Rue Test");
    const pdf = await fs.readFile(await download.path());
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.ok(pdf.length > 10000);
    const pdfInfo = execFileSync("pdfinfo", [await download.path()], { encoding: "utf8" });
    assert.match(pdfInfo, /Pages:\s+1\b/);
    assert.match(pdfInfo, /Page size:\s+595\.28 x 841\.89 pts \(A4\)/);
    await popup.evaluate(() => {
      Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: async (options) => {
        window.__saveAs = { name: options.suggestedName, activated: navigator.userActivation.isActive };
        return { createWritable: async () => ({
          write: async (file) => { window.__saveAs.size = file.size; },
          close: async () => { window.__saveAs.closed = true; },
        }) };
      } });
    });
    await popup.locator(".receipt-share-button:not(:disabled)").click();
    await popup.waitForFunction(() => window.__saveAs?.closed);
    const savedAs = await popup.evaluate(() => window.__saveAs);
    assert.equal(savedAs.name, "Attestation de remise de jeu de clés - T2 #1 - 1 Rue Test.pdf");
    assert.equal(savedAs.activated, true);
    assert.ok(savedAs.size > 10000);
    await popup.close();
    const groupedPopupPromise = page.waitForEvent("popup");
    await page.evaluate(() => {
      const photo = (index) => {
        const canvas = document.createElement("canvas");
        canvas.width = 120;
        canvas.height = 180;
        const context = canvas.getContext("2d");
        context.fillStyle = ["#c74747", "#e4ad43", "#487fbc", "#54a475"][index];
        context.fillRect(0, 0, 120, 180);
        context.fillStyle = "#ffffff";
        context.font = "bold 36px Arial";
        context.fillText(`Jeu ${index + 1}`, 8, 92);
        return canvas.toDataURL("image/png");
      };
      const sets = ["main", "double", "triple", "quad"].map((id, index) => ({
        ...makeKeySet(id), history: [{ id: `history-${1797588000000 + index}-entry`,
          type: "in", returnReason: "created", person: "Agence Test", phone: "05 00 00 00 00",
          date: "18/12/2026 10:00", signature: "", movementPhoto: photo(index) }],
      }));
      sets.push({ ...makeKeySet("fifth"), history: [{ id: "history-1797674400000-entry",
        type: "in", returnReason: "created", person: "Agence Test", phone: "05 00 00 00 00",
        date: "19/12/2026 10:00", signature: "", movementPhoto: photo(0) }] });
      const key = normalizeKey({ id: "T3-13", category: "T3", number: 13, owner: "TEST",
        property: "12 rue Test", sets });
      window.__initialReceiptCounts = [2, 3, 4].map((count) => {
        const subset = { ...key, sets: key.sets.slice(0, count) };
        return getReceiptInitialEntries(subset, subset.sets[count - 1], subset.sets[count - 1].history[0]).length;
      });
      openMovementReceipt(key, key.sets[2], key.sets[2].history[0]);
    });
    assert.deepEqual(await page.evaluate(() => window.__initialReceiptCounts), [2, 3, 4]);
    const groupedPopup = await groupedPopupPromise;
    await groupedPopup.locator("body > .receipt-page").waitFor();
    await groupedPopup.locator(".receipt-share-button:not(:disabled)").waitFor();
    assert.equal(await groupedPopup.locator(".receipt-in h2").textContent(), "Entrée des 4 jeux de clés");
    assert.equal(await groupedPopup.locator(".receipt-initial-photos img").count(), 4);
    assert.equal(await groupedPopup.locator(".receipt-initial-evidence h3").count(), 5);
    assert.match(await groupedPopup.locator(".receipt-property").textContent(), /4 jeux de clés/);
    const groupedPdfSize = await groupedPopup.evaluate(async () => (await window.__receiptPdfPromise).size);
    assert.ok(groupedPdfSize > 10000);
    await groupedPopup.evaluate(() => Object.defineProperty(window, "showSaveFilePicker", {
      configurable: true, value: undefined,
    }));
    const groupedDownloadPromise = groupedPopup.waitForEvent("download");
    await groupedPopup.locator(".receipt-share-button").click();
    const groupedDownload = await groupedDownloadPromise;
    const groupedPdfInfo = execFileSync("pdfinfo", [await groupedDownload.path()], { encoding: "utf8" });
    assert.match(groupedPdfInfo, /Pages:\s+1\b/);
    assert.match(groupedPdfInfo, /Page size:\s+595\.28 x 841\.89 pts \(A4\)/);
    await groupedPopup.close();
    await page.evaluate(() => {
      const originalMatchMedia = window.matchMedia.bind(window);
      window.matchMedia = (query) => query === "(pointer: coarse)"
        ? { matches: true, media: query, addListener() {}, removeListener() {} }
        : originalMatchMedia(query);
      Object.defineProperty(navigator, "canShare", { configurable: true,
        value: ({ files }) => files.length === 1 && files[0].type === "application/pdf" });
      Object.defineProperty(navigator, "share", { configurable: true,
        value: async ({ files }) => { window.__sharedPdf = { name: files[0].name, type: files[0].type }; } });
      const key = normalizeKey({ id: "T2-1", category: "T2", number: 1, owner: "TEST",
        property: "1 rue Test", sets: [{ ...makeKeySet("main"), history: [
          { id: "pdf-out", type: "out", person: "Test", date: "17/12/2026 14:00" },
        ] }] });
      openMovementReceipt(key, key.sets[0], key.sets[0].history[0]);
    });
    await page.locator(".receipt-preview-share-button:not(:disabled)").click();
    await page.waitForFunction(() => Boolean(window.__sharedPdf));
    assert.deepEqual(await page.evaluate(() => window.__sharedPdf), {
      name: "Attestation de remise de jeu de clés - T2 #1 - 1 Rue Test.pdf", type: "application/pdf",
    });
    assert.equal(await page.evaluate(() => getReceiptFileBaseName({ category: "T3", number: 13,
      property: "12 Rue Fabre D'Eglantine" })),
    "Attestation de remise de jeu de clés - T3 #13 - 12 Rue Fabre D'Eglantine");
    console.log("History navigation and A4 PDF sharing work on desktop and touch devices.");
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
