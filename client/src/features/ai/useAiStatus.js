import { useEffect, useState } from 'react';
import { aiApi } from '../../api/ai.js';

let cached = null; // one request per page load

/** true when the server has an AI key; false while loading or when the feature is off. */
export function useAiEnabled() {
  const [enabled, setEnabled] = useState(cached?.enabled ?? false);
  useEffect(() => {
    if (cached) return;
    let alive = true;
    aiApi.status().then((s) => { cached = s; if (alive) setEnabled(s.enabled); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return enabled;
}
