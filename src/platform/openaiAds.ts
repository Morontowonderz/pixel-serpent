// OpenAI Ads Measurement Pixel: opt-in, browser-only, and best effort.
const SDK_URL = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';
export const ADS_CONSENT_KEY = 'pixel-serpent:openai-ads-consent:v1';

type Oaiq = ((...args: unknown[]) => void) & { q?: IArguments[] };
type AdsWindow = Window & { oaiq?: Oaiq };

export function createAdsMeasurement(pixelId: string | undefined, browser: Window, doc: Document) {
  const id = pixelId?.trim() ?? '';
  const w = browser as AdsWindow;
  let initialized = false;
  let pageViewed = false;
  let enabledInSdk = false;
  let storageFailed = false;

  const isAllowed = () => {
    try {
      return Boolean(id) && !storageFailed && w.localStorage.getItem(ADS_CONSENT_KEY) === 'granted';
    } catch {
      return false;
    }
  };

  const sync = () => {
    try {
      // Replay links carry gameplay state in their hash; never initialize there.
      const allowed = isAllowed() && !w.location.hash && w.navigator.onLine !== false;
      if (!allowed) {
        if (initialized && enabledInSdk) {
          if (w.oaiq) w.oaiq('consent', false);
          enabledInSdk = false;
        }
        return;
      }

      if (!initialized) {
        // Do not take over another integration's global queue.
        if (w.oaiq) return;

        const q: Oaiq = function () {
          q.q!.push(arguments);
        };
        q.q = [];
        w.oaiq = q;
        w.oaiq('consent', false);
        w.oaiq('init', { pixelId: id });
        initialized = true;

        const script = doc.createElement('script');
        script.async = true;
        script.src = SDK_URL;
        doc.head.appendChild(script);
      }

      if (!enabledInSdk) {
        if (!w.oaiq) return;
        w.oaiq('consent', true);
        enabledInSdk = true;
      }

      if (!pageViewed) {
        // One event for the current document, not each React render/game action.
        // No identity, scores, replay data, or monetary value.
        if (!w.oaiq) return;
        w.oaiq('measure', 'page_viewed', { type: 'contents' }, { opt_out: true });
        pageViewed = true;
      }
    } catch {
      // Analytics must never interrupt gameplay, even if storage or SDK fails.
    }
  };

  const setConsent = (granted: boolean) => {
    if (!id) return false;
    try {
      w.localStorage.setItem(ADS_CONSENT_KEY, granted ? 'granted' : 'denied');
      storageFailed = false;
    } catch {
      storageFailed = true;
    }
    sync();
    return isAllowed();
  };

  // Revoke in other tabs, on replay navigation and when offline.
  if (id) {
    w.addEventListener('storage', (event) => {
      if (event.key === ADS_CONSENT_KEY || event.key === null) sync();
    });
    w.addEventListener('hashchange', sync);
    w.addEventListener('online', sync);
    w.addEventListener('offline', sync);
    sync();
  }

  return { configured: Boolean(id), isAllowed, setConsent };
}

let measurement: ReturnType<typeof createAdsMeasurement> | undefined;

export function configureOpenAIAds(pixelId: string | undefined) {
  try {
    if (!measurement && typeof window !== 'undefined') {
      measurement = createAdsMeasurement(pixelId, window, document);
    }
  } catch {
    // Never prevent application startup.
  }
}

export const isAdsConfigured = () => measurement?.configured ?? false;
export const hasAdsConsent = () => measurement?.isAllowed() ?? false;
export const setAdsConsent = (granted: boolean) => measurement?.setConsent(granted) ?? false;
