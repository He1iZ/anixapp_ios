# iOS-сборка (бета, для личного использования)

iOS-версия использует ту же веб-часть, что и Android-телефон (`dist-mobile`, `VITE_MOBILE_MODE=1`),
и оболочку Capacitor 8 (`ios/`). IPA собирается **без подписи** в GitHub Actions на macOS-раннере,
подписывается вручную сертификатом разработчика перед установкой на устройство.

## Получить IPA без Mac

1. Форкните репозиторий (лицензия PolyForm Noncommercial разрешает личные сборки).
2. Запушьте ветку `main` — workflow **Build iOS IPA** (`.github/workflows/build-ios.yml`)
   запустится сам, либо вручную: *Actions → Build iOS IPA → Run workflow*.
3. Скачайте артефакт `anixapp-ios-unsigned` (файл `AnixApp-ios-<версия>-unsigned.ipa`).
4. Подпишите IPA своим сертификатом (Sideloadly / iOS App Signer / feather) и установите на iPhone.

Опциональные секреты репозитория (без них сборка работает, но часть функций ограничена):

| Секрет | Зачем |
| --- | --- |
| `ANIXART_PROXY_APP_KEY` | Резервный прокси Anixart API (без ключа — только прямые хосты) |
| `FIREBASE_API_KEY` | Вход через Google на телефоне |

## Локальная сборка (macOS + Xcode)

```sh
yarn install
node scripts/build-ios.mjs --xcode   # → release/AnixApp-ios-<версия>-unsigned.ipa
```

На Windows/Linux `node scripts/build-ios.mjs` выполняет vite-сборку и `cap sync ios`
(подготовка проекта), шаг Xcode доступен только на macOS.

## Иконка и сплэш

```sh
npm i --no-save --ignore-scripts --legacy-peer-deps sharp
node scripts/build-ios-assets.mjs    # из public/logo/512x512.png
```

## Что работает и что нет (iOS 18)

- ✅ Каталог, поиск, плеер (hls.js через ManagedMediaSource, iOS 17.1+), закладки, профиль,
  совместный просмотр, темы; API через CapacitorHttp (CORS обходится, как на Android).
- ✅ Safe-area (чёлка/home-indicator) — WKWebView отдаёт `env(safe-area-inset-*)` сам;
  цвет значков строки состояния — через `@capacitor/status-bar` (вместо Android-плагина SystemBars).
- ⚠️ Anime4K нет: WebGPU в WKWebView появится только в iOS 26+.
- ⚠️ Нет нативных плагинов Android (`AnixPlayer/AnixPush/AnixOAuth/AnixQr/AnixUpdater/AnixAcceleration`):
  загрузки серий, пуши при закрытом приложении, вход через VK/Google/Telegram/Яндекс нативным окном,
  QR-сканер камерой и автообновление APK на iOS недоступны — веб-слой корректно скрывает эти функции.
  Вход — логин/пароль или QR-подтверждение с другого устройства.