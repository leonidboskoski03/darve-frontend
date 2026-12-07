import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { NavigationLink } from '@/design-system/navigation-link';
import { PageIntro } from '@/design-system/page-intro';
import { StatusBadge } from '@/design-system/status-badge';
import { coinAmount } from '@/services/coins/index';
import {
  createTemplateClient,
  redemptionBlock,
  type TemplateClient,
  type TemplateResources,
  type RedemptionState,
} from '@/services/templates/index';
import type { CreatorSession } from '@/services/creator-session/index';
import type { TemplateColour } from '@/entities/overlay-template/index';
import { Outcome, Review } from './redemption';
import {
  ownership,
  previewUrl,
  shopFamilies,
  shopScenes,
  type ShopColourOption,
  type ShopFamily,
  type ShopScene,
} from './shop-model';
import './shop.css';

const CARD_WIDTH = 960;
const CARD_HEIGHT = 236;

function Preview({
  templateId,
  scene,
  className,
}: {
  templateId: string;
  scene: ShopScene;
  className?: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);
  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const update = () => {
      if (shell.clientWidth > 0) setScale(shell.clientWidth / CARD_WIDTH);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(shell);
    return () => observer.disconnect();
  }, []);
  return (
    <div className={['shop-preview', className].filter(Boolean).join(' ')} ref={shellRef}>
      <iframe
        className="shop-preview__frame"
        src={previewUrl(templateId, scene)}
        title="Overlay preview"
        loading="lazy"
        tabIndex={-1}
        aria-hidden="true"
        style={{
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          transform: `scale(${scale})`,
          background: '#080809',
        }}
      />
    </div>
  );
}

function priceLabel(option: ShopColourOption, owned: boolean) {
  if (owned) return 'Owned';
  return option.item.amount === null ? 'Price not set' : coinAmount(option.item.amount) + ' coins';
}

function ProductCard({
  family,
  resources,
  onOpen,
}: {
  family: ShopFamily;
  resources: TemplateResources;
  onOpen: () => void;
}) {
  const cover = family.colours[0]!;
  const owned = family.colours.some((value) => ownership(resources, value.item) === 'owned');
  const amount = cover.item.amount;
  return (
    <article className="shop-card">
      <button type="button" className="shop-card__hit" onClick={onOpen}>
        <div className="shop-card__media">
          <Preview templateId={cover.item.id} scene="auto" />
        </div>
        <div className="shop-card__body">
          <div className="shop-card__copy">
            <p
              className={
                'shop-card__kind' +
                (owned ? ' shop-card__kind--included' : ' shop-card__kind--premium')
              }
            >
              {owned ? 'Owned' : 'Premium'}
            </p>
            <h2>{family.name}</h2>
            <p className="shop-card__price">
              {priceLabel(cover, owned)}
              {family.colours.length > 1 ? ' · ' + family.colours.length + ' colours' : ''}
            </p>
          </div>
          <span
            className={
              'shop-card__cta' + (owned ? ' shop-card__cta--open' : ' shop-card__cta--unlock')
            }
          >
            {owned
              ? 'Open'
              : amount !== null
                ? 'Unlock · ' + coinAmount(amount) + ' coins'
                : 'Preview'}
          </span>
        </div>
      </button>
    </article>
  );
}

function BuyPanel({
  option,
  resources,
  client,
  state,
  busy,
  onPrepareError,
}: {
  option: ShopColourOption;
  resources: TemplateResources;
  client: TemplateClient;
  state: RedemptionState;
  busy: boolean;
  onPrepareError: (failed: boolean) => void;
}) {
  const { item } = option;
  const owned = ownership(resources, item);
  if (owned === 'owned')
    return (
      <NavigationLink className="shop-product__primary" to="/obs">
        Use on OBS
      </NavigationLink>
    );
  if (owned === 'synchronization_pending')
    return (
      <p className="shop-product__note" role="status">
        Ownership is recorded and awaiting verification. Refresh; no new unlock is needed.
      </p>
    );
  const block = redemptionBlock(resources, item);
  const short =
    item.amount !== null &&
    resources.account.data.spendableBalance !== null &&
    BigInt(resources.account.data.spendableBalance) < BigInt(item.amount);
  return (
    <>
      <Button
        id={'template-' + item.id}
        className="shop-product__primary"
        disabled={Boolean(block) || busy || Boolean(state.attempt)}
        onClick={() => {
          try {
            client.prepare(resources, item.id);
            onPrepareError(false);
          } catch {
            onPrepareError(true);
          }
        }}
      >
        {item.amount === null
          ? 'Not for sale yet'
          : 'Unlock · ' + coinAmount(item.amount) + ' coins'}
      </Button>
      {short ? (
        <p className="shop-product__note">
          Not enough coins. <NavigationLink to="/coins">Earn coins with missions</NavigationLink>
        </p>
      ) : block && item.amount !== null ? (
        <p className="shop-product__note">{block}</p>
      ) : null}
    </>
  );
}

function ProductPage({
  family,
  resources,
  client,
  state,
  busy,
  balance,
  onBack,
}: {
  family: ShopFamily;
  resources: TemplateResources;
  client: TemplateClient;
  state: RedemptionState;
  busy: boolean;
  balance: ReactNode;
  onBack: () => void;
}) {
  const [colour, setColour] = useState<TemplateColour>(family.colours[0]!.id);
  const [scene, setScene] = useState<ShopScene>('auto');
  const [prepareError, setPrepareError] = useState(false);
  const active = family.colours.find((value) => value.id === colour) ?? family.colours[0]!;
  const owned = ownership(resources, active.item) === 'owned';
  return (
    <div className="shop-product">
      <div className="shop-product__top">
        <button type="button" className="shop-product__back" onClick={onBack}>
          ← Shop
        </button>
        {balance}
      </div>
      <div className="shop-product__panel">
        <div className="shop-product__layout">
          <div className="shop-product__info">
            <p
              className={
                'shop-card__kind' +
                (owned ? ' shop-card__kind--included' : ' shop-card__kind--premium')
              }
            >
              {owned ? 'Owned' : 'Premium'}
            </p>
            <h1>{family.name}</h1>
            <p className="shop-product__price">{priceLabel(active, owned)}</p>
            {!active.item.available && <StatusBadge tone="warning">Unavailable</StatusBadge>}
            {family.colours.length > 1 && (
              <div className="shop-product__variants">
                <p className="shop-product__label">Colour</p>
                <div className="shop-product__swatches" role="group" aria-label="Colour">
                  {family.colours.map((value) => (
                    <button
                      key={value.id}
                      type="button"
                      className={'shop-product__swatch' + (colour === value.id ? ' is-active' : '')}
                      aria-label={value.label}
                      aria-pressed={colour === value.id}
                      title={value.label}
                      disabled={Boolean(state.attempt)}
                      style={{ '--swatch': value.swatch } as CSSProperties}
                      onClick={() => setColour(value.id)}
                    />
                  ))}
                </div>
                <p className="shop-product__variant-name">{active.label}</p>
                <p className="shop-product__note">
                  {owned
                    ? `All ${family.colours.length} colours are yours.`
                    : `One unlock includes all ${family.colours.length} colours.`}
                </p>
              </div>
            )}
          </div>
          <div className="shop-product__visual">
            <Preview
              key={active.item.id + scene}
              templateId={active.item.id}
              scene={scene}
              className="shop-preview--hero"
            />
          </div>
          <div className="shop-product__buy">
            <BuyPanel
              option={active}
              resources={resources}
              client={client}
              state={state}
              busy={busy}
              onPrepareError={setPrepareError}
            />
          </div>
          <div
            className="ds-segment shop-product__moments"
            role="group"
            aria-label="Preview moment"
          >
            {shopScenes.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className="ds-segment__btn"
                aria-pressed={scene === id}
                onClick={() => setScene(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {state.attempt && (
        <Review key={state.attempt.key + state.phase} client={client} state={state} />
      )}
      <Outcome state={state} />
      {prepareError && (
        <p role="alert">A current review could not be prepared. Refresh and try again.</p>
      )}
    </div>
  );
}

/** Template store: the backend catalogue grouped into looks, unlocked with coins. */
export function Shop({
  session,
  balance,
  selected,
  onSelect,
}: {
  session: CreatorSession;
  balance: ReactNode;
  selected: string | null;
  onSelect: (family: string | null) => void;
}) {
  const client = useMemo(() => createTemplateClient(session), [session]);
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const query = useQuery({
    queryKey: client.scope.key(['templates', 'resources']),
    queryFn: ({ signal }) => client.resources(signal),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const refetch = query.refetch;
  useEffect(() => {
    if (['pending', 'uncertain', 'rejected'].includes(state.phase)) void refetch();
  }, [state.phase, refetch]);
  useEffect(() => {
    if (query.data && !query.isError && !client.scope.signal.aborted) client.reconcile(query.data);
  }, [query.data, query.isError, client, state.phase]);
  useEffect(() => {
    // The coin chip and Coins page read their own account query; refresh it after an unlock.
    if (state.phase === 'confirmed' && !client.scope.signal.aborted)
      void client.scope.queryClient.invalidateQueries({ queryKey: client.scope.key(['coins']) });
  }, [state.phase, client]);
  const data = !query.isError ? query.data : undefined;
  const families = useMemo(() => (data ? shopFamilies(data.catalogue.data.templates) : []), [data]);
  const open = families.find((family) => family.id === selected) ?? null;
  const busy = query.isFetching || state.phase === 'sending';

  if (!data)
    return (
      <div className="shop-page">
        <PageIntro level={1} title="Catalogue" actions={balance} />
        {query.isPending ? (
          <LoadingState label="Checking the catalogue…" />
        ) : (
          <div role="alert">
            <p>The catalogue and your coins could not be checked.</p>
            <Button tone="secondary" onClick={() => void refetch()}>
              Try again
            </Button>
          </div>
        )}
      </div>
    );

  return (
    <div className="shop-page">
      {open ? (
        <ProductPage
          key={open.id}
          family={open}
          resources={data}
          client={client}
          state={state}
          busy={busy}
          balance={balance}
          onBack={() => {
            if (state.attempt) client.cancelReview();
            onSelect(null);
          }}
        />
      ) : (
        <>
          <PageIntro
            level={1}
            title="Catalogue"
            lede="Pick an overlay look for your stream. Preview colours and moments before you unlock."
            actions={balance}
          />
          {!data.account.data.redemptionAllowed && (
            <p className="shop-page__notice" role="status">
              New unlocks are currently unavailable for this account. Recorded ownership stays.
            </p>
          )}
          {families.length ? (
            <section className="shop-grid" aria-label="Catalogue">
              {families.map((family) => (
                <ProductCard
                  key={family.id}
                  family={family}
                  resources={data}
                  onOpen={() => onSelect(family.id)}
                />
              ))}
            </section>
          ) : (
            <p>No templates are currently listed.</p>
          )}
        </>
      )}
    </div>
  );
}
