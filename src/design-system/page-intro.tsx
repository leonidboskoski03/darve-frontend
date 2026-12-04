import type { ReactNode } from 'react';

export function PageIntro({
  title,
  lede,
  children,
  actions,
  titleId,
  level = 2,
}: {
  title: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  titleId?: string;
  /** Page heading level; 1 when the intro is the page's main heading. */
  level?: 1 | 2;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  const copy = (
    <div className="page-intro__copy">
      <Heading className="page-intro__title" id={titleId}>
        {title}
      </Heading>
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
