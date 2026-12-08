import { useMemo, useSyncExternalStore, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ShoppingBag } from 'lucide-react';
import { ActionLink } from '@/design-system/action-link';
import { Button } from '@/design-system/button';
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
        <div className="obs-style-control">
          <select
            id="obs-style"
            className="obs-style-trigger"
            value={family?.id ?? ''}
            disabled={busy || !selected}
            onChange={(event) => {
              const look = families.find(({ id }) => id === event.target.value);
              const owned = look?.colours.filter(canChoose);
              const colour = owned?.find(({ id }) => id === active?.id) ?? owned?.[0];
              if (colour) void choose(colour).catch(() => undefined);
            }}
          >
            {!family && (
              <option value="">{selected ? 'Selected look unavailable' : 'Choose a style'}</option>
            )}
            {families.map((look) => {
              const owned = look.colours.some(canChoose);
              return (
                <option key={look.id} value={look.id} disabled={!owned}>
                  {look.name}
                  {owned ? '' : ' · Locked'}
                </option>
              );
            })}
          </select>
          <ChevronDown className="obs-style-chevron" size={14} aria-hidden="true" />
        </div>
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
      {state.phase === 'unconfirmed' && (
        <p role="status">Selection unconfirmed. Refresh looks to check the current style.</p>
      )}
      {state.phase === 'checked' && (
        <p role="status">Current look checked. Choose again to retry the change.</p>
      )}
      {(error || state.phase === 'unconfirmed') && (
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
