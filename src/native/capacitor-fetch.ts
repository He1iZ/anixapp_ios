/**
 * fetch с жёстким таймаутом для Capacitor (мобильный мост).
 *
 * GET-запросы CapacitorHttp на iOS уходят через нативный прокси WKWebView, который игнорирует
 * AbortSignal.timeout и redirect:'error' — зависший сторонний API держит запрос до 10 минут
 * (дефолтный таймаут URLSession), а кастомные заголовки (User-Agent/Origin/Referer) теряются.
 * Поэтому внешние источники ходят через плагин CapacitorHttp напрямую (pluginFetch),
 * а гонка с JS-таймером страхует от зависания самого моста.
 */

/** Оригинальный fetch WebView (Capacitor сохраняет его до патча CapacitorHttp). */
function baseFetch(): typeof fetch {
  const saved = (window as unknown as { CapacitorWebFetch?: typeof fetch }).CapacitorWebFetch;
  return typeof saved === 'function' ? saved : window.fetch.bind(window);
}

type CapHttpPlugin = {
  request: (o: {
    url: string; method: string; headers?: Record<string, string>;
    data?: unknown; dataType?: string; connectTimeout?: number; readTimeout?: number;
    disableRedirects?: boolean;
  }) => Promise<{ status: number; headers: Record<string, string>; url: string; data: unknown }>;
};

function httpPlugin(): CapHttpPlugin | undefined {
  return (window as unknown as { Capacitor?: { Plugins?: { CapacitorHttp?: CapHttpPlugin } } })
    .Capacitor?.Plugins?.CapacitorHttp;
}

/**
 * Прямой вызов плагина CapacitorHttp вместо GET-прокси WKWebView:
 * - кастомные User-Agent/Origin/Referer доходят до сервера (прокси их теряет — критично для AnimeLib/студий);
 * - работают нативные таймауты (connectTimeout/readTimeout) и disableRedirects.
 * Тело URLSearchParams передаём строкой с явным Content-Type (без заголовка плагин тело теряет).
 */
async function pluginFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const plugin = httpPlugin();
  if (!plugin) return baseFetch()(input, init);
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const headers: Record<string, string> = {};
  new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    .forEach((value, key) => { headers[key] = value; });
  let data: unknown;
  let dataType: string | undefined;
  const body = init?.body;
  if (body != null && method !== 'GET' && method !== 'HEAD') {
    if (typeof body === 'string') {
      data = body;
      dataType = 'text';
    } else if (body instanceof URLSearchParams) {
      data = body.toString();
      dataType = 'text';
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
      }
    } else {
      // FormData/Blob и пр. — через обычный fetch (плагин их не переваривает единообразно)
      return baseFetch()(input, init);
    }
  }
  const res = await plugin.request({
    url,
    method,
    headers,
    ...(data !== undefined ? { data, dataType } : {}),
    connectTimeout: 8000,
    readTimeout: 8000,
    disableRedirects: init?.redirect === 'error',
  });
  const contentType = Object.entries(res.headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '';
  const payload = contentType.toLowerCase().startsWith('application/json') && typeof res.data !== 'string'
    ? JSON.stringify(res.data)
    : String(res.data ?? '');
  const response = new Response(res.status === 204 ? null : payload, {
    status: res.status,
    headers: res.headers,
  });
  Object.defineProperty(response, 'url', { value: res.url || url });
  return response;
}

export function isIosNative(): boolean {
  return typeof window !== 'undefined'
    && (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor?.getPlatform?.() === 'ios';
}

/** Мажорная версия iOS из UA WKWebView («OS 18_7 like Mac OS X»); null — не iOS/не распознано. */
export function iosMajorVersion(): number | null {
  if (!isIosNative() || typeof navigator === 'undefined') return null;
  const m = /OS (\d+)[._]\d+/i.exec(navigator.userAgent);
  return m ? Number(m[1]) : null;
}

/**
 * Минимальная мажорная версия iOS для внешних источников озвучек.
 * Проверка версии — одной точкой: если на какой-то iOS источники поведут себя иначе,
 * порог поднимается здесь, и getDubbers автоматически откатится на официальный API.
 * После обновления iOS ничего пересобирать не нужно — версия читается из UA при запуске.
 */
export const IOS_MIN_EXTERNAL_SOURCES = 15;

export function iosSupportsExternalSources(): boolean {
  if (!isIosNative()) return true;
  const major = iosMajorVersion();
  // UA не распознан — не блокируем источники: таймауты всё равно защищают от зависания
  return major == null || major >= IOS_MIN_EXTERNAL_SOURCES;
}

/**
 * HLS в WKWebView через hls.js требует ManagedMediaSource (iOS 17.1+).
 * На iOS 15–17.0 MSE нет — остаётся нативный <video src> (Kodik mp4 играет, HLS-CDN может не пойти).
 * Проверяем сам API, версия — только запасной ориентир; после обновления iOS всё включается само.
 */
export function iosSupportsMseHls(): boolean {
  if (!isIosNative()) return true;
  return typeof window !== 'undefined' && 'ManagedMediaSource' in window;
}

/**
 * Потолок качества видео на iOS (высота кадра). 4K-потоки внешних источников (AnimeLib и др.)
 * на iPhone висят в бесконечной загрузке: A13 и старше не декодируют AV1 аппаратно,
 * а 4K-CDN часто не отдаёт сегменты. Ограничиваем список качеств и авто-выбор 1080p —
 * даже если пользователь выбрал 4K, играет максимум 1080p. Одна точка, как IOS_MIN_EXTERNAL_SOURCES.
 */
export const IOS_MAX_VIDEO_HEIGHT = 1080;

type EpisodeQualityFields = {
  url?: string;
  qualityMap?: Record<string, string>;
  currentQuality?: string | number;
  max_quality?: number;
};

/** Отсекает качества выше IOS_MAX_VIDEO_HEIGHT и перевыбирает текущее/URL. Не iOS — без изменений. */
export function capEpisodeQualityForIos<T extends EpisodeQualityFields | null | undefined>(episode: T): T {
  if (!episode || !isIosNative()) return episode;
  const height = (q: unknown) => Number.parseInt(String(q ?? ''), 10) || 0;
  const map = episode.qualityMap;
  if (map && Object.keys(map).length > 0) {
    const allowed = Object.entries(map).filter(([q]) => height(q) > 0 && height(q) <= IOS_MAX_VIDEO_HEIGHT);
    // Все качества выше потолка — не выхолащиваем эпизод, оставляем как есть
    if (allowed.length > 0 && allowed.length < Object.keys(map).length) {
      const capped = Object.fromEntries(allowed);
      const cur = String(episode.currentQuality ?? '');
      const keepCurrent = capped[cur] != null && height(cur) <= IOS_MAX_VIDEO_HEIGHT;
      const best = keepCurrent
        ? cur
        : allowed.map(([q]) => q).sort((a, b) => height(b) - height(a))[0];
      return {
        ...episode,
        qualityMap: capped,
        currentQuality: best,
        url: capped[best] ?? episode.url,
        ...(episode.max_quality ? { max_quality: Math.min(episode.max_quality, height(best)) } : {}),
      };
    }
  }
  if (episode.max_quality && episode.max_quality > IOS_MAX_VIDEO_HEIGHT) {
    return { ...episode, max_quality: IOS_MAX_VIDEO_HEIGHT };
  }
  return episode;
}

/**
 * Обёртка WebView-fetch: не дольше timeoutMs, ошибка TimeoutError по истечении.
 * signal вызывающего (если был) объединяется с таймером вручную — AbortSignal.any есть не везде.
 */
export function fetchWithTimeout(timeoutMs: number): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const doFetch = baseFetch();
    const controller = new AbortController();
    const outer = init?.signal;
    const onOuterAbort = () => controller.abort((outer as AbortSignal | undefined)?.reason);
    if (outer) {
      if (outer.aborted) onOuterAbort();
      else outer.addEventListener('abort', onOuterAbort, { once: true });
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(`Request timeout after ${timeoutMs}ms`);
        err.name = 'TimeoutError';
        controller.abort(err);
        reject(err);
      }, timeoutMs);
    });
    return Promise.race([
      doFetch(input, { ...init, signal: controller.signal }),
      timeout,
    ]).finally(() => {
      if (timer !== undefined) clearTimeout(timer);
      outer?.removeEventListener('abort', onOuterAbort);
    }) as Promise<Response>;
  };
}

/**
 * Fetcher внешних источников на iOS — через плагин CapacitorHttp напрямую (pluginFetch):
 * кастомные заголовки доходят, нативные таймауты и disableRedirects работают.
 * Гонка с JS-таймером остаётся страховкой на случай зависания самого моста.
 */
export function iosSourceFetcher(timeoutMs: number): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(`Request timeout after ${timeoutMs}ms`);
        err.name = 'TimeoutError';
        reject(err);
      }, timeoutMs);
    });
    try {
      return await Promise.race([pluginFetch(input, init), timeout]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
}