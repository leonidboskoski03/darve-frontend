import { useEffect, useRef, useState } from 'react';
import {
  registeredTemplates,
  validPalette,
  type PaletteColours,
} from '@/entities/overlay-template/index';
import {
  PaletteFrame,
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
 * ({ type: 'darve-preview', templateId?, scene?, palette? }) instead of reloading the frame,
 * where palette is a staff colour (four #rrggbb values) or null for the look's own colours,
 * and is told once the first card has painted ({ type: 'darve-preview-ready' }).
 *
 * With ?mode=grid one frame draws a whole catalogue: the parent lays the frame over its
 * grid and sends each card's slot ({ type: 'darve-preview-grid', cards }), so the shop
 * boots this app once instead of once per card. The frame says hello when it can listen.
 */
type Scene = ShowcaseScene | 'auto';
type Shown = { templateId: string; scene: Scene; palette: PaletteColours | null };

const known = (id: unknown): id is string =>
  typeof id === 'string' && registeredTemplates().some((value) => value.id === id);
const sceneOf = (value: unknown): Scene | null =>
  value === 'auto' || showcaseScenes.includes(value as ShowcaseScene) ? (value as Scene) : null;

const params = new URLSearchParams(window.location.search);
const requested = params.get('template');
const initial: Shown = {
  templateId: known(requested) ? requested : registeredTemplates()[0].id,
  scene: sceneOf(params.get('scene')) ?? 'auto',
  palette: null,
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
      const data = event.data as {
        type?: unknown;
        templateId?: unknown;
        scene?: unknown;
        palette?: unknown;
      } | null;
      if (!data || data.type !== 'darve-preview') return;
      const next: Shown = {
        templateId: known(data.templateId) ? data.templateId : target.current.templateId,
        scene: sceneOf(data.scene) ?? target.current.scene,
        palette:
          data.palette === null
            ? null
            : validPalette(data.palette)
              ? data.palette
              : target.current.palette,
      };
      if (
        next.templateId === target.current.templateId &&
        next.scene === target.current.scene &&
        JSON.stringify(next.palette) === JSON.stringify(target.current.palette)
      )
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
      <PaletteFrame palette={shown.palette}>
        <TemplatePreview templateId={shown.templateId} scene={shown.scene} layout={layout} />
      </PaletteFrame>
    </div>
  );
}

const CARD_WIDTH = 960;
const CARD_HEIGHT = 236;
const REVEAL_STAGGER_MS = 70;
type GridCard = { key: string; templateId: string; x: number; y: number; width: number };

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
function gridCards(value: unknown): GridCard[] | null {
  if (!Array.isArray(value) || value.length > 200) return null;
  const cards: GridCard[] = [];
  for (const item of value as unknown[]) {
    const card = item as Partial<Record<keyof GridCard, unknown>> | null;
    if (
      !card ||
      typeof card.key !== 'string' ||
      !known(card.templateId) ||
      !finite(card.x) ||
      !finite(card.y) ||
      !finite(card.width) ||
      card.width <= 0
    )
      return null;
    cards.push({
      key: card.key,
      templateId: card.templateId,
      x: card.x,
      y: card.y,
      width: card.width,
    });
  }
  return cards;
}

export function GridHost() {
  const [cards, setCards] = useState<GridCard[]>([]);
  const [shown, setShown] = useState(false);
  const told = useRef(false);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== window.location.origin) return;
      const data = event.data as { type?: unknown; cards?: unknown } | null;
      if (!data || data.type !== 'darve-preview-grid') return;
      const next = gridCards(data.cards);
      if (next) setCards(next);
    };
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'darve-preview-hello' }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (told.current || !cards.length) return;
    told.current = true;
    void document.fonts.ready.then(() =>
      window.requestAnimationFrame(() => {
        setShown(true);
        window.parent.postMessage({ type: 'darve-preview-ready' }, window.location.origin);
      }),
    );
  }, [cards.length]);

  return cards.map((card, index) => (
    <div
      key={card.key}
      data-preview-template={card.templateId}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        overflow: 'hidden',
        // A transform makes this box the containing block for the fixed OBS stage.
        transformOrigin: 'top left',
        transform: `translate(${card.x}px, ${card.y}px) scale(${card.width / CARD_WIDTH})`,
        opacity: shown ? 1 : 0,
        transition: reducedMotion
          ? undefined
          : `opacity 320ms ease-out ${index * REVEAL_STAGGER_MS}ms`,
      }}
    >
      <TemplatePreview templateId={card.templateId} scene="auto" layout={layout} />
    </div>
  ));
}
