import { useEffect, useRef, useState, type RefObject } from 'react';
import { AlertTriangle } from 'lucide-react';
import { getAutosaveTabId } from '../persistence/autosaveIdentity';
import { useDataStore } from '../stores/useDataStore';
import { useFlowResultStore } from '../stores/useFlowResultStore';
import { useFlowStore } from '../stores/useFlowStore';
import { areFlowResultVersionsCurrent } from '../utils/flowResultFreshness';
import { AutosaveUpdateCoordinator } from './AutosaveUpdateCoordinator';
import styles from './PwaManager.module.css';

type UpdateState = 'idle' | 'saving' | 'error';

async function applyPwaUpdate(
  worker: ServiceWorker | null | undefined,
  applyingUpdate: RefObject<boolean>,
  coordinator: RefObject<AutosaveUpdateCoordinator | null>,
  setUpdateState: (state: UpdateState) => void,
  setUpdateError: (message: string) => void,
) {
  if (!worker || applyingUpdate.current) return;
  applyingUpdate.current = true;
  setUpdateState('saving');
  setUpdateError('');
  try {
    if (!coordinator.current) {
      throw new Error('Could not coordinate saves across open tabs. Reload the page and retry.');
    }
    await coordinator.current.prepareAllTabs();
    worker.postMessage({ type: 'SKIP_WAITING' });
  } catch (error) {
    setUpdateError(
      error instanceof Error ? error.message : 'Could not save the current graph before updating.',
    );
    setUpdateState('error');
  } finally {
    applyingUpdate.current = false;
  }
}

export function PwaManager() {
  const [updateState, setUpdateState] = useState<UpdateState>('idle');
  const [updateError, setUpdateError] = useState('');
  const [visibleTemperatureWarningKey, setVisibleTemperatureWarningKey] = useState<string | null>(
    null,
  );
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const applyingUpdate = useRef(false);
  const coordinator = useRef<AutosaveUpdateCoordinator | null>(null);
  const graphVersion = useFlowStore((state) => state.graphVersion);
  const resultGraphVersion = useFlowResultStore((state) => state.graphVersion);
  const resultDataDbVersion = useFlowResultStore((state) => state.dataDbVersion);
  const temperatureDiagnostics = useFlowResultStore((state) => state.temperatureDiagnostics);
  const dataDbVersion = useDataStore((state) => state.dbVersion);
  const hasCurrentFlowResult = areFlowResultVersionsCurrent(
    resultGraphVersion,
    resultDataDbVersion,
    graphVersion,
    dataDbVersion,
  );
  const hasTemperatureWarning =
    hasCurrentFlowResult && temperatureDiagnostics !== null && !temperatureDiagnostics.converged;
  const temperatureWarningKey =
    hasTemperatureWarning && temperatureDiagnostics
      ? `${resultGraphVersion}:${resultDataDbVersion}:${temperatureDiagnostics.propagation.totalIterationsRun}:${temperatureDiagnostics.propagation.loops.map((loop) => `${loop.componentId}:${loop.reason}:${loop.residual}`).join('|')}`
      : null;
  const temperatureWarningMessage =
    hasTemperatureWarning && temperatureDiagnostics
      ? temperatureDiagnostics.propagation.limitReached ||
        temperatureDiagnostics.coupling.limitReached ||
        temperatureDiagnostics.propagation.temperatureInputLimitViolations.length > 0
        ? 'Temperature propagation hit a limit. Results may be inaccurate.'
        : 'Temperature propagation did not converge. Results may be inaccurate.'
      : null;

  useEffect(() => {
    if (!temperatureWarningKey) return;

    const showTimeoutId = window.setTimeout(
      () => setVisibleTemperatureWarningKey(temperatureWarningKey),
      0,
    );
    const hideTimeoutId = window.setTimeout(() => setVisibleTemperatureWarningKey(null), 8000);
    return () => {
      window.clearTimeout(showTimeoutId);
      window.clearTimeout(hideTimeoutId);
    };
  }, [temperatureWarningKey]);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

    let disposed = false;
    let hadController = Boolean(navigator.serviceWorker.controller);
    let hasReloaded = false;
    let currentRegistration: ServiceWorkerRegistration | null = null;
    let updateInterval: number | undefined;
    let removeRegistrationListeners: (() => void) | undefined;
    try {
      coordinator.current = new AutosaveUpdateCoordinator(getAutosaveTabId());
    } catch (error) {
      console.warn('Could not initialize cross-tab update coordination:', error);
    }
    const checkForUpdate = () => {
      if (navigator.onLine && currentRegistration) {
        void currentRegistration.update().catch(() => undefined);
      }
    };
    window.addEventListener('online', checkForUpdate);

    const checkWaitingWorker = () => {
      if (currentRegistration?.waiting && hadController) {
        void applyPwaUpdate(
          currentRegistration.waiting,
          applyingUpdate,
          coordinator,
          setUpdateState,
          setUpdateError,
        );
      }
    };

    navigator.serviceWorker
      .register('/sw.js')
      .then((registered) => {
        if (disposed) return;
        currentRegistration = registered;
        setRegistration(registered);
        checkWaitingWorker();

        const workerListeners = new Map<ServiceWorker, () => void>();
        const handleUpdateFound = () => {
          const installing = registered.installing;
          if (!installing || workerListeners.has(installing)) return;
          const handleStateChange = () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              checkWaitingWorker();
            }
          };
          workerListeners.set(installing, handleStateChange);
          installing.addEventListener('statechange', handleStateChange);
        };
        registered.addEventListener('updatefound', handleUpdateFound);
        removeRegistrationListeners = () => {
          registered.removeEventListener('updatefound', handleUpdateFound);
          for (const [worker, listener] of workerListeners) {
            worker.removeEventListener('statechange', listener);
          }
        };
        handleUpdateFound();

        updateInterval = window.setInterval(checkForUpdate, 60 * 60 * 1000);
      })
      .catch((error: unknown) => {
        console.error('Failed to register the offline app service worker:', error);
      });

    const handleControllerChange = () => {
      if (hadController && !hasReloaded) {
        hasReloaded = true;
        window.location.reload();
      }
      hadController = true;
    };
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    return () => {
      disposed = true;
      coordinator.current?.dispose();
      coordinator.current = null;
      removeRegistrationListeners?.();
      window.removeEventListener('online', checkForUpdate);
      if (updateInterval !== undefined) window.clearInterval(updateInterval);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  const showUpdateStatus = import.meta.env.PROD && updateState !== 'idle';
  const showTemperatureToast =
    temperatureWarningKey !== null && visibleTemperatureWarningKey === temperatureWarningKey;
  if (!showUpdateStatus && !showTemperatureToast) return null;

  return (
    <aside className={styles.notifications} aria-live="polite">
      {showTemperatureToast && temperatureWarningMessage && (
        <div className={`${styles.status} ${styles.temperatureWarning}`} role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{temperatureWarningMessage}</span>
        </div>
      )}
      {showUpdateStatus && (
        <div className={styles.status}>
          {updateState === 'saving' && <span>Saving your graph before applying an update…</span>}
          {updateState === 'error' && (
            <>
              <span>Update waiting. {updateError}</span>
              <button
                type="button"
                onClick={() =>
                  void applyPwaUpdate(
                    registration?.waiting,
                    applyingUpdate,
                    coordinator,
                    setUpdateState,
                    setUpdateError,
                  )
                }
                disabled={!registration?.waiting}
              >
                Retry update
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
