import {
  paletteMember,
  templateColours,
  templateFamilies,
  validPalette,
  type PaletteColours,
} from '@/entities/overlay-template/index';
import type { TemplateItem, TemplateResources } from '@/services/templates/index';

export type ShopScene = 'auto' | 'collecting' | 'funding' | 'funded';
export const shopScenes: { id: ShopScene; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'collecting', label: 'Collecting' },
  { id: 'funding', label: 'Funding' },
  { id: 'funded', label: 'Funded' },
];

export type ShopColourOption = {
  /** A built-in colour ('default', 'twitch', …) or 'p:<palette>' for a staff colour. */
  id: string;
  label: string;
  swatch: string;
  item: TemplateItem;
  /** Staff colours preview on the look's own renderer with these colours. */
  preview: { templateId: string; palette: PaletteColours | null };
};
export type ShopFamily = { id: string; name: string; colours: ShopColourOption[] };
export type Ownership = TemplateItem['ownershipState'];

/** Groups the backend catalogue into looks; only colours the catalogue lists are offered. */
export function shopFamilies(templates: TemplateItem[]): ShopFamily[] {
  const grouped = new Set<string>();
  const families = templateFamilies.flatMap((family) => {
    const colours = templateColours.flatMap((colour) => {
      const item = templates.find((value) => value.id === family.ids[colour.id]);
      // Unavailable colours (withdrawn, or a look staff hid for everyone) are not listed.
      if (!item?.available) return [];
      grouped.add(item.id);
      return [{ ...colour, item, preview: { templateId: item.id, palette: null } }];
    });
    if (!colours.length) return [];
    // Staff colours (B76) of this look follow its built-in colours.
    const look = family.ids.default;
    const palettes = templates.flatMap((item) => {
      const member = paletteMember(item.id);
      if (member?.lookId !== look || !item.available || !validPalette(item.palette)) return [];
      grouped.add(item.id);
      const { accent, soft, mid, deep } = item.palette;
      return [
        {
          id: 'p:' + member.paletteId,
          label: item.palette.name,
          swatch: accent,
          item,
          preview: { templateId: look, palette: { accent, soft, mid, deep } },
        },
      ];
    });
    return [{ id: family.id, name: family.label, colours: [...colours, ...palettes] }];
  });
  // A catalogue entry without a known look still shows, as a one-colour product.
  const rest = templates
    .filter((item) => !grouped.has(item.id) && item.available && !paletteMember(item.id))
    .map((item) => ({
      id: item.id,
      name: item.displayName,
      colours: [{ ...templateColours[0]!, item, preview: { templateId: item.id, palette: null } }],
    }));
  return [...families, ...rest];
}

export function ownership(resources: TemplateResources | undefined, item: TemplateItem): Ownership {
  const recorded = resources?.entitlements.data.templates.find((row) => row.id === item.id);
  return recorded?.ownershipState ?? item.ownershipState;
}

/** One frame that draws every catalogue card; see CatalogueFrame in shop.tsx. */
export const gridPreviewUrl = '/template-preview.html?mode=grid';

/** Same-origin preview frame: invented data only, card pinned top-left for cropping. */
export function previewUrl(templateId: string, scene: ShopScene) {
  return (
    '/template-preview.html?' + new URLSearchParams({ template: templateId, scene }).toString()
  );
}
