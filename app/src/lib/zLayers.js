/**
 * The app's stacking scale — one numeric table instead of eight unrelated
 * literals. Numbers, not CSS vars: consumers (and HomeScreen.test.jsx) read the
 * rendered `style.zIndex` back with parseInt().
 *
 *   sticky     in-page sticky header (ActiveSessionScreen)
 *   pinnedBar  fixed bars that sit just above the page but BELOW the tab bar
 *              (Home's club-access button, History's selection action bar)
 *   tabBar     BottomTabBar
 *   sheet      scrim + panel of every bottom sheet (SheetShell, RestoreSheet)
 *   onboarding full-screen onboarding overlay
 *
 * `EquipmentReferenceSheet`'s `zIndex: 1` is local stacking inside its own
 * relatively-positioned menu, not a layer on this scale.
 */
export const Z = {
  sticky: 100,
  pinnedBar: 150,
  tabBar: 200,
  sheet: 300,
  onboarding: 400,
};
