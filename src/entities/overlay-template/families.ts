/**
 * Template looks and their colour versions. Each look has a default build plus
 * Twitch, YouTube, Kick and Darve colours; the ids match the backend catalogue.
 */
export type TemplateColour = 'default' | 'twitch' | 'youtube' | 'kick' | 'darve';

export const templateColours: { id: TemplateColour; label: string; swatch: string }[] = [
  { id: 'default', label: 'Default', swatch: '#a00070' },
  { id: 'twitch', label: 'Twitch', swatch: '#9146ff' },
  { id: 'youtube', label: 'YouTube', swatch: '#ff2e3f' },
  { id: 'kick', label: 'Kick', swatch: '#53fc18' },
  { id: 'darve', label: 'Darve', swatch: '#a00070' },
];

export type TemplateFamily = {
  id: string;
  label: string;
  ids: Record<TemplateColour, string>;
};

export const templateFamilies: TemplateFamily[] = (
  [
    ['standalone', 'Standalone', 'standalone', 'standalone'],
    ['compact', 'Compact', 'compact', 'darve_compact'],
    ['glass', 'Glass', 'glass', 'minimal_glass'],
    ['neon', 'Neon', 'neon', 'neon_pulse'],
    ['classic', 'Classic', 'classic', 'classic'],
    ['drift', 'Drift', 'drift', 'drift'],
    ['contour', 'Contour', 'contour', 'contour'],
    ['halo', 'Halo', 'halo', 'halo'],
    ['ripple', 'Ripple', 'ripple', 'ripple'],
    ['comet', 'Comet', 'comet', 'comet'],
    ['stardust', 'Stardust', 'stardust', 'stardust'],
  ] as const
).map(([id, label, prefix, base]) => ({
  id,
  label,
  ids: {
    default: base,
    twitch: prefix + '_twitch',
    youtube: prefix + '_youtube',
    kick: prefix + '_kick',
    darve: prefix + '_darve',
  },
}));

/** The look a template id belongs to, with its colour. */
export function templateFamily(templateId: string) {
  for (const family of templateFamilies) {
    const colour = (Object.keys(family.ids) as TemplateColour[]).find(
      (key) => family.ids[key] === templateId,
    );
    if (colour) return { family, colour };
  }
  return null;
}
