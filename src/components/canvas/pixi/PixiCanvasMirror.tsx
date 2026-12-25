import { Application } from 'pixi.js';
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { getCanvasAdapter } from '../../../canvas/canvasAdapterApi';
import {
  attachPixiCanvasAdapter,
  type PixiCanvasAdapterHandle,
} from '../../../canvas/pixiCanvasAdapter';
import type { Viewport } from '../../../canvas/pixiEngine';
import {
  clearCanvasThemeColorsCache,
  getCanvasThemeColors,
} from '../../../canvas/pixiEngine/theme/theme-colors';
import { useUIStore } from '../../../stores/useUIStore';
import { useFlowStore } from '../../../stores/useFlowStore';
import { useDataStore } from '../../../stores/useDataStore';
import { isGroupNode, isRecipeNode } from '../../../types/nodes';
import { resolveActiveRecipe } from '../../../data/lookup';
import { LoadingScreen } from '../../shared/LoadingScreen';
import { overlayPrefetchCache, type NodeEditorProps } from '../overlayPrefetchCache';
import { detectPixiWebGLSupport } from '../../../canvas/pixiCapabilities';
import styles from './PixiCanvasMirror.module.css';
import { PixiEdgeInfoPopupLayer } from './PixiEdgeInfoPopupLayer';

const FallbackNodeEditor: React.ComponentType<NodeEditorProps> = () => null;
const LazyNodeEditor = React.lazy(
  () =>
    import('../../overlays/NodeEditor')
      .then((module) => {
        overlayPrefetchCache.NodeEditor = module.NodeEditor;
        return { default: module.NodeEditor };
      })
      .catch((error: unknown) => {
        console.warn('NodeEditor chunk load failed. Auto-refreshing application assets...', error);
        window.location.reload();
        return { default: FallbackNodeEditor };
      }) as Promise<{ default: React.ComponentType<NodeEditorProps> }>,
);
const LazyGroupNodeEditor = React.lazy(() =>
  import('../../overlays/GroupNodeEditor').then((module) => ({ default: module.GroupNodeEditor })),
);

function PixiNodeEditorOverlay() {
  const nodeId = useUIStore((state) => state.nodeEditorOpenId);
  useDataStore((state) => state.dbVersion);
  const node = useFlowStore((state) => (nodeId ? state.nodesMap.get(nodeId) : undefined));
  const recipe = isRecipeNode(node)
    ? resolveActiveRecipe(node.data.recipeId, node.data.settings, node.id)
    : undefined;
  const NodeEditor = overlayPrefetchCache.NodeEditor ?? LazyNodeEditor;
  if (nodeId && isGroupNode(node)) {
    return (
      <Suspense fallback={<LoadingScreen title="Group settings" subtitle="Loading settings…" />}>
        <LazyGroupNodeEditor
          initialData={node.data}
          nodeId={node.id}
          onClose={() => useUIStore.getState().setNodeEditorOpenId(null)}
        />
      </Suspense>
    );
  }
  if (!nodeId || !isRecipeNode(node) || !recipe) return null;
  return (
    <Suspense fallback={<LoadingScreen title="Recipe settings" subtitle="Loading settings…" />}>
      <NodeEditor
        recipe={recipe}
        initialData={node.data}
        nodeId={node.id}
        onClose={() => useUIStore.getState().setNodeEditorOpenId(null)}
      />
    </Suspense>
  );
}

interface PixiCanvasMirrorProps {
  onUnavailable(error: unknown): void;
  onBackendActive(): void;
  onBackendAvailability(available: boolean): void;
}

export function PixiCanvasMirror({
  onUnavailable,
  onBackendActive,
  onBackendAvailability,
}: PixiCanvasMirrorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const adapterRef = useRef<PixiCanvasAdapterHandle | null>(null);
  const viewportRef = useRef<Viewport | null>(null);
  const [themeRevision, setThemeRevision] = useState(0);
  const callbacksRef = useRef({ onUnavailable, onBackendActive, onBackendAvailability });
  const fitViewRequestId = useUIStore((state) => state.fitViewRequestId);

  useEffect(() => {
    callbacksRef.current = { onUnavailable, onBackendActive, onBackendAvailability };
  }, [onUnavailable, onBackendActive, onBackendAvailability]);

  useEffect(() => {
    const observer = new MutationObserver(() => setThemeRevision((revision) => revision + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let app: Application | null = null;
    let webglCanvas: HTMLCanvasElement | null = null;
    let webglContextLostHandler: ((event: Event) => void) | null = null;

    const initialize = async () => {
      let lastError: unknown = new Error('WebGL is not available for PixiJS rendering.');
      let webglAvailable = false;

      try {
        webglAvailable = await detectPixiWebGLSupport();
      } catch (error) {
        lastError = error;
      }

      if (disposed) return;
      callbacksRef.current.onBackendAvailability(webglAvailable);

      if (!webglAvailable) {
        callbacksRef.current.onUnavailable(lastError);
        return;
      }

      const candidate = new Application();

      try {
        clearCanvasThemeColorsCache();

        await candidate.init({
          antialias: false,
          autoDensity: true,
          autoStart: false,
          background: getCanvasThemeColors().canvasBackground,
          failIfMajorPerformanceCaveat: true,
          preference: ['webgl'],
          resolution: Math.min(window.devicePixelRatio || 1, 1.5),
          resizeTo: host,
        });

        if (disposed) {
          candidate.destroy({ removeView: true }, { children: true });
          return;
        }

        webglCanvas = candidate.canvas as HTMLCanvasElement;

        webglContextLostHandler = (event: Event) => {
          const statusMessage = (event as WebGLContextEvent).statusMessage;

          console.error('PixiJS WebGL context was lost.', {
            statusMessage: statusMessage || null,
          });

          if (disposed) return;

          callbacksRef.current.onBackendAvailability(false);

          callbacksRef.current.onUnavailable(
            new Error(
              statusMessage
                ? `PixiJS WebGL context was lost: ${statusMessage}`
                : 'PixiJS WebGL context was lost.',
            ),
          );
        };

        webglCanvas.addEventListener('webglcontextlost', webglContextLostHandler, { once: true });

        app = candidate;
        callbacksRef.current.onBackendActive();

        adapterRef.current = attachPixiCanvasAdapter(
          candidate,
          host,
          (error) => {
            console.error('PixiJS canvas mirror could not be updated.', error);
            callbacksRef.current.onUnavailable(error);
          },
          viewportRef.current ?? undefined,
        );
      } catch (error) {
        lastError = error;
        if (!disposed) callbacksRef.current.onBackendAvailability(false);

        try {
          candidate.destroy({ removeView: true }, { children: true });
        } catch (cleanupError) {
          console.warn('Failed to clean up an unavailable PixiJS renderer.', cleanupError);
        }

        if (!disposed) callbacksRef.current.onUnavailable(lastError);
      }
    };

    void initialize();

    return () => {
      disposed = true;

      if (webglCanvas && webglContextLostHandler) {
        webglCanvas.removeEventListener('webglcontextlost', webglContextLostHandler);
      }

      if (adapterRef.current) {
        viewportRef.current = adapterRef.current.camera.getState();
      }

      adapterRef.current?.destroy();
      adapterRef.current = null;
      app?.destroy({ removeView: true }, { children: true });
    };
  }, [themeRevision]);

  useEffect(() => {
    if (fitViewRequestId === 0) return;
    getCanvasAdapter()?.fitGraph();
  }, [fitViewRequestId]);

  return (
    <>
      <div ref={hostRef} className={styles.host} aria-label="PixiJS canvas" />
      <PixiEdgeInfoPopupLayer />
      <PixiNodeEditorOverlay />
    </>
  );
}
