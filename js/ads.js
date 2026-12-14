import { ADS_CONFIG } from './ads-config.js';

let scriptLoaded = false;

export function isAdsConfigured(config = ADS_CONFIG) {
  if (!config || !config.enabled) return false;
  if (!config.clientId || config.clientId.includes('XXXX')) return false;
  if (!config.slotId || /^0+$/.test(String(config.slotId))) return false;
  return true;
}

/**
 * Loads Google AdSense script and renders the responsive ad slot
 * strictly when configured AND RGPD consent === 'accepted'.
 */
export function syncGoogleAds(consent, containerEl, slotHostEl, config = ADS_CONFIG) {
  if (typeof window !== 'undefined') {
    window.adsbygoogle = window.adsbygoogle || [];
    // Keep AdSense ad requests paused unless user explicitly accepted RGPD consent
    window.adsbygoogle.pauseAdRequests = consent === 'accepted' ? 0 : 1;
  }

  if (!containerEl || !slotHostEl) return false;

  if (!isAdsConfigured(config) || consent !== 'accepted') {
    containerEl.hidden = true;
    slotHostEl.innerHTML = '';
    return false;
  }

  containerEl.hidden = false;

  if (!scriptLoaded && typeof document !== 'undefined') {
    const existing = document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]');
    if (!existing) {
      const script = document.createElement('script');
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.dataset.tamdleAdsense = 'true';
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(config.clientId)}`;
      document.head.appendChild(script);
    }
    scriptLoaded = true;
  }

  if (!slotHostEl.querySelector('ins.adsbygoogle')) {
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.setAttribute('data-ad-client', config.clientId);
    ins.setAttribute('data-ad-slot', String(config.slotId));
    ins.setAttribute('data-ad-format', config.format || 'auto');
    ins.setAttribute('data-full-width-responsive', String(Boolean(config.fullWidthResponsive)));
    slotHostEl.appendChild(ins);

    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // AdSense script will initialize asynchronously
    }
  }

  return true;
}
