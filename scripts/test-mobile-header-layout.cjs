const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  try {
    for (const { width, height, tabletClass } of [
      { width: 932, height: 430, tabletClass: false },
      { width: 932, height: 430, tabletClass: true },
      { width: 1180, height: 600, tabletClass: false },
      { width: 1180, height: 600, tabletClass: true },
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: true,
        isMobile: true,
      });
      await page.setContent(`
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <main class="app-shell"><section class="workspace">
          <header class="topbar">
            <div class="header-utility">
              <div class="agency-identity">
                <button class="agency-sign-out">Se déconnecter</button>
                <a class="agency-name-label">Century 21 Les Minimes</a>
              </div>
              <a class="agency-site-link">quialakey.com</a>
            </div>
            <div class="registry-switcher">Changer de tableau</div>
            <div class="app-title-container"><h1>LOCATION</h1></div>
            <div class="top-actions">Archives</div>
          </header>
        </section></main>
      `);
      if (tabletClass) await page.evaluate(() => document.documentElement.classList.add("is-tablet-device"));
      await page.addStyleTag({ path: path.resolve(__dirname, "../styles.css") });
      const positions = await page.evaluate(() => ({
        linksTop: document.querySelector(".agency-sign-out").getBoundingClientRect().top,
        linksBottom: document.querySelector(".header-utility").getBoundingClientRect().bottom,
        switcherTop: document.querySelector(".registry-switcher").getBoundingClientRect().top,
      }));
      assert.ok(positions.linksTop >= 13, `Landscape header clips at ${positions.linksTop}px (${width}x${height}, tablet: ${tabletClass})`);
      assert.ok(positions.linksBottom <= positions.switcherTop,
        `Landscape header overlaps the switcher (${width}x${height}, tablet: ${tabletClass})`);
      await page.close();
    }
    console.log("Landscape agency header clears the top edge on phones and tablet-class devices.");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
