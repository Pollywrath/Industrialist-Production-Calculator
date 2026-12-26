import React, { useEffect, useState } from 'react';

interface PixiCanvasMountProps {
  onUnavailable(error: unknown): void;
  onBackendActive(): void;
  onBackendAvailability(available: boolean): void;
}

type PixiCanvasComponent = React.ComponentType<PixiCanvasMountProps>;

export function PixiCanvasMount({
  onUnavailable,
  onBackendActive,
  onBackendAvailability,
}: PixiCanvasMountProps) {
  const [CanvasComponent, setCanvasComponent] = useState<PixiCanvasComponent | null>(null);

  useEffect(() => {
    let disposed = false;

    import('./PixiCanvasMirror')
      .then(({ PixiCanvasMirror }) => {
        if (!disposed) setCanvasComponent(() => PixiCanvasMirror);
      })
      .catch((error: unknown) => {
        console.error('PixiJS canvas chunk could not be loaded.', error);
        if (!disposed) onUnavailable(error);
      });

    return () => {
      disposed = true;
    };
  }, [onUnavailable]);

  return CanvasComponent ? (
    <CanvasComponent
      onUnavailable={onUnavailable}
      onBackendActive={onBackendActive}
      onBackendAvailability={onBackendAvailability}
    />
  ) : null;
}
