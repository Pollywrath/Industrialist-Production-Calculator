import { useUIStore, getEffectiveToggleId } from '../../stores/useUIStore';
import { ControlsTray } from '../menu/ControlsTray';
import { OverlaysTray } from '../menu/OverlaysTray';
import { DashboardPanels } from '../menu/DashboardPanels';
import { FlowViewport } from './react-flow/FlowViewport';
import { LoadingScreen } from '../shared/LoadingScreen';
import { useAutosave } from '../../persistence/useAutosave';
import { TutorialController } from '../tutorial/TutorialController';
import { useCanvasKeyboardModes } from '../../hooks/useCanvasKeyboardModes';
import { useFlowSolver } from '../../hooks/useFlowSolver';
import { useCanvasRendererMode } from '../../hooks/useCanvasRendererMode';
import { useCanvasOverlayPrefetch } from '../../hooks/useCanvasOverlayPrefetch';
import { useRatioOptimizerWarmup } from '../../hooks/useRatioOptimizerWarmup';
import { useFirstTutorialPrompt } from '../../hooks/useFirstTutorialPrompt';
import { PixiCanvasMount } from './pixi/PixiCanvasMount';
import { CanvasOverlays } from './CanvasOverlays';

import styles from './FlowCanvas.module.css';

export function FlowCanvas() {
  useCanvasKeyboardModes();
  useFlowSolver();
  useAutosave();
  useCanvasOverlayPrefetch();
  useRatioOptimizerWarmup();

  const isDeleteMode = useUIStore((s) => getEffectiveToggleId(s) === 'delete_mode');
  const isTransformingStore = useUIStore((s) => s.isTransforming);
  const isZoomedOutStore = useUIStore((s) => s.isZoomedOut);
  const isExporting = useUIStore((s) => s.isExporting);
  const isAutosaveLoaded = useUIStore((s) => s.isAutosaveLoaded);

  useFirstTutorialPrompt(isAutosaveLoaded);

  const {
    usePixiCanvas,
    fallbackNoticeVisible,
    dismissFallbackNotice,
    handlePixiUnavailable,
    handlePixiBackendActive,
    handlePixiBackendAvailability,
  } = useCanvasRendererMode();

  const isZoomedOut = !isExporting && isZoomedOutStore;
  const isTransforming = !isExporting && isTransformingStore;

  if (!isAutosaveLoaded) {
    return (
      <div className={styles['canvas-container']}>
        <LoadingScreen title="Opening your layout" subtitle="Restoring the last session…" />
      </div>
    );
  }

  const containerClassName = [
    styles['canvas-container'],
    isDeleteMode ? 'is-delete-mode' : '',
    isTransforming ? 'is-transforming' : '',
    isZoomedOut ? 'is-zoomed-out' : '',
    isExporting ? 'is-exporting' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={containerClassName}>
      {usePixiCanvas ? (
        <PixiCanvasMount
          onUnavailable={handlePixiUnavailable}
          onBackendActive={handlePixiBackendActive}
          onBackendAvailability={handlePixiBackendAvailability}
        />
      ) : (
        <FlowViewport />
      )}
      {fallbackNoticeVisible && (
        <div className={styles['renderer-fallback-notice']} role="status">
          <span>Using React Flow as renderer instead.</span>
          <button
            type="button"
            onClick={dismissFallbackNotice}
            aria-label="Dismiss renderer notice"
          >
            Dismiss
          </button>
        </div>
      )}
      <ControlsTray />
      <OverlaysTray />
      <DashboardPanels />
      <TutorialController />
      <CanvasOverlays />
    </div>
  );
}
