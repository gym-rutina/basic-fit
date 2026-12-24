import React from 'react';
import { render } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { MemoryRouter } from './router.jsx';
import { BackendProvider } from '../lib/backend/BackendProvider.jsx';
import { I18nProvider } from '../i18n/index.js';
import { SyncProvider } from '../lib/sync/SyncProvider.jsx';
import { createSyncEngine } from '../lib/sync/engine.js';

/** cloud-sync — a screen under the providers App.jsx uses, with a real engine and no automatic triggers. */
export function renderWithSync({ client, element, path = '/account' }) {
  const engine = createSyncEngine({ client, validateRutina: () => ({ valid: true, errors: [] }) });
  render(
    <BackendProvider client={client}>
      <I18nProvider initialLocale="es">
        <SyncProvider engine={engine} auto={false}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path={path} element={element} />
              <Route path="/" element={<p>home stub</p>} />
            </Routes>
          </MemoryRouter>
        </SyncProvider>
      </I18nProvider>
    </BackendProvider>
  );
  return engine;
}
