import type { ReactNode } from 'react';
import { TitleRow } from './info-tip';

export function PageIntro({
  title,
  lede,
  children,
  actions,
  titleId,
  level = 2,
  info,
}: {
  title: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  titleId?: string;
  /** Page heading level; 1 when the intro is the page's main heading. */
  level?: 1 | 2;
  /** The screen explanation shown in an ⓘ tooltip beside the title. */
  info?: { topic: string; label: string };
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  const copy = (
    <div className="page-intro__copy">
      {info ? (
        <TitleRow topic={info.topic} info={info.label}>
          <Heading className="page-intro__title" id={titleId}>
            {title}
          </Heading>
        </TitleRow>
      ) : (
        <Heading className="page-intro__title" id={titleId}>
          {title}
        </Heading>
      )}
      {lede ? <p className="page-intro__lede">{lede}</p> : null}
      {children}
    </div>
  );

  if (!actions) {
    return <header className="page-intro">{copy}</header>;
  }

  return (
    <header className="page-intro">
      <div className="page-intro__row">
        {copy}
        {actions}
      </div>
    </header>
  );
}
