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
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
    const page = await browser.newPage({ serviceWorkers: "block" });
    await page.route("**/agency-config.js*", (route) => route.fulfill({
      status: 200,
      contentType: "text/javascript",
      body: 'window.QUIALAKEY_CONFIG = { agencyId: "history-group-test", agencyName: "Test", supabaseUrl: "", supabasePublishableKey: "" };',
    }));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => indexedStorageHydrated && !document.body.classList.contains("is-access-loading"));
    await page.evaluate(() => {
      const movement = (id, date, reason = "created") => ({
        id: `history-${id}-test`, type: "in", returnReason: reason,
        date, person: "Soraya EL YACOUBI", phone: "06 81 17 45 53",
      });
      const key = (number, ids, dates, reasons = []) => ({
        id: `T2-${number}`, category: "T2", number, owner: "MORTEVEILLE", property: "Rue Test",
        sets: ids.map((id, index) => ({
          ...makeKeySet(["main", "double", "triple", "quad"][index]),
          history: [movement(id, dates[index], reasons[index])],
        })),
      });
      setRuntimeStorageValue(registryConfig.location.keysStorageKey, JSON.stringify([
        key(4, [1793372535017, 1793372535015], ["30/10/2026 16:02", "30/10/2026 16:02"]),
        key(5, [1793372535017, 1793372540015], ["30/10/2026 16:02", "30/10/2026 16:02"]),
        key(6, [1793372535017, 1793372535015], ["30/10/2026 16:02", "30/10/2026 16:02"], ["returned", "returned"]),
        key(7, [1793372535017, 1793372535018, 1793372535019],
          ["30/10/2026 16:02", "30/10/2026 16:02", "30/10/2026 16:02"]),
        key(8, [1793372535017, 1793372535018, 1793372535019, 1793372535020],
          ["30/10/2026 16:02", "30/10/2026 16:02", "30/10/2026 16:02", "30/10/2026 16:02"]),
      ]));
      setRuntimeStorageValue(appActivityLogStorageKey, JSON.stringify([
        ...["main", "double"].map((setId, index) => ({
          id: `activity-entry-${setId}`, date: "2026-10-30T15:02:15.077Z", action: "Entré",
          title: `T2 #4 - MORTEVEILLE - Jeu ${index + 1}`,
          details: "Soraya EL YACOUBI | 06 81 17 45 53", registry: "location",
          keyId: "T2-4", setId, movementId: `history-${index ? 1793372535015 : 1793372535017}-test`,
        })),
        { id: "activity-add", date: "2026-10-30T15:02:15.077Z", action: "Ajout jeu",
          title: "T2 #4 - MORTEVEILLE", details: "2 jeux au total", registry: "location" },
        { id: "activity-create", date: "2026-10-30T15:02:15.076Z", action: "Création fiche",
          title: "T2 #4 - MORTEVEILLE", details: "MORTEVEILLE - Rue Test", registry: "location" },
      ]));
      renderGlobalHistoryItems(globalHistoryList, "location");
    });
    const rows = await page.locator("#globalHistoryList li").evaluateAll((items) => items.map((item) => ({
      keyId: item.dataset.historyKeyId,
      title: item.querySelector("strong")?.textContent,
      meta: item.querySelector("small")?.textContent,
      groupedIds: item.dataset.groupedHistoryIds,
    })));
    const grouped = rows.filter((row) => row.keyId === "T2-4" && row.title.includes("Entré"));
    assert.equal(grouped.length, 1);
    assert.equal(grouped[0].title, "T2 #4 - Entré - Location - MORTEVEILLE - Jeu 1 et 2");
    assert.match(grouped[0].meta, /30\/10\/2026 16:02 - Soraya EL YACOUBI - 06 81 17 45 53/);
    assert.equal(JSON.parse(grouped[0].groupedIds).length, 5);
    assert.equal(rows.filter((row) => row.keyId === "T2-5").length, 2);
    assert.equal(rows.filter((row) => row.keyId === "T2-6").length, 2);
    assert.equal(rows.find((row) => row.keyId === "T2-7")?.title,
      "T2 #7 - Entré - Location - MORTEVEILLE - Jeu 1, 2 et 3");
    assert.equal(rows.find((row) => row.keyId === "T2-8")?.title,
      "T2 #8 - Entré - Location - MORTEVEILLE - Jeu 1, 2, 3 et 4");

    await page.evaluate(() => { globalHistoryPanel.hidden = false; });
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator('#globalHistoryList li[data-history-key-id="T2-4"][data-grouped-history-ids]').click({ modifiers: ["Control"] });
    assert.equal(await page.locator('#globalHistoryList li[data-history-key-id="T2-4"][data-history-action="in"]').count(), 0);
    await page.evaluate(() => {
      for (const [registry, keyId, status, owner, actor, phone, archivedAt] of [
        ["location", "T2-15", "Loué", "GASTON", "Soraya EL YACOUBI", "06 81 17 45 53", "2026-12-10T08:50:00Z"],
        ["transaction", "T3-12", "Compromis", "ANDRIEU", "Jean DALGIER", "06 12 15 09 55", "2026-12-07T12:45:00Z"],
      ]) {
        const [category, number] = keyId.split("-");
        const key = { id: keyId, category, number: Number(number), owner, property: "Rue Test",
          sets: [{ ...makeKeySet("main"), history: [{
            id: `history-${keyId}`, type: "rented", person: actor, phone,
            date: formatArchiveDate(archivedAt),
          }] }] };
        const config = registryConfig[registry];
        setRuntimeStorageValue(config.archivesStorageKey, JSON.stringify([
          { id: `archive-${keyId}`, reason: "rented", archivedAt, key },
          { id: `archive-${keyId}-duplicate`, reason: "rented", archivedAt, key },
          { id: `archive-${keyId}-next-day`, reason: "rented",
            archivedAt: new Date(Date.parse(archivedAt) + 86400000).toISOString(), key },
        ]));
        const activities = loadActivityLog();
        activities.push({ id: `activity-${keyId}`, date: new Date(Date.parse(archivedAt) - 60000).toISOString(),
          action: status, title: keyId.replace("-", " #"),
          details: `${owner} - Rue Test - ${actor}`, registry, keyId });
        setRuntimeStorageValue(appActivityLogStorageKey, JSON.stringify(activities));
      }
      renderGlobalHistoryItems(globalHistoryList);
    });
    const archiveRows = await page.locator('#globalHistoryList li[data-history-action="signed"]').evaluateAll((items) =>
      items.filter((item) => ["T2-15", "T3-12"].includes(item.dataset.historyKeyId))
        .map((item) => ({ keyId: item.dataset.historyKeyId, title: item.querySelector("strong")?.textContent,
          meta: item.querySelector("small")?.textContent, registry: item.dataset.historyRegistry,
          archiveId: item.dataset.historyArchiveId })));
    assert.equal(archiveRows.filter((row) => row.keyId === "T2-15").length, 2);
    assert.equal(archiveRows.filter((row) => row.keyId === "T3-12").length, 2);
    assert.equal(archiveRows.filter((row) => row.keyId === "T2-15" && row.meta.startsWith("10/12/2026")).length, 1);
    assert.equal(archiveRows.filter((row) => row.keyId === "T3-12" && row.meta.startsWith("07/12/2026")).length, 1);
    assert.equal(archiveRows.find((row) => row.keyId === "T2-15")?.title, "T2 #15 - Loué - GASTON");
    assert.equal(archiveRows.find((row) => row.keyId === "T3-12")?.title, "T3 #12 - Compromis - ANDRIEU");
    assert.match(archiveRows.find((row) => row.keyId === "T2-15")?.meta || "", /Soraya EL YACOUBI - 06 81 17 45 53/);
    assert.match(archiveRows.find((row) => row.keyId === "T3-12")?.meta || "", /Jean DALGIER - 06 12 15 09 55/);
    const undoResult = await page.evaluate(async () => {
      activeRegistry = "location";
      saveActiveRegistry();
      const config = registryConfig.location;
      const key = { id: "T2-20", category: "T2", number: 20, owner: "TEST UNDO", property: "Rue Test",
        sets: [{ ...makeKeySet("main"), history: [] }] };
      const beforeKeys = [...loadKeysForRegistry("location"), key];
      setRuntimeStorageValue(config.keysStorageKey, JSON.stringify(beforeKeys));
      keys = loadKeysForRegistry("location");
      selectedId = key.id;
      selectedSetId = "main";
      rememberUndoStep();
      const archivedAt = "2026-12-10T10:00:00Z";
      const archive = { id: "archive-undo", reason: "rented", archivedAt, key };
      setRuntimeStorageValue(config.archivesStorageKey, JSON.stringify([...loadArchives(), archive]));
      logActivity("Loué", "T2 #20", "TEST UNDO - Rue Test - Conseiller Test", { keyId: key.id });
      const activityBeforeUndo = getRuntimeStorageValue(appActivityLogStorageKey);
      setRuntimeStorageValue(config.keysStorageKey, JSON.stringify(beforeKeys.filter((item) => item.id !== key.id)));
      await undoPreviousStep();
      setRuntimeStorageValue(appActivityLogStorageKey,
        mergeActivityLogValues(getRuntimeStorageValue(appActivityLogStorageKey), activityBeforeUndo));
      renderGlobalHistoryItems(globalHistoryList, "location");
      const locationRows = [...globalHistoryList.querySelectorAll("li")]
        .filter((item) => item.dataset.historyKeyId === key.id).length;
      renderGlobalHistoryItems(globalHistoryList);
      return { locationRows, globalRows: [...globalHistoryList.querySelectorAll("li")]
        .filter((item) => item.dataset.historyKeyId === key.id).length,
        archivePresent: loadArchives().some((item) => item.id === archive.id),
        keyRestored: loadKeysForRegistry("location").some((item) => item.id === key.id),
        keyHistoryRows: loadKeysForRegistry("location").find((item) => item.id === key.id)?.sets[0].history.length,
        hiddenActivity: [...loadHiddenGlobalHistoryIds()].some((id) => id.startsWith("activity:activity-")) };
    });
    assert.deepEqual(undoResult, { locationRows: 0, globalRows: 0, archivePresent: false,
      keyRestored: true, keyHistoryRows: 0, hiddenActivity: true });
    const undoneMovementResult = await page.evaluate(() => {
      const config = registryConfig.location;
      const key = { id: "T2-21", category: "T2", number: 21, owner: "SORTIE TEST", property: "Rue Test",
        sets: [{ ...makeKeySet("main"), history: [
          { id: "history-undo", type: "in", returnReason: "undo-checkout", undoOfMovementId: "history-out",
            date: "10/12/2026 12:00", person: "Conseiller Test" },
          { id: "history-out", type: "out", date: "10/12/2026 11:59", person: "Conseiller Test" },
        ] }] };
      setRuntimeStorageValue(config.keysStorageKey,
        JSON.stringify([...loadKeysForRegistry("location"), key]));
      renderGlobalHistoryItems(globalHistoryList, "location");
      return { rows: [...globalHistoryList.querySelectorAll("li")].filter((item) => item.dataset.historyKeyId === key.id).length,
        keyHistoryRows: getVisibleHistoryMovements(key.sets[0].history).length };
    });
    assert.deepEqual(undoneMovementResult, { rows: 0, keyHistoryRows: 0 });
    const cancellationRows = await page.evaluate(() => {
      setRuntimeStorageValue(appActivityLogStorageKey, JSON.stringify([
        { id: "cancel-1", date: "2026-12-17T11:19:56.000Z", action: "Annulation réservation",
          title: "T2 #7 - MARTINEZ - Jeu 1", details: "Manon DEMOYEN", registry: "transaction",
          keyId: "T2-7", setId: "main", movementId: "movement-1" },
        { id: "cancel-2", date: "2026-12-17T11:20:07.000Z", action: "Annulation réservation",
          title: "T2 #7 - MARTINEZ - Jeu 1", details: "Manon DEMOYEN", registry: "transaction",
          keyId: "T2-7", setId: "main", movementId: "movement-2" },
      ]));
      renderGlobalHistoryItems(globalHistoryList, "transaction");
      return [...globalHistoryList.querySelectorAll("li")]
        .filter((item) => item.dataset.historyKeyId === "T2-7")
        .map((item) => ({ title: item.querySelector("strong")?.textContent,
          ids: JSON.parse(item.dataset.groupedHistoryIds || "[]") }));
    });
    assert.equal(cancellationRows.length, 1);
    assert.match(cancellationRows[0].title, /^Annulation - /);
    assert.equal(cancellationRows[0].ids.length, 2);
    const formattedCancellation = await page.evaluate(() => {
      const key = { id: "T4+-8", category: "T4+", number: 8, owner: "HAVARD", property: "Rue Test",
        sets: [{ ...makeKeySet("main"), history: [
          { id: "cancel-movement", type: "cancel-reservation", person: "Gaëtan FOURMENT",
            phone: "07 60 66 58 43", date: "18/12/2026 08:08",
            note: "Annulation réservation du 18/12/2026 08:07" },
          { id: "reserved-movement", type: "reserved", person: "Gaëtan FOURMENT",
            phone: "07 60 66 58 43", date: "18/12/2026 08:07",
            reservationDate: "18/12/2026 08:07" },
        ] }] };
      setRuntimeStorageValue(registryConfig.transaction.keysStorageKey, JSON.stringify([key]));
      setRuntimeStorageValue(appActivityLogStorageKey, JSON.stringify([{
        id: "old-cancel", date: "2026-12-18T07:08:00.000Z", action: "Annulation réservation",
        title: "T4+ #8 - HAVARD - Jeu 1", details: "Gaëtan FOURMENT", registry: "transaction",
        keyId: "T4+-8", setId: "main", movementId: "cancel-movement",
      }]));
      renderGlobalHistoryItems(globalHistoryList, "transaction");
      return [...globalHistoryList.querySelectorAll('li[data-history-key-id="T4+-8"]')]
        .map((item) => ({ title: item.querySelector("strong")?.textContent,
          dateLine: item.querySelector(".reservation-date-line")?.textContent,
          meta: item.querySelector("small")?.textContent,
          details: item.querySelector("span")?.textContent }));
    });
    const cancellation = formattedCancellation.find((row) => row.title.includes("Annulation"));
    assert.equal(cancellation?.title, "T4+ #8 - Annulation - Transaction - HAVARD - Jeu 1");
    assert.equal(cancellation.dateLine, "Pour le 18/12/2026 à 08:07");
    assert.equal(cancellation.meta, "18/12/2026 08:08 - Gaëtan FOURMENT - 07 60 66 58 43");
    assert.equal(cancellation.details, undefined);
    const olderCancellation = await page.evaluate(() => {
      const saved = loadKeysForRegistry("transaction");
      saved[0].sets[0].history = saved[0].sets[0].history.filter((entry) => entry.type !== "cancel-reservation");
      setRuntimeStorageValue(registryConfig.transaction.keysStorageKey, JSON.stringify(saved));
      renderGlobalHistoryItems(globalHistoryList, "transaction");
      const item = [...globalHistoryList.querySelectorAll('li[data-history-key-id="T4+-8"]')]
        .find((row) => row.querySelector("strong")?.textContent.includes("Annulation"));
      return { dateLine: item?.querySelector(".reservation-date-line")?.textContent,
        meta: item?.querySelector("small")?.textContent };
    });
    assert.equal(olderCancellation.dateLine, "Pour le 18/12/2026 à 08:07");
    assert.equal(olderCancellation.meta, "18/12/2026 08:08 - Gaëtan FOURMENT - 07 60 66 58 43");
    console.log("Initial entries and repeated reservation cancellations group correctly.");
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
