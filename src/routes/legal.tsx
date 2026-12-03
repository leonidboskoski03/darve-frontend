import { Navigate, useLocation } from 'react-router-dom';
import { LegalPage, legalDocumentFromPath } from '@/features/legal/index';

export function Component() {
  const { pathname } = useLocation();
  const doc = legalDocumentFromPath(pathname);
  if (!doc) return <Navigate replace to="/privacy" />;
  return <LegalPage document={doc} />;
}
