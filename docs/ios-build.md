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

## Что работает и что нет (по версиям iOS)

Минимальная версия установки — **iOS 15** (deployment target). Приложение само определяет
версию iOS при запуске (`src/native/capacitor-fetch.ts`) и подстраивает поведение —
после обновления iOS пересборка не нужна:

| Версия iOS | Поведение |
| --- | --- |
| 15–17.0 | Плеер без MSE: HLS через hls.js недоступен (нет ManagedMediaSource), mp4-источники играют; при HLS-потоке плеер сразу пробует запасной источник вместо бесконечной загрузки |
| 17.1+ | hls.js через ManagedMediaSource — полноценный HLS-плеер |
| 18+ (проверено на 18.7, iPhone 11) | Всё выше + внешние источники озвучек (AnimeLib/студии/YummyAnime) |
| 26+ | WebGPU в WKWebView → Anime4K становится доступен автоматически |

Пороги — константы в `capacitor-fetch.ts`: `IOS_MIN_EXTERNAL_SOURCES` (внешние источники),
`IOS_MAX_VIDEO_HEIGHT` (потолок качества 1080p: 4K-потоки AnimeLib висят на iPhone —
A13 и старше не декодируют AV1 аппаратно). Проверка возможностей (`ManagedMediaSource`,
WebGPU) идёт по факту наличия API, а не только по версии — новые iOS подхватываются сами.

- ✅ Каталог, поиск, плеер (hls.js через ManagedMediaSource, iOS 17.1+), закладки, профиль,
  совместный просмотр, темы; API через CapacitorHttp (CORS обходится, как на Android).
- ✅ Safe-area (чёлка/home-indicator) — WKWebView отдаёт `env(safe-area-inset-*)` сам;
  цвет значков строки состояния — через `@capacitor/status-bar` (вместо Android-плагина SystemBars).
- ⚠️ Anime4K нет до iOS 26: WebGPU в WKWebView появится только в iOS 26+.
- ⚠️ Нет нативных плагинов Android (`AnixPlayer/AnixPush/AnixOAuth/AnixQr/AnixUpdater/AnixAcceleration`):
  загрузки серий, пуши при закрытом приложении, вход через VK/Google/Telegram/Яндекс нативным окном,
  QR-сканер камерой и автообновление APK на iOS недоступны — веб-слой корректно скрывает эти функции.
  Вход — логин/пароль или QR-подтверждение с другого устройства.

## Бета-релиз для тестировщиков (без подписи)

IPA можно выложить в **GitHub Releases**, чтобы другие тестировщики скачивали его без Actions:

1. Создайте тег с суффиксом беты: `git tag v0.1.68-beta.1 && git push fork v0.1.68-beta.1`.
2. Workflow **Build iOS IPA** соберёт IPA и прикрепит его к релизу с этим тегом
   (суффикс `-beta.N` → релиз помечается *Pre-release*). Десктопный `release.yml` на такие
   теги тоже отработает — если нужны только IPA, отключите его в форке (*Actions → Release → Disable workflow*).
3. Тестировщик скачивает `AnixApp-ios-<версия>-unsigned.ipa` со страницы Releases,
   подписывает **своим** Apple ID (Sideloadly / feather / AltStore) и ставит на свой iPhone.
   Бесплатный Apple ID: подпись живёт 7 дней, максимум 3 приложения; платный ($99/год) — год.

Каждый тестировщик подписывает сам — чужие сертификаты в репозитории не хранятся и не нужны.