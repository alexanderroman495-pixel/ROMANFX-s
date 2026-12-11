export interface ChatViewportInput {
  viewportWidth: number;
  viewportHeight: number;
  visualViewportHeight?: number;
  visualViewportOffsetTop?: number;
  isDesktop: boolean;
  bottomNavHeight?: number;
  safeAreaTop?: number;
  safeAreaBottom?: number;
}

export interface ChatPanelMetrics {
  /** Target height of the chat panel in px (exact 75% of viewport height when unobstructed) */
  heightPx: number;
  /** Bottom offset from viewport bottom in px (64px+safeArea on mobile, keyboardHeight when keyboard is open, 0 on desktop) */
  bottomOffsetPx: number;
  /** Visible underlying app height (top unobstructed strip + bottom nav) */
  remainingAppHeightPx: number;
  /** Visible unobstructed space above the chat panel in px */
  topVisiblePx: number;
  /** Detected virtual keyboard height in px */
  keyboardHeightPx: number;
  /** True when a mobile soft keyboard is visibly open */
  keyboardOpen: boolean;
}

const DEFAULT_MOBILE_NAV_HEIGHT = 64;
const KEYBOARD_DETECTION_THRESHOLD = 90;
const MIN_USABLE_CHAT_HEIGHT = 220;

/**
 * Pure layout calculator for the ROMANFX 75vh Chat panel across iOS, Android, and Web.
 * - Targets exactly 75% of viewport height (75vh) while leaving 25% for the underlying app.
 * - Sits strictly above the fixed 64px mobile bottom navigation + safe-area inset with zero overlap.
 * - Automatically lifts above mobile soft keyboards using visualViewport so the bottom input is never hidden.
 */
export function computeChatPanelMetrics(input: ChatViewportInput): ChatPanelMetrics {
  const vh = Math.max(320, Math.round(input.viewportHeight));
  const vvHeight = Math.max(
    240,
    Math.round(input.visualViewportHeight ?? input.viewportHeight),
  );
  const vvOffsetTop = Math.max(0, Math.round(input.visualViewportOffsetTop ?? 0));
  const safeTop = Math.max(0, Math.round(input.safeAreaTop ?? 0));
  const safeBottom = Math.max(0, Math.round(input.safeAreaBottom ?? 0));
  const navHeight = input.isDesktop
    ? 0
    : Math.max(0, Math.round(input.bottomNavHeight ?? DEFAULT_MOBILE_NAV_HEIGHT));

  const target75Vh = Math.round(vh * 0.75);
  const rawKeyboardHeight = Math.max(0, vh - (vvHeight + vvOffsetTop));
  const keyboardOpen = !input.isDesktop && rawKeyboardHeight >= KEYBOARD_DETECTION_THRESHOLD;
  const keyboardHeightPx = keyboardOpen ? rawKeyboardHeight : 0;

  // When keyboard is open on iOS/Android, sit flush above the keyboard (which already covers the bottom nav)
  // When keyboard is closed on mobile, sit flush above the 64px ROMANFX bottom nav + safe area
  const bottomOffsetPx = input.isDesktop
    ? 0
    : keyboardOpen
      ? keyboardHeightPx
      : navHeight + safeBottom;

  const availableAboveBottom = Math.max(
    MIN_USABLE_CHAT_HEIGHT,
    (keyboardOpen ? vvHeight : vh - bottomOffsetPx) - safeTop,
  );

  const heightPx = Math.min(target75Vh, availableAboveBottom);
  const topVisiblePx = Math.max(0, (keyboardOpen ? vvHeight : vh) - bottomOffsetPx - heightPx);
  const remainingAppHeightPx = Math.max(0, vh - heightPx);

  return {
    heightPx,
    bottomOffsetPx,
    remainingAppHeightPx,
    topVisiblePx,
    keyboardHeightPx,
    keyboardOpen,
  };
}
