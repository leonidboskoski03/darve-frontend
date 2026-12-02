/** OBS style picker — mirrors Shop families for design preview (no shop import). */

export type OverlayColourId = 'default' | 'twitch' | 'youtube' | 'kick' | 'darve';

export type OverlayColour = {
  id: OverlayColourId;
  label: string;
  templateId: string;
  swatch: string;
};

export type OverlayStyleFamily = {
  id: 'compact' | 'glass' | 'sky';
  name: string;
  /** Design-demo default; live owned state comes from entitlements when present. */
  owned: boolean;
  colours: OverlayColour[];
};

const platformSwatches: {
  id: Exclude<OverlayColourId, 'default'>;
  label: string;
  swatch: string;
}[] = [
  { id: 'twitch', label: 'Twitch', swatch: '#9146ff' },
  { id: 'youtube', label: 'YouTube', swatch: '#ff2e3f' },
  { id: 'kick', label: 'Kick', swatch: '#53fc18' },
  { id: 'darve', label: 'Darve', swatch: '#a00070' },
];

function colourSet(prefix: string, base: string, defaultSwatch: string): OverlayColour[] {
  return [
    {
      id: 'default',
      label: 'Default',
      swatch: defaultSwatch,
      templateId: base,
    },
    ...platformSwatches.map(({ id, label, swatch }) => ({
      id,
      label,
      swatch,
      templateId: `${prefix}_${id}`,
    })),
  ];
}

export const overlayStyleFamilies: OverlayStyleFamily[] = [
  {
    id: 'compact',
    name: 'Compact',
    owned: true,
    colours: colourSet('compact', 'darve_compact', '#a00070'),
  },
  {
    id: 'glass',
    name: 'Glass',
    owned: false,
    colours: colourSet('glass', 'minimal_glass', '#9fd0ff'),
  },
  {
    id: 'sky',
    name: 'Starwars',
    owned: false,
    colours: colourSet('drift', 'drift', '#b9c6ff'),
  },
];

export function familyForTemplate(templateId: string): OverlayStyleFamily {
  return (
    overlayStyleFamilies.find((family) =>
      family.colours.some((colour) => colour.templateId === templateId),
    ) ?? overlayStyleFamilies[0]!
  );
}

export function colourForTemplate(family: OverlayStyleFamily, templateId: string): OverlayColour {
  return family.colours.find((colour) => colour.templateId === templateId) ?? family.colours[0]!;
}
