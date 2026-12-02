import { Navigate, useLocation } from 'react-router-dom';
import { LegalPage, legalDocumentFromPath } from '@/features/legal/index';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/dm-mono/latin-400.css';
import '@fontsource/dm-mono/latin-500.css';
import '@fontsource/syne/latin-700.css';

export function Component() {
  const { pathname } = useLocation();
  const doc = legalDocumentFromPath(pathname);
  if (!doc) return <Navigate replace to="/privacy" />;
  return <LegalPage document={doc} />;
}
