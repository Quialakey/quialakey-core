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
      const type = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".json": "application/json" }[path.extname(file)];
      response.writeHead(200, { "Content-Type": type || "application/octet-stream" });
      response.end(await fs.readFile(file));
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await page.route("**/agency-config.js*", (route) => route.fulfill({
      status: 200,
      contentType: "text/javascript",
      body: 'window.QUIALAKEY_CONFIG = Object.freeze({ agencyId: "entry-photo-test", agencyName: "Test", supabaseUrl: "", supabasePublishableKey: "" });',
    }));
    await page.addInitScript(() => {
      localStorage.setItem("quialakey:entry-photo-test:cles-table-settings-v1", JSON.stringify({ accessLockEnabled: false }));
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => typeof addMovement === "function" && indexedStorageHydrated);

    const result = await page.evaluate(async () => {
      activeRegistry = "transaction";
      saveActiveRegistry();
      keys = loadKeys();
      selectedId = "T3-9";
      selectedSetId = "main";
      beginPendingNewKeyDraft(keys.find((key) => key.id === selectedId));
      const first = pendingNewKeyDraft.sets[0];
      first.photo = "data:image/png;base64,GENERAL1";
      const second = { ...first, id: "second", label: "Jeu 2", photo: "data:image/png;base64,GENERAL2", history: [] };
      pendingNewKeyDraft.sets.push(second);
      pendingNewKeyDraft.owner = "TEST";
      render();
      movementNameInput.value = "Intervenant Test";
      movementPhoneInput.value = "0612345678";
      window.alert = (message) => { window.lastTestAlert = message; };
      const movementPromise = addMovement("in");
      const dialog = document.querySelector(".movement-signature-dialog");
      if (!dialog) { await movementPromise; throw new Error(JSON.stringify({ selectedId, selectedSetId, draft: pendingNewKeyDraft?.id,
        selectedSet: getSelectedSet(), actor: getTypedMovementActor(), activeKeyControlAction,
        selectedArchiveRecord, isConfirmingReturn, alert: window.lastTestAlert,
        archived: getSelectedKey()?.archived, addedDraft: isPendingAddedKeySetDraft(selectedId) })); }
      const photoLabels = [...dialog.querySelectorAll(".movement-photo-set-label")].map((node) => node.textContent);
      const photoButtons = [...dialog.querySelectorAll(".movement-photo-button")].map((node) => node.textContent);
      const input = dialog.querySelectorAll(".movement-photo-input")[0];
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 8;
      canvas.getContext("2d").fillRect(0, 0, 8, 8);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const transfer = new DataTransfer();
      transfer.items.add(new File([blob], "entry.png", { type: "image/png" }));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((resolve) => {
        const timer = setInterval(() => {
          if (!dialog.querySelector(".movement-photo-preview").hidden) {
            clearInterval(timer);
            resolve();
          }
        }, 10);
      });
      dialog.querySelector(".movement-signature-validate").click();
      await movementPromise;
      const saved = keys.find((key) => key.id === selectedId);
      selectedSetId = saved.sets[1].id;
      renderPanel();
      const historyPhoto = [...document.querySelectorAll(".history-movement-photo img")].map((image) => image.getAttribute("src"));
      return { photoLabels, photoButtons,
        photos: saved.sets.map((set) => set.history[0].movementPhoto),
        generalPhotos: saved.sets.map((set) => set.photo), historyPhoto, selectedSetId,
        setIds: saved.sets.map((set) => set.id) };
    });
    assert.deepEqual(result.photoLabels, ["Jeu 1", "Jeu 2"]);
    assert.deepEqual(result.photoButtons, ["Prendre une photo", "Prendre une photo"]);
    assert.ok(result.photos[0].startsWith("data:image/"));
    assert.notEqual(result.photos[0], result.generalPhotos[0]);
    assert.equal(result.photos[1], result.generalPhotos[1]);
    assert.ok(result.historyPhoto.includes(result.generalPhotos[1]), JSON.stringify({ selectedSetId: result.selectedSetId, setIds: result.setIds, historyPhotoCount: result.historyPhoto.length }));
    console.log("New key entry photos: OK");
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
