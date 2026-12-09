import { useContext, useEffect } from 'react';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { CreatorAccess } from '@/features/creator-access/index';
import { OverlaySettings } from '@/features/overlay-settings/index';
import { PaletteFrame, TemplatePreview } from '@/features/overlay-display/index';
import { OverlayLooks } from '@/features/templates/index';
import {
  resolveOverlayTemplate,
  resolvePaletteDescriptor,
} from '@/entities/overlay-template/index';
import type { Preferences } from '@/services/overlay/index';

const layout = { position: 'top_left', marginX: 0, marginY: 0 } as const;

function preview(template: Preferences['template']) {
  const descriptor = resolveOverlayTemplate(resolvePaletteDescriptor(template));
  return descriptor ? (
    <PaletteFrame palette={template.palette}>
      <TemplatePreview templateId={descriptor.id} layout={layout} scene="funding" still />
    </PaletteFrame>
  ) : null;
}

function Configured() {
  const { controller, snapshot } = useCreatorSession();
  if (snapshot.phase !== 'authenticated' || snapshot.user?.termsStatus.status !== 'accepted')
    return (
      <CreatorAccess
        runtime={{ origin: controller.origin!, session: controller, snapshot }}
        notice={null}
        mode="connect"
      />
    );
  return (
    <OverlaySettings
      key={snapshot.scope.id}
      session={controller}
      Looks={OverlayLooks}
      preview={preview}
    />
  );
}
export function Component() {
  const session = useContext(CreatorSessionContext);
  useEffect(() => {
    document.title = 'OBS display — Darve';
  }, []);
  return session?.origin ? (
    <Configured />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode="connect" />
  );
}
