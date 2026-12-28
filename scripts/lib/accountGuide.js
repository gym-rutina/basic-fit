/**
 * account-guide-article (tech-plan.md) — docs/account-and-watch.<locale>.md to
 * the in-app article. Pure: `parse` (Markdown → HTML) is injected.
 */

const OPEN = '<!-- app:omit -->';
const CLOSE = '<!-- /app:omit -->';
const OMITTED = new RegExp(`^${OPEN}\\n[\\s\\S]*?^${CLOSE}$\\n?`, 'm');
const H1 = /^# (.+?)[ \t]*$\n?/m;
const MD_LINK = /href="[^"]*\.md(?:[#?][^"]*)?"/;

function renderAccountGuide(markdown, parse) {
  const md = markdown.replace(/\r\n/g, '\n');
  if (md.split(OPEN).length !== 2 || md.split(CLOSE).length !== 2 || !OMITTED.test(md)) {
    throw new Error('account guide: expected exactly one app:omit block, each marker on its own line');
  }
  const kept = md.replace(OMITTED, '');
  const heading = kept.match(H1);
  if (!heading) throw new Error('account guide: no H1 to use as the title');
  const html = parse(kept.replace(H1, ''));
  if (MD_LINK.test(html)) throw new Error('account guide: a link to a .md file is left in the article');
  return { title: heading[1], html };
}

module.exports = { renderAccountGuide };
