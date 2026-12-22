import { useEffect, useState } from 'react';

import { getSignedImageUrl } from '../services/eventImageService';

/** Resolves a stored image path to a signed URL (null while loading, when offline or on error). */
export function useSignedImageUrl(path: string | null | undefined): string | null {
  const [state, setState] = useState<{ path: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!path) return;
    let active = true;
    getSignedImageUrl(path)
      .then((url) => active && setState({ path, url }))
      .catch(() => active && setState({ path, url: null }));
    return () => {
      active = false;
    };
  }, [path]);

  return path && state?.path === path ? state.url : null;
}
