export interface SolveStageTiming {
  calls: number;
  inclusiveMs: number;
  exclusiveMs: number;
}

type Profile = Record<string, SolveStageTiming>;
let activeProfile: Profile | undefined;
let activeFrame: { childMs: number } | undefined;

export function isSolveProfilingEnabled(): boolean {
  return activeProfile !== undefined;
}

export function countSolveEvent(name: string): void {
  if (!activeProfile) return;
  const timing = (activeProfile[name] ??= { calls: 0, inclusiveMs: 0, exclusiveMs: 0 });
  timing.calls += 1;
}

export function measureSolveStage<T>(stage: string, run: () => T): T {
  if (!activeProfile) return run();
  const parent = activeFrame;
  const frame = { childMs: 0 };
  const start = performance.now();
  activeFrame = frame;
  try {
    return run();
  } finally {
    const elapsed = performance.now() - start;
    const timing = (activeProfile[stage] ??= { calls: 0, inclusiveMs: 0, exclusiveMs: 0 });
    timing.calls += 1;
    timing.inclusiveMs += elapsed;
    timing.exclusiveMs += elapsed - frame.childMs;
    if (parent) parent.childMs += elapsed;
    activeFrame = parent;
  }
}

export function profileSolve<T>(run: () => T): { result: T; stages: Profile } {
  const previousProfile = activeProfile;
  const previousFrame = activeFrame;
  const stages: Profile = Object.create(null) as Profile;
  activeProfile = stages;
  activeFrame = undefined;
  try {
    return { result: measureSolveStage('pipeline', run), stages };
  } finally {
    activeProfile = previousProfile;
    activeFrame = previousFrame;
  }
}
