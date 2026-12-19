import React, { Suspense } from 'react';
import { useUIStore } from '../../stores/useUIStore';
import { LoadingScreen } from '../shared/LoadingScreen';
import { overlayPrefetchCache } from './overlayPrefetchCache';
import {
  LazyRecipeSelector,
  LazySavesOverlay,
  LazyDataOverlay,
  LazyThemeOverlay,
  LazyResearchOverlay,
  LazyHelpOverlay,
  LazyLPSolverOverlay,
} from './lazyOverlays';

function renderOverlay(
  CachedOverlay: React.ComponentType<Record<string, never>> | null,
  LazyOverlay: React.ComponentType<Record<string, never>>,
  fallback: React.ReactNode,
) {
  if (CachedOverlay) return React.createElement(CachedOverlay);
  return (
    <Suspense fallback={fallback}>
      <LazyOverlay />
    </Suspense>
  );
}

export function CanvasOverlays() {
  const isRecipeSelectorOpen = useUIStore((s) => s.isRecipeSelectorOpen);
  const isSavesOverlayOpen = useUIStore((s) => s.isSavesOverlayOpen);
  const isDataOverlayOpen = useUIStore((s) => s.isDataOverlayOpen);
  const isThemeOverlayOpen = useUIStore((s) => s.isThemeOverlayOpen);
  const isResearchOverlayOpen = useUIStore((s) => s.isResearchOverlayOpen);
  const isHelpOverlayOpen = useUIStore((s) => s.isHelpOverlayOpen);
  const isLPSolverOpen = useUIStore((s) => s.isLPSolverOpen);

  return (
    <>
      {isRecipeSelectorOpen &&
        renderOverlay(
          overlayPrefetchCache.RecipeSelector,
          LazyRecipeSelector,
          <LoadingScreen title="Recipes" subtitle="Loading recipes…" />,
        )}
      {isSavesOverlayOpen &&
        renderOverlay(
          overlayPrefetchCache.SavesOverlay,
          LazySavesOverlay,
          <LoadingScreen title="Saves" subtitle="Loading saved layouts…" />,
        )}
      {isDataOverlayOpen &&
        renderOverlay(
          overlayPrefetchCache.DataOverlay,
          LazyDataOverlay,
          <LoadingScreen title="Data Manager" subtitle="Opening the editor…" />,
        )}
      {isThemeOverlayOpen &&
        renderOverlay(
          overlayPrefetchCache.ThemeOverlay,
          LazyThemeOverlay,
          <LoadingScreen title="Themes" subtitle="Loading theme settings…" />,
        )}
      {isResearchOverlayOpen &&
        renderOverlay(
          overlayPrefetchCache.ResearchOverlay,
          LazyResearchOverlay,
          <LoadingScreen title="Research" subtitle="Loading research…" />,
        )}
      {isHelpOverlayOpen &&
        renderOverlay(
          overlayPrefetchCache.HelpOverlay,
          LazyHelpOverlay,
          <LoadingScreen title="Help" subtitle="Loading help…" />,
        )}
      {isLPSolverOpen &&
        renderOverlay(overlayPrefetchCache.LPSolverOverlay, LazyLPSolverOverlay, null)}
    </>
  );
}
