import { createRoot } from 'react-dom/client';
import { PreviewHost } from './template-preview-host';

/* Shop preview frame entry; see template-preview-host.tsx. */
const root = document.getElementById('root');
if (!root) throw new Error('Preview root is missing.');
createRoot(root).render(<PreviewHost />);
