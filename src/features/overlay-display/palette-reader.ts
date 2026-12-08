import { resolvePaletteDescriptor } from '@/entities/overlay-template/index';
import type { OverlayReader } from '@/services/overlay/index';

type Value = ReturnType<OverlayReader['getSnapshot']>;

function mapValue(value: Value): { value: Value; palette: unknown } {
  const frame = value.snapshot;
  if (!frame || !('template' in frame.preferences)) return { value, palette: null };
  const preferences = frame.preferences;
  const resolved = resolvePaletteDescriptor(preferences.template);
  if (resolved === preferences.template) return { value, palette: null };
  return {
    value: {
      ...value,
      snapshot: {
        ...frame,
        preferences: { ...preferences, template: resolved },
      },
    },
    palette: preferences.template.palette,
  };
}

/** The reader as the display sees it: palette colours resolved, references stable. */
export function paletteReader(reader: OverlayReader) {
  let input: Value | undefined;
  let output: { value: Value; palette: unknown } = { value: reader.getSnapshot(), palette: null };
  const current = () => {
    const value = reader.getSnapshot();
    if (value !== input) {
      input = value;
      output = mapValue(value);
    }
    return output;
  };
  const wrapped: OverlayReader = { ...reader, getSnapshot: () => current().value };
  return { reader: wrapped, palette: () => current().palette };
}
