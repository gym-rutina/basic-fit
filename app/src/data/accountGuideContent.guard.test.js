import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { marked } from 'marked';
import { ACCOUNT_GUIDE } from './accountGuideContent.js';

/**
 * account-guide-article AC6, AC7 (tech-plan.md) — the committed generated module
 * is the docs minus the H1 (it is the sheet title) and the language switcher (D6).
 * After editing a doc: `npm run build-guide`.
 */

const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs');
const LOCALES = ['es', 'en', 'be'];
const LINK_REQUIREMENT = {
  en: ['Link a watch', 'Not open to everyone: adding a watch needs sync turned on, and sync needs Plus. Plus is not sold, so this works only where the server operator has enabled Open Plus.'],
  es: ['Vincular un reloj', 'No está disponible para todos: para añadir un reloj hay que tener la sincronización activada, y la sincronización requiere Plus. Plus no se vende, así que solo funciona donde el operador del servidor haya activado Open Plus.'],
  be: ['Прывязка гадзінніка', 'Даступна не ўсім: каб дадаць гадзіннік, патрэбная ўключаная сінхранізацыя, а для сінхранізацыі — Plus. Plus не прадаецца, таму гэта працуе толькі там, дзе аператар сервера ўключыў Open Plus.'],
};

const read = (locale) => fs.readFileSync(path.join(DOCS, `account-and-watch.${locale}.md`), 'utf8').replace(/\r\n/g, '\n');

it('holds exactly the three article locales', () => {
  expect(Object.keys(ACCOUNT_GUIDE).sort()).toEqual([...LOCALES].sort());
});

describe.each(LOCALES)('ACCOUNT_GUIDE.%s matches docs/ (AC6)', (locale) => {
  it('has the H1 as its title and every other line, minus the switcher, as its body', () => {
    const lines = read(locale).split('\n');
    const title = lines.find((l) => l.startsWith('# ')).slice(2).trim();
    const body = lines.filter((l) => !l.startsWith('# ') && !l.startsWith('<!--') && !l.includes('.md)')).join('\n');
    marked.setOptions({ gfm: true, breaks: false });
    expect(ACCOUNT_GUIDE[locale].title).toBe(title);
    expect(ACCOUNT_GUIDE[locale].html).toBe(marked.parse(body));
  });

  it('has no H1 and no link to a .md file', () => {
    expect(ACCOUNT_GUIDE[locale].html).not.toMatch(/<h1|\.md["#]/);
  });
});

describe.each(LOCALES)('ACCOUNT_GUIDE.%s says who can link a watch (AC7)', (locale) => {
  it('opens the watch-linking section with the D7 sentence', () => {
    const [heading, sentence] = LINK_REQUIREMENT[locale];
    const root = document.createElement('div');
    root.innerHTML = ACCOUNT_GUIDE[locale].html;
    const h2 = [...root.querySelectorAll('h2')].find((el) => el.textContent === heading);
    expect(h2.nextElementSibling.textContent).toBe(sentence);
  });
});
