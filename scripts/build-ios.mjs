/**
 * iOS-сборка (Capacitor, ANIXAPP_TARGET=mobile → ios/, веб-часть — dist-mobile как у Android-телефона).
 *
 *   node scripts/build-ios.mjs             # vite build (VITE_MOBILE_MODE=1) → cap sync ios
 *   node scripts/build-ios.mjs --xcode     # + xcodebuild archive без подписи → release/AnixApp-ios-<ver>-unsigned.ipa
 *
 * Шаги vite/cap работают на любой ОС; --xcode требует macOS с Xcode (локально или GitHub Actions
 * build-ios.yml). IPA собирается без подписи — подписывается вручную сертификатом разработчика
 * (Sideloadly / iOS App Signer / feather) перед установкой на устройство.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runViteBuild } from './lib/vite-build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iosDir = path.join(root, 'ios', 'App');
const withXcode = process.argv.includes('--xcode');

const env = { ...process.env, ANIXAPP_TARGET: 'mobile' };

function run(cmd, args, cwd = root, runEnv = env) {
  const r = spawnSync(cmd, args, { cwd, env: runEnv, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

console.log('→ Vite (VITE_MOBILE_MODE=1) → dist-mobile');
runViteBuild({ VITE_MOBILE_MODE: '1', ANIXAPP_OUT_DIR: 'dist-mobile' });

console.log('→ Capacitor sync (ios)');
run('npx', ['cap', 'sync', 'ios']);

if (!withXcode) {
  console.log('✓ iOS-проект синхронизирован: ios/App/App.xcodeproj');
  console.log('  Полная сборка IPA (--xcode) доступна только на macOS с Xcode.');
  process.exit(0);
}

if (process.platform !== 'darwin') {
  console.error('--xcode требует macOS с Xcode. На Windows/Linux используйте GitHub Actions (build-ios.yml).');
  process.exit(2);
}

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const outDir = path.join(root, 'release');
mkdirSync(outDir, { recursive: true });
const archivePath = path.join(outDir, 'AnixApp.xcarchive');

console.log('→ xcodebuild archive (без подписи)');
run('xcodebuild', [
  '-project', path.join(iosDir, 'App.xcodeproj'),
  '-scheme', 'App',
  '-configuration', 'Release',
  '-destination', 'generic/platform=iOS',
  '-archivePath', archivePath,
  '-clonedSourcePackagesDirPath', path.join(outDir, 'spm'),
  'MARKETING_VERSION=' + pkg.version,
  'CURRENT_PROJECT_VERSION=' + String(process.env.GITHUB_RUN_NUMBER || 1),
  'CODE_SIGNING_ALLOWED=NO',
  'CODE_SIGNING_REQUIRED=NO',
  'CODE_SIGN_IDENTITY=',
  'archive',
]);

// IPA без подписи: .app из архива кладётся в Payload/ и упаковывается zip
const appSrc = path.join(archivePath, 'Products', 'Applications', 'App.app');
if (!existsSync(appSrc)) {
  console.error('App.app не найден в архиве:', appSrc);
  process.exit(1);
}
const payloadDir = path.join(outDir, 'ios-payload', 'Payload');
mkdirSync(payloadDir, { recursive: true });
cpSync(appSrc, path.join(payloadDir, 'App.app'), { recursive: true });
const ipaDest = path.join(outDir, `AnixApp-ios-${pkg.version}-unsigned.ipa`);
run('zip', ['-qry', ipaDest, 'Payload'], path.join(outDir, 'ios-payload'));
console.log('✓ IPA (без подписи):', ipaDest);