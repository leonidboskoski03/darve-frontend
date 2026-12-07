import { useEffect, useRef, useState } from 'react';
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
 *
 * The parent shop may switch the template or moment with a same-origin message
 * ({ type: 'darve-preview', templateId?, scene? }) instead of reloading the frame,
 * and is told once the first card has painted ({ type: 'darve-preview-ready' }).
 */
type Scene = ShowcaseScene | 'auto';
type Shown = { templateId: string; scene: Scene };

const known = (id: unknown): id is string =>
  typeof id === 'string' && registeredTemplates().some((value) => value.id === id);
const sceneOf = (value: unknown): Scene | null =>
  value === 'auto' || showcaseScenes.includes(value as ShowcaseScene) ? (value as Scene) : null;

const params = new URLSearchParams(window.location.search);
const requested = params.get('template');
const initial: Shown = {
  templateId: known(requested) ? requested : registeredTemplates()[0].id,
  scene: sceneOf(params.get('scene')) ?? 'auto',
};
const layout: ShowcaseLayout = { position: 'top_left', marginX: 0, marginY: 0 };
const FADE_MS = 160;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function PreviewHost() {
  const [shown, setShown] = useState(initial);
  const [fading, setFading] = useState(false);
  const target = useRef(initial);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    void document.fonts.ready.then(() =>
      window.requestAnimationFrame(() =>
        window.parent.postMessage({ type: 'darve-preview-ready' }, window.location.origin),
      ),
    );
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== window.location.origin) return;
      const data = event.data as { type?: unknown; templateId?: unknown; scene?: unknown } | null;
      if (!data || data.type !== 'darve-preview') return;
      const next: Shown = {
        templateId: known(data.templateId) ? data.templateId : target.current.templateId,
        scene: sceneOf(data.scene) ?? target.current.scene,
      };
      if (next.templateId === target.current.templateId && next.scene === target.current.scene)
        return;
      target.current = next;
      window.clearTimeout(timer.current);
      if (reducedMotion) {
        setShown(next);
        return;
      }
      // Fade the current card out, swap while invisible, then fade the new one in.
      setFading(true);
      timer.current = window.setTimeout(() => {
        setShown(target.current);
        window.requestAnimationFrame(() => setFading(false));
      }, FADE_MS);
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timer.current);
    };
  }, []);

  return (
    <div
      data-preview-template={shown.templateId}
      data-preview-scene={shown.scene}
      style={{
        opacity: fading ? 0 : 1,
        transition: reducedMotion ? undefined : `opacity ${FADE_MS}ms ease-out`,
      }}
    >
      <TemplatePreview templateId={shown.templateId} scene={shown.scene} layout={layout} />
    </div>
  );
}
