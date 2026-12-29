import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'assets/images/logo');
const opSrc = resolve(root, 'assets/images/operators');
const webPub = resolve(root, 'apps/web/public');
const webOpPub = resolve(webPub, 'operators');
const webApp = resolve(root, 'apps/web/src/app');
const webOpManifest = resolve(root, 'apps/web/src/lib/operatorLogos.json');
const mobAssets = resolve(root, 'apps/mobile/assets');

if (!existsSync(src)) {
  console.error(`[sync-logo] Source folder not found: ${src}`);
  process.exit(1);
}

mkdirSync(webPub, { recursive: true });
mkdirSync(mobAssets, { recursive: true });

// Remove legacy JPEG logo/icon copies and conflicting App Router favicon.ico if present
for (const legacy of [
  resolve(webPub, 'logo.jpeg'),
  resolve(webApp, 'icon.jpeg'),
  resolve(webApp, 'favicon.ico'),
]) {
  if (existsSync(legacy)) rmSync(legacy);
}

const copies = [
  ['android-chrome-192x192.png', resolve(webPub, 'logo-mark.png')],
  ['android-chrome-192x192.png', resolve(webPub, 'android-chrome-192x192.png')],
  ['android-chrome-512x512.png', resolve(webPub, 'android-chrome-512x512.png')],
  ['apple-touch-icon.png', resolve(webPub, 'apple-touch-icon.png')],
  ['favicon-16x16.png', resolve(webPub, 'favicon-16x16.png')],
  ['favicon-32x32.png', resolve(webPub, 'favicon-32x32.png')],
  ['favicon.ico', resolve(webPub, 'favicon.ico')],
  ['android-chrome-512x512.png', resolve(webApp, 'icon.png')],
  ['apple-touch-icon.png', resolve(webApp, 'apple-icon.png')],
  ['android-chrome-512x512.png', resolve(mobAssets, 'icon.png')],
  ['android-chrome-512x512.png', resolve(mobAssets, 'adaptive-icon.png')],
];

for (const [fileName, dest] of copies) {
  const from = resolve(src, fileName);
  if (!existsSync(from)) {
    console.warn(`[sync-logo] Missing source file, skipped: ${from}`);
    continue;
  }
  copyFileSync(from, dest);
}

// Sync authorized official operator logos from assets/images/operators/ and emit zero-404 manifest
const operatorManifest = {};
const allowedExts = new Set(['.svg', '.png', '.webp', '.jpg', '.jpeg']);
if (existsSync(opSrc)) {
  mkdirSync(webOpPub, { recursive: true });
  for (const entry of readdirSync(opSrc)) {
    const ext = extname(entry).toLowerCase();
    if (!allowedExts.has(ext)) continue;
    const regionId = basename(entry, extname(entry));
    copyFileSync(resolve(opSrc, entry), resolve(webOpPub, entry));
    operatorManifest[regionId] = `/operators/${entry}`;
  }
}
mkdirSync(dirname(webOpManifest), { recursive: true });
writeFileSync(webOpManifest, JSON.stringify(operatorManifest, null, 2) + '\n', 'utf8');

console.log(
  `[sync-logo] Synced ${copies.length} app icons and ${Object.keys(operatorManifest).length} operator logo(s).`,
);
