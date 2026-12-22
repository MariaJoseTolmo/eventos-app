import { useEffect, useState } from 'react';

import { isOnline as readOnline, onNetworkChange } from '../services/networkService';

/** Live connectivity flag backed by @capacitor/network. Assumes online until the first reading. */
export function useNetworkStatus(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    readOnline()
      .then((connected) => active && setOnline(connected))
      .catch(() => undefined);
    onNetworkChange((connected) => active && setOnline(connected))
      .then((remove) => {
        if (active) unsubscribe = remove;
        else remove();
      })
      .catch(() => undefined);

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  return online;
}
