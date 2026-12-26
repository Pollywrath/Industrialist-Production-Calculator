import { useCallback, useEffect, useState } from 'react';
import { useCanvasRendererStore } from '../stores/useCanvasRendererStore';

export function useCanvasRendererMode() {
  const preference = useCanvasRendererStore((state) => state.preference);
  const preferenceRevision = useCanvasRendererStore((state) => state.preferenceRevision);
  const fallbackNoticeVisible = useCanvasRendererStore((state) => state.fallbackNoticeVisible);
  const setActiveRenderer = useCanvasRendererStore((state) => state.setActiveRenderer);
  const setCanvasRendererPreference = useCanvasRendererStore((state) => state.setPreference);
  const setWebGLAvailability = useCanvasRendererStore((state) => state.setWebGLAvailability);
  const showFallbackNotice = useCanvasRendererStore((state) => state.showFallbackNotice);
  const dismissFallbackNotice = useCanvasRendererStore((state) => state.dismissFallbackNotice);
  const [failedPreferenceRevision, setFailedPreferenceRevision] = useState<number | null>(null);
  const usePixiCanvas =
    preference !== 'react-flow' && failedPreferenceRevision !== preferenceRevision;

  const handlePixiUnavailable = useCallback(
    (error: unknown) => {
      console.warn('Switching to React Flow after PixiJS initialization failed.', error);

      setFailedPreferenceRevision(preferenceRevision);
      setCanvasRendererPreference('react-flow');
      setActiveRenderer('react-flow');
      showFallbackNotice();
    },
    [preferenceRevision, setCanvasRendererPreference, setActiveRenderer, showFallbackNotice],
  );

  const handlePixiBackendActive = useCallback(() => {
    setActiveRenderer('pixi-webgl');
  }, [setActiveRenderer]);

  const handlePixiBackendAvailability = useCallback(
    (available: boolean) => {
      setWebGLAvailability(available ? 'available' : 'unavailable');
    },
    [setWebGLAvailability],
  );

  useEffect(() => {
    if (preference === 'react-flow') setActiveRenderer('react-flow');
    else setActiveRenderer(null);
  }, [preference, setActiveRenderer]);

  return {
    usePixiCanvas,
    fallbackNoticeVisible,
    dismissFallbackNotice,
    handlePixiUnavailable,
    handlePixiBackendActive,
    handlePixiBackendAvailability,
  };
}
