import type { ModuleStatus } from "@narrio/shared";

export const DEFAULT_RENDER_WINDOW_SIZE = 3;

export interface SlidingWindowModule {
  id: string;
  order: number;
  status: ModuleStatus;
}

export function selectInitialRenderModules<T extends SlidingWindowModule>(
  modules: readonly T[],
  windowSize = DEFAULT_RENDER_WINDOW_SIZE
): T[] {
  return sortModules(modules)
    .filter((module) => shouldRender(module.status))
    .slice(0, normalizeWindowSize(windowSize));
}

export function selectPlaybackTriggeredRenderModules<T extends SlidingWindowModule>(
  modules: readonly T[],
  currentOrder: number,
  windowSize = DEFAULT_RENDER_WINDOW_SIZE
): T[] {
  const targetMaxOrder = currentOrder + normalizeWindowSize(windowSize);
  return sortModules(modules)
    .filter((module) => module.order <= targetMaxOrder && shouldRender(module.status))
    .slice(0, normalizeWindowSize(windowSize));
}

export function firstWindowReady(
  modules: readonly SlidingWindowModule[],
  windowSize = DEFAULT_RENDER_WINDOW_SIZE
): boolean {
  const firstWindow = sortModules(modules).slice(0, normalizeWindowSize(windowSize));
  return firstWindow.length > 0 && firstWindow.every((module) => module.status === "READY");
}

function shouldRender(status: ModuleStatus): boolean {
  return status === "PENDING" || status === "STALE";
}

function sortModules<T extends SlidingWindowModule>(modules: readonly T[]): T[] {
  return [...modules].sort((left, right) => left.order - right.order);
}

function normalizeWindowSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_RENDER_WINDOW_SIZE;
  return Math.max(1, Math.floor(value));
}
