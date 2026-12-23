import React from 'react';
import { render } from '@testing-library/react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { MemoryRouter } from './router.jsx';
import { BackendProvider } from '../lib/backend/BackendProvider.jsx';
import { I18nProvider } from '../i18n/index.js';
import { AccountScreen } from '../screens/AccountScreen.jsx';
import { SettingsScreen } from '../screens/SettingsScreen.jsx';

/**
 * account-and-devices-ui — mounts the Account and Settings routes the way App.jsx
 * does (BackendProvider > I18nProvider > router), around an injected fake client.
 * The route table is the same as production for the three paths the feature
 * touches; `/` is a stub.
 */
function LocationProbe() {
  return <output data-testid="pathname">{useLocation().pathname}</output>;
}

export function renderWithBackend({ client, locale = 'es', entries = ['/account'], index } = {}) {
  const tree = (
    <BackendProvider client={client}>
      <I18nProvider initialLocale={locale}>
        <MemoryRouter initialEntries={entries} initialIndex={index}>
          <LocationProbe />
          <Routes>
            <Route path="/account" element={<AccountScreen />} />
            <Route path="/settings" element={<SettingsScreen />} />
            <Route path="/" element={<p>home stub</p>} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </BackendProvider>
  );
  return render(tree);
}

export const pathnameNow = () => document.querySelector('[data-testid="pathname"]')?.textContent;
