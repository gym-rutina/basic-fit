import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocalBackend } from '../lib/backend/LocalBackend.js';
import { renderWithBackend, pathnameNow } from '../test-utils/renderWithBackend.jsx';
import { makeFakeClient, backendError, DAY } from '../test-utils/fakeBackend.js';
import { copy } from '../test-utils/copy.js';
import { pressSystemBack, resetHashTo } from '../test-utils/history.js';
import {
  emailInput,
  boxValues,
  findButton,
  sendCode,
  reachCodeStep,
  typeCode,
  resendInPattern,
  flush,
  advance,
  fakeClock,
  realClock,
} from '../test-utils/accountUi.js';

/**
 * account-guide-article AC1-AC5, AC8, AC9 (tech-plan.md) — the link at the bottom
 * of /account and the sheet it opens, against the real bundled article. Titles are
 * read from the docs (the single source), never retyped.
 */

const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs');
const titleOf = (locale) => fs.readFileSync(path.join(DOCS, `account-and-watch.${locale}.md`), 'utf8').match(/^# (.+?)\s*$/m)[1];

const LINK_COPY = {
  es: 'Cómo funcionan la cuenta y el reloj',
  en: 'How the account and watch work',
  be: 'Як працуюць уліковы запіс і гадзіннік',
  fr: 'Comment fonctionnent le compte et la montre',
  nl: 'Zo werken je account en horloge',
  de: 'So funktionieren Konto und Uhr',
};

const link = (locale = 'es') => screen.getByRole('button', { name: copy('account.guide.link', undefined, locale) });
const dialog = () => screen.getByRole('dialog', { name: titleOf('es') });
const closeButton = () => within(dialog()).getByRole('button', { name: copy('guide.close') });
const signedOut = () => makeFakeClient({ account: null });
const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const requests = (client) =>
  Object.fromEntries(Object.entries(client).filter(([, fn]) => fn?.mock).map(([name, fn]) => [name, fn.mock.calls.length]));

beforeEach(() => {
  localStorage.clear();
  resetHashTo();
});
afterEach(() => {
  realClock();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('/account guide link (AC1)', () => {
  const VIEWS = [
    ['email step', signedOut, async () => {}],
    ['code step', signedOut, async (user) => reachCodeStep(user)],
    ['signed in', () => makeFakeClient({ account: {} }), async () => findButton('account.delete.action')],
    [
      'pending deletion',
      () => makeFakeClient({ account: { deletionScheduledFor: new Date(Date.now() + 10 * DAY).toISOString() } }),
      async () => {},
    ],
  ];

  it.each(VIEWS)('is the last element of the %s view, a 44px button that announces a dialog', async (_view, makeClient, reach) => {
    const user = userEvent.setup();
    const { container } = renderWithBackend({ client: makeClient() });
    await reach(user);
    const trigger = link();
    expect(trigger).toHaveAttribute('type', 'button');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(parseInt(trigger.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    const after = [...container.querySelectorAll('button, input, a, p, h2, li')].filter(
      (el) => !trigger.contains(el) && follows(trigger, el)
    );
    expect(after).toEqual([]);
  });

  it.each(Object.entries(LINK_COPY))('is labelled in %s', (locale, label) => {
    renderWithBackend({ client: signedOut(), locale });
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
  });
});

describe('/account guide sheet language (AC2)', () => {
  it.each(['es', 'en', 'be'])('%s: opens a modal sheet with that article, title once, no .md link', async (locale) => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut(), locale });
    await user.click(link(locale));
    const sheet = screen.getByRole('dialog', { name: titleOf(locale) });
    expect(sheet).toHaveAttribute('aria-modal', 'true');
    expect(within(sheet).getAllByRole('heading', { name: titleOf(locale) })).toHaveLength(1);
    expect(sheet.querySelector('h1')).toBeNull();
    expect(sheet.querySelector('a[href*=".md"]')).toBeNull();
    expect(sheet.querySelector('article').closest('[lang]')).toBe(document.documentElement);
  });

  it.each(['fr', 'nl', 'de'])('%s: shows the en article and title, both marked as English', async (locale) => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut(), locale });
    await user.click(link(locale));
    const sheet = screen.getByRole('dialog', { name: titleOf('en') });
    expect(within(sheet).getByRole('heading', { name: titleOf('en') })).toHaveAttribute('lang', 'en');
    expect(sheet.querySelector('article')).toHaveAttribute('lang', 'en');
    expect(within(sheet).getByRole('button', { name: copy('guide.close', undefined, locale) })).toBeInTheDocument();
  });
});

describe('/account guide sheet closing and focus (AC3)', () => {
  const WAYS = [
    ['the close button', async (user) => user.click(closeButton())],
    ['Escape', async (user) => user.keyboard('{Escape}')],
    ['a scrim tap', async (user) => user.click(dialog().parentElement)],
    ['system Back', async () => pressSystemBack()],
  ];

  it.each(WAYS)('closes with %s and returns focus to the link', async (_way, close) => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut() });
    await user.click(link());
    await close(user);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(link()).toHaveFocus();
    expect(pathnameNow()).toBe('/account');
  });

  it('returns focus to the link even when the tap did not focus it (iOS Safari)', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut() });
    fireEvent.click(link());
    await user.click(closeButton());
    expect(link()).toHaveFocus();
  });

  it('starts on the close button and keeps Tab inside the sheet', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut() });
    await user.click(link());
    expect(closeButton()).toHaveFocus();
    await user.tab();
    expect(closeButton()).toHaveFocus();
    await user.tab({ shift: true });
    expect(closeButton()).toHaveFocus();
  });
});

describe('/account guide sheet leaves the screen alone (AC4)', () => {
  it('keeps the typed email and makes no request', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const user = userEvent.setup();
    const client = signedOut();
    renderWithBackend({ client });
    await user.type(emailInput(), 'half@typed');
    await user.click(link());
    await user.click(closeButton());
    expect(emailInput()).toHaveValue('half@typed');
    expect(Object.values(requests(client)).every((n) => n === 0)).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps the code digits and the running resend countdown, with no extra request', async () => {
    fakeClock();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const client = signedOut();
    renderWithBackend({ client });
    await sendCode(user);
    await flush();
    await typeCode(user, '123');
    const seconds = () => {
      const [m, s] = screen.getByText(resendInPattern()).textContent.match(/(\d+):(\d\d)/).slice(1).map(Number);
      return m * 60 + s;
    };
    const before = seconds();
    const calls = requests(client);
    await user.click(link());
    await advance(5000);
    await user.click(closeButton());
    await flush();
    expect(boxValues()).toEqual(['1', '2', '3', '', '', '']);
    expect(before - seconds()).toBeGreaterThanOrEqual(5);
    expect(before - seconds()).toBeLessThanOrEqual(6);
    expect(requests(client)).toEqual(calls);
  });
});

describe('/account guide sheet offline (AC5)', () => {
  it('shows the bundled article with the server unreachable and without fetching', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetchSpy);
    const user = userEvent.setup();
    const offline = async () => {
      throw backendError('backend_unavailable');
    };
    renderWithBackend({ client: makeFakeClient({ account: {}, overrides: { getAccount: offline, listDevices: offline } }) });
    await user.click(link());
    expect(dialog().querySelectorAll('article h2').length).toBeGreaterThan(5);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('/account guide sheet on a narrow screen (AC8)', () => {
  it('has a table that scrolls inside itself', async () => {
    const user = userEvent.setup();
    renderWithBackend({ client: signedOut() });
    await user.click(link());
    expect(dialog().querySelector('article table')).not.toBeNull();
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    expect(css).toMatch(/\.guide-article table\s*\{[^}]*display:\s*block[^}]*overflow-x:\s*auto/);
  });
});

describe('/account guide without a backend (AC9)', () => {
  it('has no route and no link', async () => {
    renderWithBackend({ client: new LocalBackend() });
    await waitFor(() => expect(pathnameNow()).toBe('/settings'));
    expect(screen.queryByRole('button', { name: copy('account.guide.link') })).not.toBeInTheDocument();
  });
});
