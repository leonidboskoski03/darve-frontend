import { Navigate, useLocation } from 'react-router-dom';
import { LegalPage, legalDocumentFromPath } from '@/features/legal/index';
import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import '@fontsource/syne/latin-700.css';

export function Component() {
  const { pathname } = useLocation();
  const doc = legalDocumentFromPath(pathname);
  if (!doc) return <Navigate replace to="/privacy" />;
  return <LegalPage document={doc} />;
}
