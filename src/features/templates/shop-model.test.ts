import { expect, it } from 'vitest';
import type { TemplateItem } from '@/services/templates/index';
import { previewUrl, shopFamilies } from './shop-model';

const item = (id: string): TemplateItem => ({
  id,
  displayName: id,
  assetVersion: 1,
  priceRevision: 1,
  amount: '25',
  available: true,
  owned: false,
  ownershipState: 'not_owned',
  palette: null,
});

it('groups catalogue entries into looks and offers only listed colours', () => {
  const families = shopFamilies([
    item('glass_kick'),
    item('minimal_glass'),
    item('standalone'),
    item('future_look'),
  ]);
  expect(families.map((family) => family.id)).toEqual(['standalone', 'glass', 'future_look']);
  expect(families[1]!.colours.map((colour) => [colour.id, colour.item.id])).toEqual([
    ['default', 'minimal_glass'],
    ['kick', 'glass_kick'],
  ]);
  expect(families[2]!.colours).toHaveLength(1);
});

it('drops a look staff hid for everyone (every colour unavailable)', () => {
  const hidden = (id: string) => ({ ...item(id), available: false, owned: true });
  const families = shopFamilies([
    hidden('glass_kick'),
    hidden('minimal_glass'),
    item('standalone'),
    hidden('future_look'),
  ]);
  expect(families.map((family) => family.id)).toEqual(['standalone']);
});

it('lists no look the catalogue does not offer', () => {
  expect(shopFamilies([])).toEqual([]);
});

it('previews through the isolated same-origin entry only', () => {
  expect(previewUrl('glass_twitch', 'funded')).toBe(
    '/template-preview.html?template=glass_twitch&scene=funded',
  );
});

it('adds staff colours after a look’s built-in colours and previews them on its own design', () => {
  const sunset = {
    id: 'sunset',
    name: 'Sunset',
    accent: '#ff7a1a',
    soft: '#ffd2a8',
    mid: '#3a1d0c',
    deep: '#140904',
  };
  const families = shopFamilies([
    item('minimal_glass'),
    { ...item('minimal_glass_p_sunset'), palette: sunset },
    { ...item('minimal_glass_p_broken'), palette: { ...sunset, id: 'broken', accent: 'red' } },
    { ...item('orphan_p_sunset'), palette: sunset },
  ]);
  expect(families.map((family) => family.id)).toEqual(['glass']);
  const colours = families[0]!.colours;
  expect(colours.map((colour) => [colour.id, colour.label, colour.swatch])).toEqual([
    ['default', 'Default', '#a00070'],
    ['p:sunset', 'Sunset', '#ff7a1a'],
  ]);
  expect(colours[1]!.preview).toEqual({
    templateId: 'minimal_glass',
    palette: { accent: '#ff7a1a', soft: '#ffd2a8', mid: '#3a1d0c', deep: '#140904' },
  });
});
