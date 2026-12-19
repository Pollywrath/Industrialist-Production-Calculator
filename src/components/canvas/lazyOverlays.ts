import React from 'react';
import { overlayPrefetchCache } from './overlayPrefetchCache';
import { overlayLoaders } from './overlayLoaders';
import type { OverlayCacheKey } from './overlayLoaders';

type EmptyOverlayComponent = React.ComponentType<Record<string, never>>;

const NullOverlay: EmptyOverlayComponent = () => null;

function createLazyOverlay(
  key: OverlayCacheKey,
  options: { reloadOnError?: boolean } = {},
): React.LazyExoticComponent<EmptyOverlayComponent> {
  return React.lazy(() =>
    overlayLoaders[key]()
      .then((component) => {
        overlayPrefetchCache[key] = component;
        return { default: component };
      })
      .catch((err: unknown) => {
        console.warn(
          options.reloadOnError
            ? `${key} chunk load failed. Auto-refreshing application assets...`
            : `${key} chunk load failed.`,
          err,
        );
        if (options.reloadOnError) window.location.reload();
        return { default: NullOverlay };
      }),
  );
}

export const LazyRecipeSelector = createLazyOverlay('RecipeSelector', { reloadOnError: true });
export const LazySavesOverlay = createLazyOverlay('SavesOverlay');
export const LazyDataOverlay = createLazyOverlay('DataOverlay');
export const LazyThemeOverlay = createLazyOverlay('ThemeOverlay');
export const LazyResearchOverlay = createLazyOverlay('ResearchOverlay');
export const LazyHelpOverlay = createLazyOverlay('HelpOverlay');
export const LazyLPSolverOverlay = createLazyOverlay('LPSolverOverlay');
