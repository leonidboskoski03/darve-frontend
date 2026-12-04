import { createRoot } from 'react-dom/client';
import { registeredTemplates } from '@/entities/overlay-template/index';
import {
  TemplatePreview,
  showcaseScenes,
  type ShowcaseLayout,
  type ShowcaseScene,
} from '@/features/overlay-display/index';

/*
 * Shop preview frame: one registered template with invented data only. It makes
 * no API calls and holds no grant; the card is pinned top-left so the parent can
 * crop the frame to the card. Query: ?template=<id>&scene=<auto|collecting|funding|funded>
 */
const params = new URLSearchParams(window.location.search);
const requested = params.get('template');
const template =
  registeredTemplates().find((value) => value.id === requested) ?? registeredTemplates()[0];
const sceneParam = params.get('scene');
const scene: ShowcaseScene | 'auto' = showcaseScenes.includes(sceneParam as ShowcaseScene)
  ? (sceneParam as ShowcaseScene)
  : 'auto';
const layout: ShowcaseLayout = { position: 'top_left', marginX: 0, marginY: 0 };

const root = document.getElementById('root');
if (!root) throw new Error('Preview root is missing.');
createRoot(root).render(<TemplatePreview templateId={template.id} scene={scene} layout={layout} />);
