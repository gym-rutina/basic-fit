import React from 'react';
import { HashRouter as RouterHashRouter, MemoryRouter as RouterMemoryRouter } from 'react-router-dom';

/**
 * Same React Router v6 future flags the production router passes
 * (`<HashRouter future={…}>` in App.jsx). Tests mount screens under these
 * wrappers so React Router's "future flag" warnings do not flood stderr and
 * the test tree behaves like the shipped one. Keep in step with App.jsx.
 */
export const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

/** Drop-in replacement for react-router-dom's `MemoryRouter` with the app's future flags. */
export function MemoryRouter(props) {
  return <RouterMemoryRouter future={ROUTER_FUTURE_FLAGS} {...props} />;
}

/** Drop-in replacement for react-router-dom's `HashRouter` with the app's future flags. */
export function HashRouter(props) {
  return <RouterHashRouter future={ROUTER_FUTURE_FLAGS} {...props} />;
}
