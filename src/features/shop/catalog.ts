export type ShopColour = 'default' | 'twitch' | 'youtube' | 'kick' | 'darve';

export type ShopColourOption = {
  id: ShopColour;
  label: string;
  templateId: string;
  swatch: string;
};

export type ShopFamily = {
  id: 'compact' | 'glass' | 'sky';
  name: string;
  blurb: string;
  owned: boolean;
  coinPrice: string | null;
  moneyLabel: string | null;
  colours: ShopColourOption[];
};

const platformSwatches: { id: Exclude<ShopColour, 'default'>; label: string; swatch: string }[] = [
  { id: 'twitch', label: 'Twitch', swatch: '#9146ff' },
  { id: 'youtube', label: 'YouTube', swatch: '#ff2e3f' },
  { id: 'kick', label: 'Kick', swatch: '#53fc18' },
  { id: 'darve', label: 'Darve', swatch: '#a00070' },
];

function colourSet(prefix: string, base: string, defaultSwatch: string): ShopColourOption[] {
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

/** Design-preview catalogue only — not a payment or ownership authority. */
export const shopFamilies: ShopFamily[] = [
  {
    id: 'compact',
    name: 'Compact',
    blurb: 'Included with your account.',
    owned: true,
    coinPrice: null,
    moneyLabel: null,
    colours: colourSet('compact', 'darve_compact', '#a00070'),
  },
  {
    id: 'glass',
    name: 'Glass',
    blurb: 'Frosted panes. Preview before you unlock.',
    owned: false,
    coinPrice: '120',
    moneyLabel: '€7.99',
    colours: colourSet('glass', 'minimal_glass', '#9fd0ff'),
  },
  {
    id: 'sky',
    name: 'Starwars',
    blurb: 'Open sky motion. Preview before you unlock.',
    owned: false,
    coinPrice: '120',
    moneyLabel: '€7.99',
    colours: colourSet('drift', 'drift', '#b9c6ff'),
  },
];

export type ShopScene = 'collecting' | 'funding' | 'funded';

/**
 * Shop embeds pin the OBS card to the top-left with zero margin so the iframe
 * can be cropped exactly to the 960×236 card — nothing cut off.
 */
export function showcasePreviewUrl(templateId: string, scene: ShopScene = 'funding') {
  const query = new URLSearchParams({
    template: templateId,
    scene,
    controls: '0',
    position: 'top_left',
    mx: '0',
    my: '0',
    // Dark stage kills white corner fringing when the card is scaled in an iframe.
    stage: 'dark',
  });
  return `/tests/fixtures/showcase.html?${query.toString()}`;
}
