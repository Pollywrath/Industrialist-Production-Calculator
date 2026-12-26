import type React from 'react';
import { overlayPrefetchCache } from './overlayPrefetchCache';

type EmptyOverlayComponent = React.ComponentType<Record<string, never>>;

export type OverlayCacheKey =
  | 'RecipeSelector'
  | 'SavesOverlay'
  | 'DataOverlay'
  | 'ThemeOverlay'
  | 'ResearchOverlay'
  | 'HelpOverlay'
  | 'LPSolverOverlay';

export const overlayLoaders: Record<OverlayCacheKey, () => Promise<EmptyOverlayComponent>> = {
  RecipeSelector: () => import('../overlays/RecipeSelector').then((m) => m.RecipeSelector),
  SavesOverlay: () => import('../overlays/SavesOverlay/SavesOverlay').then((m) => m.SavesOverlay),
  DataOverlay: () => import('../overlays/DataOverlay/DataOverlay').then((m) => m.DataOverlay),
  ThemeOverlay: () => import('../overlays/ThemeOverlay').then((m) => m.ThemeOverlay),
  ResearchOverlay: () => import('../overlays/ResearchOverlay').then((m) => m.ResearchOverlay),
  HelpOverlay: () => import('../overlays/HelpOverlay').then((m) => m.HelpOverlay),
  LPSolverOverlay: () =>
    import('../overlays/LPSolverOverlay/LPSolverOverlay').then((m) => m.LPSolverOverlay),
};

export function prefetchOverlayChunks(): Promise<unknown>[] {
  return (Object.keys(overlayLoaders) as OverlayCacheKey[]).map((key) =>
    overlayLoaders[key]()
      .then((component) => {
        overlayPrefetchCache[key] = component;
      })
      .catch((err: unknown) => {
        console.warn(`Failed to prefetch ${key} chunk on idle:`, err);
      }),
  );
}
