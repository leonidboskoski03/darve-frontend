import { catalogueTemplate, registeredTemplates } from './registry';

/**
 * B76 staff colours. A palette colour of a look ('<look>_p_<palette>') reuses the
 * look's verified renderer (the backend serves the same renderer key and hash) and
 * only swaps four colours. Nothing here loads code: the colour resolves to a renderer
 * that is already registered, and the colours are re-checked as #rrggbb before use.
 */
export type PaletteColours = { accent: string; soft: string; mid: string; deep: string };
export type TemplatePalette = PaletteColours & { id: string; name: string };

type Descriptor = {
  templateId: string;
  assetVersion: number;
  available: boolean;
  renderer: { key: string; hash: string | null } | null;
  palette?: TemplatePalette | null | undefined;
};

const memberPattern = /^([a-z][a-z0-9_-]{0,63})_p_([a-z][a-z0-9]{1,15})$/;
const hex = /^#[0-9a-f]{6}$/;

/** The look and palette of a palette colour id, or null for a built-in colour. */
export function paletteMember(templateId: string) {
  const match = memberPattern.exec(templateId);
  return match ? { lookId: match[1]!, paletteId: match[2]! } : null;
}

export function validPalette(value: unknown): value is PaletteColours {
  const palette = value as Partial<Record<keyof PaletteColours, unknown>> | null;
  return (
    !!palette &&
    (['accent', 'soft', 'mid', 'deep'] as const).every(
      (key) => typeof palette[key] === 'string' && hex.test(palette[key]),
    )
  );
}

/**
 * Maps a served palette colour onto its look's registered renderer (exact key and
 * hash), keeping the palette. Anything else, or a mismatch, is returned unchanged so
 * the normal allowlist decides (an unknown id stays unsupported).
 */
export function resolvePaletteDescriptor<T extends Descriptor>(value: T): T {
  const member = paletteMember(value.templateId);
  const renderer = value.renderer;
  if (!member || !renderer || value.palette?.id !== member.paletteId) return value;
  if (!validPalette(value.palette)) return value;
  const entry = registeredTemplates().find(
    (item) => item.id === member.lookId && item.key === renderer.key && item.hash === renderer.hash,
  );
  return entry ? { ...value, templateId: entry.id, assetVersion: entry.version } : value;
}

/**
 * The name of a template this build can show, or null. A staff colour is supported
 * when its look is registered and its palette is valid; OBS still checks the served
 * renderer key and hash before drawing it.
 */
export function supportedTemplate(id: string, version: number, palette?: unknown) {
  const member = paletteMember(id);
  if (!member) return catalogueTemplate(id, version)?.name ?? null;
  const value = palette as Partial<TemplatePalette> | null | undefined;
  const name = typeof value?.name === 'string' ? value.name : member.paletteId;
  if (value?.id !== member.paletteId || !validPalette(value)) return null;
  const look = registeredTemplates().find((entry) => entry.id === member.lookId);
  return look ? look.name + ' · ' + name : null;
}

/** Whether this build has a card design for the id (a staff colour uses its look's). */
export function hasCardDesign(id: string, version: number) {
  const member = paletteMember(id);
  return member
    ? registeredTemplates().some((entry) => entry.id === member.lookId)
    : Boolean(catalogueTemplate(id, version));
}

/** CSS custom properties read by palette.css; empty for an invalid palette. */
export function paletteVariables(palette: unknown): Record<string, string> {
  if (!validPalette(palette)) return {};
  return {
    '--pal-accent': palette.accent,
    '--pal-soft': palette.soft,
    '--pal-mid': palette.mid,
    '--pal-deep': palette.deep,
  };
}
