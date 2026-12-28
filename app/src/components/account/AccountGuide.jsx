import React, { useRef, useState } from 'react';
import { Button } from '../../../../design-system/components/primitives/Button.jsx';
import { Icon } from '../../../../design-system/components/primitives/Icon.jsx';
import { ACCOUNT_GUIDE } from '../../data/accountGuideContent.js';
import { useI18n } from '../../i18n/index.js';
import { ArticleSheet } from '../ArticleSheet.jsx';
import { DIVIDER } from './styles.js';

const LINK = { minHeight: 44, fontSize: 13, textTransform: 'none', letterSpacing: 0, textAlign: 'left', paddingInline: 8 };

/** The "Your account and your watch" article: its link and the sheet it opens (account-guide-article). */
export function AccountGuide() {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const linkRef = useRef(null);
  const article = ACCOUNT_GUIDE[locale] ?? ACCOUNT_GUIDE.en;

  return (
    <>
      <hr aria-hidden="true" style={DIVIDER} />
      <Button
        variant="ghost"
        type="button"
        aria-haspopup="dialog"
        style={LINK}
        onClick={(event) => {
          // iOS Safari does not focus a tapped button, so the sheet cannot find it itself.
          linkRef.current = event.currentTarget;
          setOpen(true);
        }}
      >
        <Icon name="info" size={18} />
        {t('account.guide.link')}
      </Button>
      {open && (
        <ArticleSheet
          onClose={() => setOpen(false)}
          returnFocusTo={linkRef}
          titleId="account-guide-title"
          title={article.title}
          closeLabel={t('guide.close')}
          html={article.html}
          lang={ACCOUNT_GUIDE[locale] ? undefined : 'en'}
        />
      )}
    </>
  );
}
