import { createContext, useContext, type ReactNode } from 'react';

export type NavigationLinkProps = {
  to: string;
  className?: string;
  role?: string;
  onClick?: () => void;
  children: ReactNode;
};

type LinkRenderer = (props: NavigationLinkProps) => ReactNode;
const LinkContext = createContext<LinkRenderer>(({ to, ...props }) => <a href={to} {...props} />);

export function NavigationLinks({
  renderLink,
  children,
}: {
  renderLink: LinkRenderer;
  children: ReactNode;
}) {
  return <LinkContext.Provider value={renderLink}>{children}</LinkContext.Provider>;
}

export function NavigationLink(props: NavigationLinkProps) {
  const renderLink = useContext(LinkContext);
  return renderLink(props);
}
