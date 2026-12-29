import { useEffect, useState } from 'react';
import { ADS_CONSENT_KEY, hasAdsConsent, isAdsConfigured, setAdsConsent } from '../platform/openaiAds';

export function OpenAIAdsPreference() {
  const [allowed, setAllowed] = useState(hasAdsConsent);

  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === ADS_CONSENT_KEY || event.key === null) setAllowed(hasAdsConsent());
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);

  if (!isAdsConfigured()) return null;

  return (
    <div className="mt-3 space-y-2">
      <p>
        Optional OpenAI Ads measurement records a page view for ad attribution.
        The SDK may use cookies and browser information. We do not send scores,
        replays, or account identifiers as event data. Game features work without it.
      </p>
      <label className="flex items-center gap-2 min-h-[44px] cursor-pointer">
        <input
          type="checkbox"
          checked={allowed}
          onChange={(event) => setAllowed(setAdsConsent(event.currentTarget.checked))}
        />
        Allow optional ad measurement
      </label>
      <p role="status">{allowed ? 'Measurement allowed' : 'Measurement off'}</p>
    </div>
  );
}
