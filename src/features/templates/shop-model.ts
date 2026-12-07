import {
  templateColours,
  templateFamilies,
  type TemplateColour,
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
  id: TemplateColour;
  label: string;
  swatch: string;
  item: TemplateItem;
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
      return [{ ...colour, item }];
    });
    return colours.length ? [{ id: family.id, name: family.label, colours }] : [];
  });
  // A catalogue entry without a known look still shows, as a one-colour product.
  const rest = templates
    .filter((item) => !grouped.has(item.id) && item.available)
    .map((item) => ({
      id: item.id,
      name: item.displayName,
      colours: [{ ...templateColours[0]!, item }],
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
