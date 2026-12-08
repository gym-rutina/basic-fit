import React from 'react';

/**
 * Clearance a page needs at the bottom so its last content is not hidden under
 * the fixed BottomTabBar (`--tab-bar-height` 58px + breathing room). Screens
 * that pin another bar above the tab bar (Home's club-access button) position
 * it at this same offset.
 */
export const PAGE_BOTTOM_CLEARANCE = 90;

const BACKGROUNDS = {
  'grey-1': 'var(--bf-grey-1)',
  white: 'var(--bf-white)',
};

/**
 * The full-height page wrapper every routed screen used to type out by hand:
 * `{ background, minHeight: '100vh', paddingBottom }`.
 *
 * `bottomPad` is each screen's OWN clearance and is passed through untouched —
 * a number becomes px (90 / 100 / 158 / 160), a string is used verbatim
 * (`'100px'`, `calc(...)`). The shell does not unify them.
 * `style` adds screen-specific layout (flex, extra padding…) on top of the
 * shell defaults; remaining props land on the root element.
 */
export function PageShell({ bottomPad, background = 'grey-1', style, children, ...rest }) {
  return (
    <div
      {...rest}
      style={{
        background: BACKGROUNDS[background],
        minHeight: '100vh',
        paddingBottom: bottomPad,
        ...style,
      }}
    >
      {children}
    </div>
  );
}
