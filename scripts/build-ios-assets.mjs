/**
 * Иконка и сплэш iOS из public/logo/512x512.png (как build-icon.js для Windows).
 *
 *   node scripts/build-ios-assets.mjs
 *
 * Требует sharp (dev-зависимость не обязательна: скрипт ставят разово через
 * `npm i --no-save --ignore-scripts --legacy-peer-deps sharp`).
 * Иконка — 1024×1024 без альфа-канала (требование App Store / actool).
 * Сплэш — логотип по центру на тёмном фоне #121212 (фон мобильной темы по умолчанию).
 */
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'public', 'logo', '512x512.png');
const assetsDir = path.join(root, 'ios', 'App', 'App', 'Assets.xcassets');

if (!existsSync(src)) {
  console.error('Не найден public/logo/512x512.png');
  process.exit(1);
}

let sharp;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.error('Нужен sharp: npm i --no-save --ignore-scripts --legacy-peer-deps sharp');
  process.exit(1);
}

// Иконка 1024×1024, фон #121212 вместо прозрачности
const iconDir = path.join(assetsDir, 'AppIcon.appiconset');
mkdirSync(iconDir, { recursive: true });
await sharp(src)
  .resize(1024, 1024, { fit: 'contain', background: '#121212' })
  .flatten({ background: '#121212' })
  .png()
  .toFile(path.join(iconDir, 'AppIcon-512@2x.png'));
console.log('✓ AppIcon-512@2x.png (1024×1024)');

// Сплэш 2732×2732: логотип 512px по центру тёмного поля
const splashDir = path.join(assetsDir, 'Splash.imageset');
mkdirSync(splashDir, { recursive: true });
const logo = await sharp(src).resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
const splash = () => sharp({ create: { width: 2732, height: 2732, channels: 4, background: '#121212' } })
  .composite([{ input: logo, gravity: 'center' }])
  .png();
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await splash().toFile(path.join(splashDir, name));
  console.log(`✓ ${name}`);
}
console.log('iOS-ассеты обновлены в ios/App/App/Assets.xcassets');