import { useEffect } from 'react';
import { overlayPrefetchCache } from '../components/canvas/overlayPrefetchCache';
import { prefetchOverlayChunks } from '../components/canvas/overlayLoaders';
import { getConfiguredScipBundlePath, getScipAssetPath } from '../solver/scipBundle';
import { ASSET_VERSION } from '../data/productIcons';

export function useCanvasOverlayPrefetch(): void {
  useEffect(() => {
    const hasIdle = typeof window.requestIdleCallback === 'function';
    let handle: number;

    const prefetch = () => {
      Promise.all([
        ...prefetchOverlayChunks(),
        import('../components/overlays/NodeEditor')
          .then((m) => {
            overlayPrefetchCache.NodeEditor = m.NodeEditor;
          })
          .catch((err) => {
            console.warn('Failed to prefetch NodeEditor chunk on idle:', err);
          }),
      ]);

      const scipBundlePath = getConfiguredScipBundlePath();
      fetch(getScipAssetPath('scip.js', scipBundlePath, ASSET_VERSION)).catch(() => {});
      fetch(getScipAssetPath('scip.wasm', scipBundlePath, ASSET_VERSION)).catch(() => {});
      import('../layout').catch((err) => {
        console.warn('Failed to prefetch auto-layout module on idle:', err);
      });
    };

    if (hasIdle) {
      handle = window.requestIdleCallback(prefetch, { timeout: 1000 });
    } else {
      handle = window.setTimeout(prefetch, 1000);
    }

    return () => {
      if (hasIdle) {
        window.cancelIdleCallback(handle);
      } else {
        window.clearTimeout(handle);
      }
    };
  }, []);
}
