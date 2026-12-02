import type { ReactNode } from 'react';

export function PageIntro({
  title,
  lede,
  children,
  actions,
  titleId,
}: {
  title: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  titleId?: string;
}) {
  const copy = (
    <div className="page-intro__copy">
      <h2 className="page-intro__title" id={titleId}>
        {title}
      </h2>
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
