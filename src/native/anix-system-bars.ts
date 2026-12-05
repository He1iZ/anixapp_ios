/**
 * Приложение рисует под системными панелями, поэтому цвет их значков зависит от темы приложения,
 * а не от темы системы: светлая тема AnixApp при тёмной системе иначе оставила бы светлые значки на светлом фоне.
 * Android — свой плагин SystemBars; iOS — официальный @capacitor/status-bar (тот же setStyle({ style })).
 */
type BarsPlugin = { setStyle: (o: { style: 'DARK' | 'LIGHT' }) => Promise<void> };

function plugin(): BarsPlugin | undefined {
  const plugins = (window as unknown as { Capacitor?: { Plugins?: { SystemBars?: BarsPlugin; StatusBar?: BarsPlugin } } })
    .Capacitor?.Plugins;
  return plugins?.SystemBars ?? plugins?.StatusBar;
}

/** Фон страницы как его видит браузер: тема может задавать его и hex, и через color-mix. */
function backgroundIsDark(): boolean {
  const match = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g);
  if (!match || match.length < 3) return true;
  const [r, g, b] = match.map(Number);
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

let forcedDark = false;
let resync: (() => void) | null = null;

/** Чёрный полноэкранный слой (просмотр картинок) требует светлых значков при любой теме */
export function forceDarkSystemBars(on: boolean): void {
  if (forcedDark === on) return;
  forcedDark = on;
  resync?.();
}

export function bindSystemBarsToTheme(): void {
  const bars = plugin();
  if (!bars) return;
  // iOS: панель всегда видна поверх контента (overlay) — как прозрачная строка состояния Android
  const cap = (window as unknown as { Capacitor?: { getPlatform?: () => string; Plugins?: { StatusBar?: { setOverlaysWebView?: (o: { overlay: boolean }) => Promise<void> } } } }).Capacitor;
  if (cap?.getPlatform?.() === 'ios') {
    void cap.Plugins?.StatusBar?.setOverlaysWebView?.({ overlay: true }).catch(() => {});
  }
  let last = '';
  const sync = () => {
    // В Capacitor DARK — панель с тёмным фоном, то есть светлые значки
    const style = forcedDark || backgroundIsDark() ? 'DARK' : 'LIGHT';
    if (style === last) return;
    last = style;
    void bars.setStyle({ style }).catch(() => {});
  };
  resync = sync;
  sync();
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', sync);
}
