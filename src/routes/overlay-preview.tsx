import { PaletteFrame, TemplatePreview } from '@/features/overlay-display/index';
import {
  resolveOverlayTemplate,
  resolvePaletteDescriptor,
} from '@/entities/overlay-template/index';
import type { Preferences } from '@/services/overlay/index';

const layout = { position: 'top_left', marginX: 0, marginY: 0 } as const;

/** A still sample of the creator's chosen template, with invented challenge data. */
export function overlayPreview(template: Preferences['template']) {
  const descriptor = resolveOverlayTemplate(resolvePaletteDescriptor(template));
  return descriptor ? (
    <PaletteFrame palette={template.palette}>
      <TemplatePreview templateId={descriptor.id} layout={layout} scene="funding" still />
    </PaletteFrame>
  ) : null;
}
