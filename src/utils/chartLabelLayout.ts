export interface LabelBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface LabelCollisionTracker {
  boxes: LabelBox[];
}

export function createLabelCollisionTracker(): LabelCollisionTracker {
  return { boxes: [] };
}

export function boxesOverlap(a: LabelBox, b: LabelBox, padX = 2, padY = 2): boolean {
  return !(
    a.x2 + padX < b.x1 ||
    a.x1 - padX > b.x2 ||
    a.y2 + padY < b.y1 ||
    a.y1 - padY > b.y2
  );
}

/**
 * Attempts to place a label box at its preferred coordinates, nudging vertically
 * within [minY, maxY] if it collides with already-placed labels. Returns null
 * if no clean non-overlapping slot is available.
 */
export function placeNonOverlappingLabel(
  tracker: LabelCollisionTracker,
  candidate: LabelBox,
  bounds: { minY: number; maxY: number },
  maxNudges = 3,
): LabelBox | null {
  const height = candidate.y2 - candidate.y1;
  const step = Math.max(14, height + 3);
  const offsets = [0];
  for (let i = 1; i <= maxNudges; i += 1) {
    offsets.push(-i * step, i * step);
  }

  for (const dy of offsets) {
    const y1 = candidate.y1 + dy;
    const y2 = y1 + height;
    if (y1 < bounds.minY || y2 > bounds.maxY) continue;
    const shifted: LabelBox = { x1: candidate.x1, x2: candidate.x2, y1, y2 };
    const collides = tracker.boxes.some((existing) => boxesOverlap(existing, shifted));
    if (!collides) {
      tracker.boxes.push(shifted);
      return shifted;
    }
  }
  return null;
}

/**
 * Resolves vertical collisions between right-axis price tags (e.g., Live Price vs EMA 200)
 * so both numeric pills stay readable inside [minY, maxY].
 */
export function resolveRightAxisTagY(
  preferredY: number,
  occupiedYs: number[],
  tagHeight: number,
  bounds: { minY: number; maxY: number },
): number {
  const half = tagHeight / 2;
  const clamp = (y: number) => Math.max(bounds.minY + half, Math.min(bounds.maxY - half, y));
  let y = clamp(preferredY);

  const hasConflict = (testY: number) =>
    occupiedYs.some((other) => Math.abs(testY - other) < tagHeight + 2);

  if (!hasConflict(y)) return y;

  for (let mult = 1; mult <= 4; mult += 1) {
    const up = clamp(preferredY - mult * (tagHeight + 3));
    if (!hasConflict(up)) return up;
    const down = clamp(preferredY + mult * (tagHeight + 3));
    if (!hasConflict(down)) return down;
  }

  return y;
}
