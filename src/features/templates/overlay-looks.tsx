import { useMemo, useSyncExternalStore, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { ActionLink } from '@/design-system/action-link';
import { Button } from '@/design-system/button';
import { MenuSelect } from '@/design-system/menu-select';
import { supportedTemplate } from '@/entities/overlay-template/index';
import { ownership, shopFamilies, type ShopColourOption } from './shop-model';
import type { CreatorSession } from '@/services/creator-session/index';
import { createTemplateClient, createTemplateSelectionClient } from '@/services/templates/index';

export function OverlayLooks({
  session,
  disabled,
  onSelecting,
}: {
  session: CreatorSession;
  disabled: boolean;
  onSelecting: (selecting: boolean) => void;
}) {
  const templates = useMemo(() => createTemplateClient(session), [session]);
  const selector = useMemo(
    () =>
      createTemplateSelectionClient(session, (id, version, palette) =>
        Boolean(supportedTemplate(id, version, palette)),
      ),
    [session],
  );
  const { scope } = selector;
  const state = useSyncExternalStore(selector.subscribe, selector.getSnapshot);
  const resources = useQuery(
    {
      queryKey: scope.key(['templates', 'resources']),
      queryFn: ({ signal }) => templates.resources(signal),
      retry: false,
    },
    scope.queryClient,
  );
  const selection = useQuery(
    {
      queryKey: scope.key(['templates', 'selection']),
      queryFn: ({ signal }) => selector.read(signal),
      retry: false,
    },
    scope.queryClient,
  );
  const families = shopFamilies(resources.data?.catalogue.data.templates ?? []);
  const selected = selection.data?.data;
  const family = families.find((look) =>
    look.colours.some(({ item }) => item.id === selected?.templateId),
  );
  const active = family?.colours.find(({ item }) => item.id === selected?.templateId);
  const error = resources.isError || selection.isError;
  const busy =
    disabled || resources.isFetching || selection.isFetching || error || Boolean(state.attempt);
  const canChoose = ({ item }: ShopColourOption) =>
    ownership(resources.data, item) === 'owned' &&
    Boolean(supportedTemplate(item.id, item.assetVersion, item.palette));
  const choose = async (option: ShopColourOption) => {
    if (
      busy ||
      !resources.data ||
      !selection.data ||
      !canChoose(option) ||
      selected?.templateId === option.item.id
    )
      return;
    onSelecting(true);
    try {
      selector.prepare(resources.data, selection.data, option.item.id);
      await selector.select(true);
    } finally {
      if (!scope.signal.aborted) {
        await selection.refetch();
        onSelecting(false);
      }
    }
  };
  return (
    <div className="obs-templates">
      <label className="obs-templates__label" htmlFor="obs-style">
        Style
      </label>
      <div className="obs-style-row">
        <MenuSelect
          id="obs-style"
          aria-label="Style"
          className="obs-style-control"
          value={family?.id ?? ''}
          placeholder={selected ? 'Selected look unavailable' : 'Choose a style'}
          disabled={disabled || !selected || !resources.data}
          options={families.map((look) => {
            const owned = look.colours.some(canChoose);
            return {
              value: look.id,
              label: look.name,
              disabled: busy || !owned,
              status: look === family ? 'Active' : owned ? undefined : 'Locked',
            };
          })}
          onChange={(id) => {
            const owned = families.find((look) => look.id === id)?.colours.filter(canChoose);
            const colour = owned?.find((option) => option.id === active?.id) ?? owned?.[0];
            if (colour) void choose(colour).catch(() => undefined);
          }}
        />
        <ActionLink href="/shop" className="obs-shop-link" aria-label="Open Shop">
          <ShoppingBag size={16} aria-hidden="true" />
          Shop
        </ActionLink>
      </div>
      <p className="obs-templates__label">Colour</p>
      <div className="obs-swatches" role="group" aria-label="Colour">
        {family?.colours.map((option) => {
          const owned = canChoose(option);
          return (
            <button
              key={option.id}
              type="button"
              className={'obs-swatch' + (active === option ? ' is-active' : '')}
              aria-label={option.label}
              title={owned ? option.label : option.label + ' · Locked'}
              aria-pressed={active === option}
              disabled={!owned}
              aria-disabled={busy || undefined}
              style={{ '--swatch': option.swatch } as CSSProperties}
              onClick={() => void choose(option).catch(() => undefined)}
            />
          );
        })}
      </div>
      {family && active && (
        <p className="obs-variant-name">
          {family.name} · {active.label}
        </p>
      )}
      {error && <p role="alert">Couldn’t load overlay looks.</p>}
      {state.phase === 'checked' && (
        <p role="status">The look didn’t change. Choose a colour to try again.</p>
      )}
      {error && (
        <Button
          tone="quiet"
          onClick={() => {
            void Promise.all([resources.refetch(), selection.refetch()]);
          }}
        >
          Refresh looks
        </Button>
      )}
    </div>
  );
}
