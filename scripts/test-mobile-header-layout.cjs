const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  try {
    for (const tabletClass of [false, true]) {
      const page = await browser.newPage({
        viewport: { width: 932, height: 430 },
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
          </header>
        </section></main>
      `);
      if (tabletClass) await page.evaluate(() => document.documentElement.classList.add("is-tablet-device"));
      await page.addStyleTag({ path: path.resolve(__dirname, "../styles.css") });
      const top = await page.locator(".agency-sign-out").evaluate((element) => element.getBoundingClientRect().top);
      assert.ok(top >= 20, `Landscape header clips at ${top}px (tablet class: ${tabletClass})`);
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
