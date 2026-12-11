import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLabelCollisionTracker,
  placeNonOverlappingLabel,
  resolveRightAxisTagY,
} from './chartLabelLayout';

test('nudges colliding BOS/CHoCH labels vertically so none overlap', () => {
  const tracker = createLabelCollisionTracker();
  const bounds = { minY: 20, maxY: 400 };

  const first = placeNonOverlappingLabel(
    tracker,
    { x1: 100, x2: 150, y1: 120, y2: 134 },
    bounds,
  );
  const second = placeNonOverlappingLabel(
    tracker,
    { x1: 110, x2: 160, y1: 122, y2: 136 },
    bounds,
  );

  assert.ok(first);
  assert.ok(second);
  assert.equal(first.y1, 120);
  assert.ok(
    second.y2 < first.y1 || second.y1 > first.y2,
    'Second label must not overlap first label vertically',
  );
});

test('returns null when crowded zone has no non-overlapping slot within bounds', () => {
  const tracker = createLabelCollisionTracker();
  const bounds = { minY: 100, maxY: 120 };

  const first = placeNonOverlappingLabel(
    tracker,
    { x1: 50, x2: 120, y1: 102, y2: 116 },
    bounds,
  );
  const second = placeNonOverlappingLabel(
    tracker,
    { x1: 60, x2: 130, y1: 103, y2: 117 },
    bounds,
  );

  assert.ok(first);
  assert.equal(second, null);
});

test('offsets right-axis EMA 200 price tag cleanly away from live price pill', () => {
  const adjustedY = resolveRightAxisTagY(200, [196], 20, { minY: 20, maxY: 420 });
  assert.ok(Math.abs(adjustedY - 196) >= 20, `Expected >=20px separation, got ${adjustedY}`);
});
