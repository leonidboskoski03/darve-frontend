import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { NavigationLinks, type NavigationLinkProps } from '@/design-system/navigation-link';

const renderLink = (props: NavigationLinkProps) => <Link {...props} />;

export function ClientNavigation({ children }: { children: ReactNode }) {
  return <NavigationLinks renderLink={renderLink}>{children}</NavigationLinks>;
}
