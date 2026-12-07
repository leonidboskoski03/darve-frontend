import { expect, it } from 'vitest';
import { registeredTemplates } from './registry';
import {
  hasCardDesign,
  paletteMember,
  paletteVariables,
  resolvePaletteDescriptor,
  supportedTemplate,
} from './palette';

const sunset = {
  id: 'sunset',
  name: 'Sunset',
  accent: '#ff7a1a',
  soft: '#ffd2a8',
  mid: '#3a1d0c',
  deep: '#140904',
};

it('reads a staff colour id as its look and palette', () => {
  expect(paletteMember('minimal_glass_p_sunset')).toEqual({
    lookId: 'minimal_glass',
    paletteId: 'sunset',
  });
  expect(paletteMember('glass_twitch')).toBeNull();
  expect(paletteMember('minimal_glass_p_X')).toBeNull();
});

it('resolves a staff colour only onto its look’s exact registered renderer', () => {
  const entry = registered('minimal_glass');
  const served = {
    templateId: 'minimal_glass_p_sunset',
    assetVersion: 1,
    available: true,
    renderer: { key: entry.key, hash: entry.hash },
    palette: sunset,
  };
  expect(resolvePaletteDescriptor(served)).toMatchObject({
    templateId: 'minimal_glass',
    assetVersion: entry.version,
    palette: sunset,
  });
  for (const changed of [
    { ...served, renderer: { key: entry.key, hash: 'f'.repeat(64) } },
    { ...served, renderer: null },
    { ...served, palette: { ...sunset, id: 'other' } },
    { ...served, palette: { ...sunset, accent: 'url(x)' } },
    { ...served, templateId: 'unknown_look_p_sunset' },
  ])
    expect(resolvePaletteDescriptor(changed)).toBe(changed);
});

it('names supported staff colours and keeps CSS values to #rrggbb', () => {
  expect(supportedTemplate('minimal_glass_p_sunset', 1, sunset)).toMatch(/ · Sunset$/);
  expect(supportedTemplate('minimal_glass_p_sunset', 1, null)).toBeNull();
  expect(hasCardDesign('minimal_glass_p_sunset', 1)).toBe(true);
  expect(hasCardDesign('unknown_p_sunset', 1)).toBe(false);
  expect(paletteVariables(sunset)['--pal-accent']).toBe('#ff7a1a');
  expect(paletteVariables({ ...sunset, deep: 'red;}' })).toEqual({});
});

function registered(id: string) {
  const found = registeredTemplates().find((entry) => entry.id === id);
  if (!found) throw new Error('registry entry missing: ' + id);
  return found;
}
