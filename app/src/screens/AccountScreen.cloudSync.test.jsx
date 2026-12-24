import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AccountScreen } from './AccountScreen.jsx';
import { RestoreSheet } from '../components/RestoreSheet.jsx';
import { renderWithSync } from '../test-utils/renderWithSync.jsx';
import { newPhone, usePhone, resetPhones } from '../test-utils/phones.js';
import { makeFakeCloud } from '../test-utils/fakeCloud.js';
import { entry, done, ids } from '../test-utils/syncFixtures.js';
import { copy } from '../test-utils/copy.js';
import { saveSession, listSessions } from '../lib/db.js';

/** cloud-sync UX S8–S12 on `/account`, over a real engine and a fake `/v1/sync`. */

let cloud;
beforeEach(() => {
  resetPhones();
  usePhone(newPhone());
  cloud = makeFakeCloud();
});

const btn = (key) => screen.getByRole('button', { name: copy(key) });
const findBtn = (key) => screen.findByRole('button', { name: copy(key) });
const dialog = (key) => screen.findByRole('dialog', { name: copy(key) });

async function mount(client) {
  const engine = renderWithSync({ client, element: <AccountScreen /> });
  await screen.findByText(client.getSession().account.email);
  return { engine, user: userEvent.setup() };
}

/** A phone already set up, mounted. */
async function mountSetUp(client) {
  const view = await mount(client);
  await view.engine.beginSetup();
  await findBtn('sync.now');
  return view;
}

describe('consent and first sync', () => {
  it('names heart rate and does nothing until “I agree”; Cancel uploads nothing (AC5)', async () => {
    const client = cloud.client();
    await saveSession(done('a'));
    const { user } = await mount(client);
    await user.click(btn('sync.turnOn'));
    const sheet = await dialog('sync.consent.title');
    for (const key of ['sync.consent.routines', 'sync.consent.settings', 'sync.consent.watch', 'sync.consent.noLink']) {
      expect(within(sheet).getByText(copy(key))).toBeInTheDocument();
    }
    await user.click(within(sheet).getByRole('button', { name: copy('common.cancel') }));
    expect(cloud.log.filter((c) => c !== 'account')).toEqual([]);

    await user.click(btn('sync.turnOn'));
    await user.click(await findBtn('sync.consent.agree'));
    await waitFor(() => expect(ids(cloud.data()?.sessions ?? [])).toEqual(['a']));
    expect(cloud.log.indexOf('enable')).toBeLessThan(cloud.log.indexOf('put'));
  });

  it('shows both counts before combining, and Cancel changes neither side (AC1)', async () => {
    cloud.seed({ rutinas: [entry('r2')], sessions: [done('b'), done('c')] });
    await saveSession(done('a'));
    const { user } = await mount(cloud.client());

    await user.click(btn('sync.setUp'));
    await user.click(await findBtn('sync.consent.agree'));
    const sheet = await dialog('sync.combine.title');
    const row = (key) => within(sheet).getByRole('row', { name: new RegExp(copy(key)) });
    expect(row('sync.combine.phone')).toHaveTextContent(/0\D*1/);
    expect(row('sync.combine.cloud')).toHaveTextContent(/1\D*2/);
    await user.click(within(sheet).getByRole('button', { name: copy('common.cancel') }));

    expect(ids(await listSessions())).toEqual(['a']);
    expect(cloud.log).not.toContain('put');
    expect(cloud.log).not.toContain('disable');
    expect(await findBtn('sync.setUp')).toBeInTheDocument();
    expect(screen.getByText(copy('sync.notSetUp'))).toBeInTheDocument();
  });

  it('says the data came from another account (AC23)', async () => {
    await saveSession(done('a'));
    const other = renderWithSync({ client: cloud.client('acc_0', { syncEnabled: true }), element: <p /> });
    await other.beginSetup();
    const { user } = await mount(cloud.client('acc_1', { syncEnabled: true }));

    await user.click(await findBtn('sync.setUp'));
    await user.click(await findBtn('sync.consent.agree'));

    const sheet = await dialog('sync.combine.title');
    expect(within(sheet).getByText(copy('sync.combine.otherAccount'))).toBeInTheDocument();
  });
});

describe('the Sync row', () => {
  it('shows the last sync time and Sync now; a failure keeps the time and adds the offline line (AC19, AC17)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const { user } = await mountSetUp(client);
    const prefix = copy('sync.lastSynced', { time: '' }).trim();
    expect(screen.getByText(new RegExp(prefix))).toBeInTheDocument();

    client.fail.fetchSnapshot = 'backend_unavailable';
    await user.click(btn('sync.now'));

    expect(await screen.findByText(copy('sync.error.offline'))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(prefix))).toBeInTheDocument();
  });

  it('is busy while running (AC19)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const { user } = await mountSetUp(client);
    client.fetchSnapshot.mockImplementationOnce(() => new Promise(() => {}));
    await user.click(btn('sync.now'));
    expect(await screen.findByText(copy('sync.running'))).toBeInTheDocument();
    expect(btn('sync.now')).toBeDisabled();
    expect(btn('sync.turnOff')).toBeDisabled();
  });

  it('says the cloud copy is full (AC20)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const { user } = await mountSetUp(client);
    await saveSession(done('a'));
    client.fail.pushSnapshot = 'snapshot_too_large';
    await user.click(btn('sync.now'));
    expect(await screen.findByText(copy('sync.error.full'))).toBeInTheDocument();
  });

  it('turned off elsewhere: shows Off and says so (AC21)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const { user } = await mountSetUp(client);
    cloud.account('acc_1').enabled = false;
    await user.click(btn('sync.now'));
    expect(await screen.findByText(copy('sync.note.offElsewhere'))).toBeInTheDocument();
    expect(btn('sync.turnOn')).toBeInTheDocument();
    expect(cloud.log).not.toContain('enable');
  });
});

describe('turning off and account deletion', () => {
  it('offers Try again, Turn off anyway and Cancel when the download fails (AC22)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const { user } = await mountSetUp(client);
    client.fail.fetchSnapshot = 'backend_unavailable';
    await user.click(btn('sync.turnOff'));
    await user.click(await findBtn('sync.off.confirm'));

    expect(await screen.findByText(copy('sync.offAnyway.body'))).toBeInTheDocument();
    expect(cloud.log).not.toContain('disable');
    await user.click(btn('sync.offAnyway.confirm'));
    await waitFor(() => expect(cloud.log).toContain('disable'));
  });

  it('account deletion downloads first and keeps local data (AC23)', async () => {
    const client = cloud.client('acc_1', { syncEnabled: true });
    const { user } = await mountSetUp(client);
    cloud.watchPush(done('w'));
    await user.click(btn('account.delete.action'));
    const sheet = await screen.findByRole('alertdialog', { name: copy('account.delete.title') });
    expect(within(sheet).getByText(copy('sync.accountDelete.first'))).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: copy('account.delete.action') }));

    await waitFor(() => expect(client.deleteAccount).toHaveBeenCalled());
    expect(ids(await listSessions())).toEqual(['w']);
  });
});

describe('restore sheet with sync on', () => {
  it('says the file is combined with the cloud afterwards (AC24)', async () => {
    const engine = renderWithSync({ client: cloud.client('acc_1', { syncEnabled: true }), element: <RestoreSheet onClose={() => {}} onRestored={() => {}} /> });
    await engine.beginSetup();
    const user = userEvent.setup();
    const backup = { formatVersion: 1, appVersion: '1', exportedAt: '2026-12-01T00:00:00.000Z', data: { rutinas: [], activeRutinaId: null, sessions: [done('a')], lastWeights: [], settings: {} } };
    await user.upload(document.querySelector('input[type="file"]'), new File([JSON.stringify(backup)], 'b.json', { type: 'application/json' }));

    expect(await screen.findByText(copy('sync.restore.note'))).toBeInTheDocument();
    expect(btn('sync.restore.confirm')).toBeInTheDocument();
  });
});
