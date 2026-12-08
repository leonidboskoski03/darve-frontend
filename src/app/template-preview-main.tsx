import { createRoot } from 'react-dom/client';
import { GridHost, PreviewHost } from './template-preview-host';

/* Shop preview frame entry; see template-preview-host.tsx. */
const grid = new URLSearchParams(window.location.search).get('mode') === 'grid';
const root = document.getElementById('root');
if (!root) throw new Error('Preview root is missing.');
createRoot(root).render(grid ? <GridHost /> : <PreviewHost />);
