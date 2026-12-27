import { useCallback, useEffect, useRef, useState } from 'react';
import { loadCooldowns } from '../services/cooldowns';
import type { Cooldown } from '../utils/cooldowns';

/** Loads the owner's cooldowns and refreshes them when the window regains focus. */
export function useCooldowns() {
  const [cooldowns, setCooldowns] = useState<Cooldown[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const latest = useRef(0);

  const refresh = useCallback(() => {
    const load = ++latest.current;
    return loadCooldowns().then(
      rows => {
        if (load !== latest.current) return;
        setCooldowns(rows);
        setUnavailable(false);
      },
      () => {
        if (load === latest.current) setUnavailable(true);
      }
    );
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      latest.current += 1;
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);

  return { cooldowns, unavailable, refresh };
}
