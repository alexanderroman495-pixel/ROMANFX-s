import test from 'node:test';
import assert from 'node:assert/strict';
import { computeChatPanelMetrics } from './chatLayout';

test('iPhone 14/15 (390x844) allocates exact 75vh (633px) above 64px bottom nav with 25% remaining', () => {
  const m = computeChatPanelMetrics({
    viewportWidth: 390,
    viewportHeight: 844,
    isDesktop: false,
    bottomNavHeight: 64,
    safeAreaTop: 0,
    safeAreaBottom: 0,
  });

  assert.equal(m.heightPx, 633); // exact 75% of 844
  assert.equal(m.bottomOffsetPx, 64); // flush above 64px ROMANFX bottom nav
  assert.equal(m.remainingAppHeightPx, 211); // exact 25% of 844
  assert.equal(m.topVisiblePx, 147); // top app header + live chart strip unobstructed
  assert.equal(m.keyboardOpen, false);
});

test('Android (412x915) with safe areas keeps exact 75vh and zero overlap with bottom nav', () => {
  const m = computeChatPanelMetrics({
    viewportWidth: 412,
    viewportHeight: 915,
    isDesktop: false,
    bottomNavHeight: 64,
    safeAreaTop: 24,
    safeAreaBottom: 16,
  });

  assert.equal(m.heightPx, 686); // Math.round(915 * 0.75)
  assert.equal(m.bottomOffsetPx, 80); // 64px nav + 16px safe-area-bottom
  assert.ok(m.topVisiblePx >= 120, 'top app area remains cleanly visible');
  assert.equal(m.keyboardOpen, false);
});

test('Mobile virtual keyboard opening lifts chat above keyboard and shrinks height so input stays visible', () => {
  const m = computeChatPanelMetrics({
    viewportWidth: 390,
    viewportHeight: 844,
    visualViewportHeight: 520,
    visualViewportOffsetTop: 0,
    isDesktop: false,
    bottomNavHeight: 64,
    safeAreaTop: 20,
  });

  assert.equal(m.keyboardOpen, true);
  assert.equal(m.keyboardHeightPx, 324);
  assert.equal(m.bottomOffsetPx, 324);
  assert.equal(m.heightPx, 500); // fits cleanly inside 520px visual viewport minus 20px safe top
});

test('Desktop Web (1440x900) allocates exact 75vh (675px) with bottomOffset 0 and 25vh top app visible', () => {
  const m = computeChatPanelMetrics({
    viewportWidth: 1440,
    viewportHeight: 900,
    isDesktop: true,
  });

  assert.equal(m.heightPx, 675); // exact 75% of 900
  assert.equal(m.bottomOffsetPx, 0);
  assert.equal(m.topVisiblePx, 225); // exact 25% of 900
  assert.equal(m.remainingAppHeightPx, 225);
});
