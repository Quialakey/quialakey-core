import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const mobileDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryDirectory = resolve(mobileDirectory, "..");
const buildDirectory = resolve(mobileDirectory, "build");
const webDirectory = resolve(mobileDirectory, "www");

for (const generatedPath of [buildDirectory, webDirectory]) {
  if (!generatedPath.startsWith(`${mobileDirectory}${sep}`)) {
    throw new Error("Refus de supprimer un dossier hors du projet mobile.");
  }
}

const assets = [
  "Ados.mp3",
  "Adultes.mp3",
  "Langue.mp3",
  "app-version.json",
  "app.js",
  "favicon.svg",
  "index.html",
  "manifest.webmanifest",
  "quialakey-icon-20260908-1.png",
  "quialakey-opening-banner-20261025.webp",
  "receipt.css",
  "receipt.html",
  "styles.css",
  "sw.js",
  "vendor/exceljs-4.4.0.min.js",
  "vendor/supabase-2.110.8.min.js",
];

await rm(webDirectory, { recursive: true, force: true });
await mkdir(webDirectory, { recursive: true });

for (const asset of assets) {
  const source = resolve(repositoryDirectory, asset);
  const destination = resolve(webDirectory, asset);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(source, destination);
}

const baseAgencyConfig = JSON.parse(await readFile(resolve(repositoryDirectory, "agency.json"), "utf8"));
const agencyMap = JSON.parse(await readFile(resolve(mobileDirectory, "agency-map.json"), "utf8"));
const mobileAgencyConfig = {
  ...baseAgencyConfig,
  ...agencyMap,
  migrateLegacyStorage: false,
};
await mkdir(buildDirectory, { recursive: true });
const generatedConfigPath = resolve(buildDirectory, "agency.json");
await writeFile(generatedConfigPath, `${JSON.stringify(mobileAgencyConfig, null, 2)}\n`, "utf8");

const configure = spawnSync(
  process.execPath,
  ["scripts/configure-agency.mjs", "mobile/build/agency.json", "mobile/www"],
  { cwd: repositoryDirectory, stdio: "inherit" },
);
if (configure.status !== 0) {
  throw new Error(`La configuration multi-agences a échoué (code ${configure.status ?? "inconnu"}).`);
}

console.log(`Fichiers iPhone préparés dans ${webDirectory}.`);
