import { useMemo, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { paletteVariables } from '@/entities/overlay-template/index';
import type { OverlayReader } from '@/services/overlay/index';
import { paletteReader } from './palette-reader';
import { OverlayDisplay } from './round-display';
import './palette.css';

/**
 * B76 staff colours sit outside the verified template sources: this wrapper maps a
 * served palette colour onto its look's registered renderer and sets four colour
 * variables that palette.css applies over the look's own colours.
 */
export function PaletteFrame({ palette, children }: { palette: unknown; children: ReactNode }) {
  const variables: CSSProperties = paletteVariables(palette);
  const active = Object.keys(variables).length > 0;
  return (
    <div className="obs-palette" data-palette={active ? '' : undefined} style={variables}>
      {children}
    </div>
  );
}

export function PalettedOverlayDisplay({ reader }: { reader: OverlayReader }) {
  const wrapped = useMemo(() => paletteReader(reader), [reader]);
  const palette = useSyncExternalStore(reader.subscribe, wrapped.palette);
  return (
    <PaletteFrame palette={palette}>
      <OverlayDisplay reader={wrapped.reader} />
    </PaletteFrame>
  );
}
