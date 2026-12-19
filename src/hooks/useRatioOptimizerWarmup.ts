import { useEffect } from 'react';
import { initRatioOptimizerWorker } from '../solver/ratioOptimizer';

export function useRatioOptimizerWarmup(): void {
  useEffect(() => {
    let isMounted = true;
    const tryWarmRatioOptimizer = () => {
      if (!isMounted || !navigator.onLine) return;
      if (
        import.meta.env.PROD &&
        'serviceWorker' in navigator &&
        !navigator.serviceWorker.controller
      ) {
        return;
      }

      initRatioOptimizerWorker();
    };

    window.addEventListener('online', tryWarmRatioOptimizer);
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', tryWarmRatioOptimizer);
    }
    tryWarmRatioOptimizer();

    return () => {
      isMounted = false;
      window.removeEventListener('online', tryWarmRatioOptimizer);
      if (import.meta.env.PROD && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', tryWarmRatioOptimizer);
      }
    };
  }, []);
}
