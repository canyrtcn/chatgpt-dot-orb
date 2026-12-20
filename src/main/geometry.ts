import type { HudSide } from '../shared/types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Fixed square window dimensions for the Floating Orb.
 * Sized with headroom for voice-reactive scaling (up to 1.14x) and glow aura.
 */
export const ORB_WINDOW_SIZE = 116;
export const HUD_WINDOW_WIDTH = 262;
export const HUD_WINDOW_HEIGHT = 80;
export const ISLAND_WINDOW_WIDTH = 368;
export const ISLAND_WINDOW_HEIGHT = 116;
// Slightly overlaps empty transparent outer padding (-14px) so the visible HUD pill
// sits ~25px from the orb edge: snug and cohesive without crowding the glow aura.
export const HUD_GAP = -14;

export function clampPointToRect(
  x: number,
  y: number,
  width: number,
  height: number,
  bounds: Rect,
): Point {
  const minX = bounds.x;
  const maxX = Math.max(bounds.x, bounds.x + bounds.width - width);
  const minY = bounds.y;
  const maxY = Math.max(bounds.y, bounds.y + bounds.height - height);
  return {
    x: Math.round(Math.min(maxX, Math.max(minX, x))),
    y: Math.round(Math.min(maxY, Math.max(minY, y))),
  };
}

export function getDefaultOrbPosition(workArea: Rect): Point {
  const margin = 24;
  return {
    x: Math.round(workArea.x + workArea.width - ORB_WINDOW_SIZE - margin),
    y: Math.round(workArea.y + workArea.height - ORB_WINDOW_SIZE - margin),
  };
}

export function clampOrbPosition(x: number, y: number, workArea: Rect): Point {
  return clampPointToRect(x, y, ORB_WINDOW_SIZE, ORB_WINDOW_SIZE, workArea);
}

/**
 * Decides whether the separate Mini HUD window should dock to the left or
 * right of the Orb window without clipping off the active monitor.
 */
export function resolveHudSide(orbX: number, workArea: Rect): HudSide {
  const orbCenterX = orbX + ORB_WINDOW_SIZE / 2;
  const displayCenterX = workArea.x + workArea.width / 2;
  const needed = HUD_WINDOW_WIDTH + HUD_GAP;

  const fitsRight = orbX + ORB_WINDOW_SIZE + needed <= workArea.x + workArea.width;
  const fitsLeft = orbX - needed >= workArea.x;

  if (orbCenterX > displayCenterX) {
    return fitsLeft ? 'left' : 'right';
  }
  return fitsRight ? 'right' : 'left';
}

/**
 * Computes exact screen bounds for the separate Mini HUD window,
 * vertically centered on the Orb window.
 */
export function computeHudWindowBounds(params: {
  orbX: number;
  orbY: number;
  workArea: Rect;
}): { bounds: Rect; hudSide: HudSide } {
  const hudSide = resolveHudSide(params.orbX, params.workArea);
  const rawX =
    hudSide === 'left'
      ? params.orbX - HUD_WINDOW_WIDTH - HUD_GAP
      : params.orbX + ORB_WINDOW_SIZE + HUD_GAP;

  const rawY = Math.round(
    params.orbY + (ORB_WINDOW_SIZE - HUD_WINDOW_HEIGHT) / 2,
  );

  const clamped = clampPointToRect(
    rawX,
    rawY,
    HUD_WINDOW_WIDTH,
    HUD_WINDOW_HEIGHT,
    params.workArea,
  );

  return {
    hudSide,
    bounds: {
      x: clamped.x,
      y: clamped.y,
      width: HUD_WINDOW_WIDTH,
      height: HUD_WINDOW_HEIGHT,
    },
  };
}

/**
 * Computes screen bounds for the macOS Dynamic Island overlay anchored
 * flush to the top-center of the display (directly over the MacBook notch).
 */
export function computeDynamicIslandBounds(params: {
  displayBounds: Rect;
  workArea: Rect;
}): { bounds: Rect; notchHeight: number } {
  const rawTopInset = Math.max(0, params.workArea.y - params.displayBounds.y);
  // MacBook notched displays report ~37-38px top inset; standard macOS menu bar is ~24-25px.
  const notchHeight = Math.max(28, Math.min(44, rawTopInset || 34));
  const x = Math.round(
    params.displayBounds.x + (params.displayBounds.width - ISLAND_WINDOW_WIDTH) / 2,
  );
  const y = Math.round(params.displayBounds.y);

  return {
    notchHeight,
    bounds: {
      x,
      y,
      width: ISLAND_WINDOW_WIDTH,
      height: ISLAND_WINDOW_HEIGHT,
    },
  };
}

/**
 * Places the Dot Engine chat popover neatly centered underneath the macOS
 * Dynamic Island without overflowing the active display's workArea.
 */
export function computeDotPopoverBelowIslandBounds(params: {
  displayBounds: Rect;
  workArea: Rect;
  popoverWidth: number;
  popoverHeight: number;
}): Rect {
  const width = Math.min(params.popoverWidth, Math.max(420, params.workArea.width - 32));
  const height = Math.min(params.popoverHeight, Math.max(480, params.workArea.height - 96));

  const candidateX = Math.round(params.displayBounds.x + (params.displayBounds.width - width) / 2);
  const candidateY = Math.round(params.displayBounds.y + ISLAND_WINDOW_HEIGHT - 8);

  const clamped = clampPointToRect(
    candidateX,
    candidateY,
    width,
    height,
    params.workArea,
  );

  return {
    x: clamped.x,
    y: clamped.y,
    width: Math.round(width),
    height: Math.round(height),
  };
}

/**
 * Places the Dot Engine popover window cleanly beside the Orb without
 * overflowing the active monitor's workArea.
 */
export function computeDotPopoverBounds(params: {
  orbAnchorX: number;
  orbAnchorY: number;
  popoverWidth: number;
  popoverHeight: number;
  workArea: Rect;
}): Rect {
  const gap = 12;
  const width = Math.min(params.popoverWidth, Math.max(420, params.workArea.width - 32));
  const height = Math.min(params.popoverHeight, Math.max(480, params.workArea.height - 32));

  const orbCenterX = params.orbAnchorX + ORB_WINDOW_SIZE / 2;
  const displayCenterX = params.workArea.x + params.workArea.width / 2;

  const preferLeft = orbCenterX > displayCenterX;
  let candidateX = preferLeft
    ? params.orbAnchorX - width - gap
    : params.orbAnchorX + ORB_WINDOW_SIZE + gap;

  if (candidateX < params.workArea.x) {
    candidateX = params.orbAnchorX + ORB_WINDOW_SIZE + gap;
  } else if (candidateX + width > params.workArea.x + params.workArea.width) {
    candidateX = params.orbAnchorX - width - gap;
  }

  const candidateY = params.orbAnchorY + ORB_WINDOW_SIZE - height;
  const clamped = clampPointToRect(
    candidateX,
    candidateY,
    width,
    height,
    params.workArea,
  );

  return {
    x: clamped.x,
    y: clamped.y,
    width: Math.round(width),
    height: Math.round(height),
  };
}
