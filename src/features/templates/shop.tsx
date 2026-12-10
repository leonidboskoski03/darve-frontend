import { Badge } from '@/design-system/badge';
import { ContentState } from '@/design-system/content-state';
import { LayoutTemplate, Check, Sparkles, CircleCheck, CircleAlert, Info, X } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { showToast } from '@/design-system/toast-store';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import { Skeleton, SkeletonGroup } from '@/design-system/skeleton';
import { SegmentedControl } from '@/design-system/segmented-control';
import { NavigationLink } from '@/design-system/navigation-link';
import { PageIntro } from '@/design-system/page-intro';
import { StatusBadge } from '@/design-system/status-badge';
import { coinAmount } from '@/services/coins/index';
import {
  createTemplateClient,
  redemptionBlock,
  openTemplatePurchase,
  readTemplatePurchase,
  cashPurchasable,
  euroAmount,
  type TemplateItem,
  type TemplateClient,
  type TemplateResources,
  type RedemptionState,
} from '@/services/templates/index';
import type { CreatorSession } from '@/services/creator-session/index';
import type { PaletteColours } from '@/entities/overlay-template/index';
import { Outcome, Review } from './redemption';
import { redemptionTitle } from './redemption-title';
import {
  ownership,
  purchaseNotice,
  purchaseTerminal,
  PURCHASE_WAIT_MS,
  gridPreviewUrl,
  previewUrl,
  shopFamilies,
  shopScenes,
  type ShopColourOption,
  type ShopFamily,
  type ShopScene,
} from './shop-model';
import {
  announcePurchase,
  listenForPurchases,
  type PurchaseReturn,
} from '@/shared/purchase-channel';
import './shop.css';

const CARD_WIDTH = 960;
const CARD_HEIGHT = 236;

/**
 * The product page's isolated preview frame. It boots once; later colour or moment changes
 * are sent as messages so the card crossfades instead of reloading, and it fades in once
 * the frame reports its first paint.
 */
function Preview({
  templateId,
  palette = null,
  scene,
  className,
}: {
  templateId: string;
  palette?: PaletteColours | null;
  scene: ShopScene;
  className?: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(0.25);
  const [src] = useState(() => previewUrl(templateId, scene));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown } | null;
      if (
        event.origin === window.location.origin &&
        event.source === frameRef.current?.contentWindow &&
        data?.type === 'darve-preview-ready'
      )
        setReady(true);
    };
    window.addEventListener('message', onMessage);
    // Never leave a frame invisible if its ready message is lost.
    const fallback = window.setTimeout(() => setReady(true), 5000);
    return () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(fallback);
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    frameRef.current?.contentWindow?.postMessage(
      { type: 'darve-preview', templateId, scene, palette },
      window.location.origin,
    );
  }, [ready, templateId, scene, palette]);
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
    <div
      className={['shop-preview', ready && 'is-ready', className].filter(Boolean).join(' ')}
      ref={shellRef}
      data-ready={ready ? 'true' : undefined}
    >
      <iframe
        ref={frameRef}
        className="shop-preview__frame"
        src={src}
        title="Overlay preview"
        loading="lazy"
        tabIndex={-1}
        aria-hidden="true"
        style={{
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          transform: `scale(${scale})`,
        }}
      />
    </div>
  );
}

function priceLabel(option: ShopColourOption, owned: boolean) {
  if (owned) return 'Owned';
  const { amount, cashPrice } = option.item;
  const parts = [
    amount !== null ? coinAmount(amount) + ' coins' : null,
    cashPrice ? euroAmount(cashPrice.amountMinor) : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Price not set';
}

/** Only a Stripe-hosted checkout page is ever opened. */
function stripeCheckout(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'checkout.stripe.com'
      ? parsed
      : null;
  } catch {
    return null;
  }
}

type Slot = { key: string; templateId: string; x: number; y: number; width: number };

/**
 * Catalogue previews: one transparent frame laid over the whole grid draws every card at
 * its slot, so the overlay app boots once rather than once per card. Same-origin frames
 * share this page's main thread, so one boot is much faster than many.
 */
function CatalogueFrame({
  grid,
  layoutKey,
}: {
  grid: RefObject<HTMLElement | null>;
  layoutKey: string;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [listening, setListening] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== frameRef.current?.contentWindow
      )
        return;
      const type = (event.data as { type?: unknown } | null)?.type;
      if (type === 'darve-preview-hello') setListening(true);
      if (type === 'darve-preview-ready') setReady(true);
    };
    window.addEventListener('message', onMessage);
    // Never leave the grid shimmering if the ready message is lost.
    const fallback = window.setTimeout(() => setReady(true), 6000);
    return () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(fallback);
    };
  }, []);
  useEffect(() => {
    const host = grid.current;
    if (!host) return;
    host.classList.toggle('is-ready', ready);
  }, [grid, ready]);
  useLayoutEffect(() => {
    const host = grid.current;
    if (!host || !listening) return;
    let frame = 0;
    const send = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const origin = host.getBoundingClientRect();
        // The overlay's own layout responds to its viewport width, so the frame keeps a
        // viewport at least one card wide and is scaled down on narrow screens.
        const fit = Math.min(1, origin.width / CARD_WIDTH) || 1;
        const element = frameRef.current;
        if (element) {
          element.style.width = origin.width / fit + 'px';
          element.style.height = origin.height / fit + 'px';
          element.style.transform = fit < 1 ? `scale(${fit})` : '';
        }
        const cards: Slot[] = [];
        host.querySelectorAll<HTMLElement>('[data-preview-slot]').forEach((slot) => {
          const box = slot.getBoundingClientRect();
          if (box.width <= 0) return;
          cards.push({
            key: slot.dataset.previewSlot!,
            templateId: slot.dataset.previewTemplate!,
            x: (box.left - origin.left) / fit,
            y: (box.top - origin.top) / fit,
            width: box.width / fit,
          });
        });
        frameRef.current?.contentWindow?.postMessage(
          { type: 'darve-preview-grid', cards },
          window.location.origin,
        );
      });
    };
    send();
    const observer = new ResizeObserver(send);
    observer.observe(host);
    host.querySelectorAll('[data-preview-slot]').forEach((slot) => observer.observe(slot));
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [grid, listening, layoutKey]);
  return (
    <iframe
      ref={frameRef}
      className="shop-grid__frame"
      src={gridPreviewUrl}
      title="Overlay previews"
      tabIndex={-1}
      aria-hidden="true"
    />
  );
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
          {/* Drawn by CatalogueFrame, which lays one frame over the grid. */}
          <div
            className="shop-preview"
            data-preview-slot={family.id}
            data-preview-template={cover.item.id}
          />
        </div>
        <div className="shop-card__body">
          <div className="shop-card__copy">
            <Badge
              size="sm"
              className="shop-card__kind"
              tone={owned ? 'success' : 'brand'}
              icon={owned ? Check : Sparkles}
            >
              {owned ? 'Owned' : 'Premium'}
            </Badge>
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
                : cover.item.cashPrice
                  ? 'Buy · ' + euroAmount(cover.item.cashPrice.amountMinor)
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
  onBuy,
}: {
  option: ShopColourOption;
  resources: TemplateResources;
  client: TemplateClient;
  state: RedemptionState;
  busy: boolean;
  onPrepareError: (failed: boolean) => void;
  onBuy: (item: TemplateItem) => Promise<string | null>;
}) {
  const { item } = option;
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState<string | null>(null);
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
        Unlocking… this usually takes a few seconds.
      </p>
    );
  const block = redemptionBlock(resources, item);
  const short =
    item.amount !== null &&
    resources.account.data.spendableBalance !== null &&
    BigInt(resources.account.data.spendableBalance) < BigInt(item.amount);
  const cash = item.cashPrice && cashPurchasable(item) ? item.cashPrice : null;
  return (
    <>
      {item.amount === null && cash ? null : (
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
      )}
      {cash ? (
        <>
          <Button
            tone="secondary"
            className="shop-product__primary"
            busy={buying}
            disabled={buying || Boolean(state.attempt) || !resources.account.data.redemptionAllowed}
            onClick={() => {
              setBuying(true);
              setBuyError(null);
              void onBuy(item).then((problem) => {
                // Checkout opens in a new tab, so this page is usable again right away.
                setBuying(false);
                if (problem) setBuyError(problem);
              });
            }}
          >
            {buying ? 'Opening checkout…' : 'Buy · ' + euroAmount(cash.amountMinor)}
          </Button>
          {buyError ? (
            <p className="shop-product__note" role="alert">
              {buyError}
            </p>
          ) : null}
        </>
      ) : null}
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
  onBuy,
}: {
  family: ShopFamily;
  resources: TemplateResources;
  client: TemplateClient;
  state: RedemptionState;
  busy: boolean;
  balance: ReactNode;
  onBack: () => void;
  onBuy: (item: TemplateItem) => Promise<string | null>;
}) {
  const [colour, setColour] = useState(family.colours[0]!.id);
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
            <Badge
              size="sm"
              className="shop-card__kind"
              tone={owned ? 'success' : 'brand'}
              icon={owned ? Check : Sparkles}
            >
              {owned ? 'Owned' : 'Premium'}
            </Badge>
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
                    : `One ${active.item.cashPrice ? 'unlock or purchase' : 'unlock'} includes all ${family.colours.length} colours.`}
                </p>
              </div>
            )}
          </div>
          <div className="shop-product__visual">
            <Preview
              templateId={active.preview.templateId}
              palette={active.preview.palette}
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
              onBuy={onBuy}
            />
          </div>
          <SegmentedControl
            label="Preview moment"
            className="shop-product__moments"
            options={momentOptions}
            value={scene}
            onChange={setScene}
          />
        </div>
      </div>
      <RedemptionDialog client={client} state={state} />
      {prepareError && (
        <p role="alert">A current review could not be prepared. Refresh and try again.</p>
      )}
    </div>
  );
}

/**
 * The coin review, its progress and its result in one modal. It cannot be closed while
 * a request is being sent or its result is unknown; verification may be left running.
 */
function RedemptionDialog({ client, state }: { client: TemplateClient; state: RedemptionState }) {
  const [hidden, setHidden] = useState<string | null>(null);
  const attempt = state.attempt;
  const finished = state.phase === 'confirmed' || state.phase === 'rejected';
  const open = (attempt !== null && hidden !== attempt.key) || finished;
  const close = () => {
    if (state.phase === 'review') client.cancelReview();
    else if (finished) client.dismissOutcome();
    else if (state.phase === 'pending' && attempt) setHidden(attempt.key);
  };
  return (
    <Dialog
      open={open}
      title={
        state.phase === 'review'
          ? 'Unlock this look?'
          : state.phase === 'confirmed'
            ? 'Unlocked'
            : redemptionTitle(state)
      }
      description={
        attempt
          ? `${attempt.name} · ${coinAmount(attempt.input.amount)} coins`
          : state.phase === 'confirmed'
            ? 'Every colour of this look is now yours.'
            : 'Nothing was charged for this attempt.'
      }
      onDismiss={close}
      className="shop-redemption"
    >
      {attempt ? (
        <Review key={attempt.key + state.phase} client={client} state={state} bare />
      ) : (
        <Outcome state={state} bare />
      )}
      {finished && (
        <div className="templates-actions">
          {state.phase === 'confirmed' && (
            <NavigationLink className="shop-product__primary" to="/obs">
              Use on OBS
            </NavigationLink>
          )}
          <Button tone="secondary" onClick={close}>
            Close
          </Button>
        </div>
      )}
    </Dialog>
  );
}

const momentOptions = shopScenes.map(({ id, label }) => ({ value: id, label }));

/**
 * After Stripe sends the creator back: asks the backend (which asks Stripe) until the
 * payment is settled. Ownership comes only from the backend; nothing is assumed here.
 */
function PurchaseNotice({
  session,
  client,
  purchase,
  resources,
  onDone,
  closeTab,
}: {
  session: CreatorSession;
  client: TemplateClient;
  purchase: PurchaseReturn;
  resources: TemplateResources;
  onDone: () => void;
  /** True in the tab Stripe returned to: tell the shop tab, then close this one. */
  closeTab: boolean;
}) {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), PURCHASE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [purchase.id]);
  const query = useQuery({
    queryKey: client.scope.key(['templates', 'purchase', purchase.id]),
    queryFn: ({ signal }) => readTemplatePurchase(session, purchase.id, signal),
    retry: 2,
    // Poll while a paid return is still settling, for at most three minutes.
    refetchInterval: (q) =>
      purchase.outcome === 'success' &&
      !timedOut &&
      !purchaseTerminal.includes(q.state.data?.state ?? '')
        ? 1500
        : false,
  });
  const settled = query.data?.state;
  useEffect(() => {
    if (settled !== 'paid') return;
    void client.scope.queryClient.invalidateQueries({
      queryKey: client.scope.key(['templates', 'resources']),
    });
  }, [settled, client]);
  const name =
    resources.catalogue.data.templates.find((item) => item.id === query.data?.templateId)
      ?.displayName ?? 'This look';
  const view = purchaseNotice(purchase.outcome, settled, query.isError, timedOut, name);
  const done = view.finished && !query.isError && !timedOut;
  useEffect(() => {
    if (!closeTab || !done) return;
    announcePurchase({ id: purchase.id, outcome: purchase.outcome });
    // Browsers only let a script close a tab a script opened; otherwise the notice stays here.
    const timer = window.setTimeout(() => window.close(), 400);
    return () => window.clearTimeout(timer);
  }, [closeTab, done, purchase.id, purchase.outcome]);
  const Icon = view.tone === 'success' ? CircleCheck : view.tone === 'error' ? CircleAlert : Info;
  // Fixed notification card (same look as the app's toasts), not part of the page flow.
  return (
    <div
      className={'shop-purchase ds-toast ds-toast--' + view.tone}
      role={view.tone === 'error' ? 'alert' : 'status'}
    >
      <Icon className="ds-toast__icon" size={18} aria-hidden="true" />
      <div className="ds-toast__text">
        <p className="ds-toast__title">{view.title}</p>
        {view.message ? <p className="ds-toast__body">{view.message}</p> : null}
        {settled === 'paid' ? (
          <NavigationLink className="shop-purchase__link" to="/obs">
            Use on OBS
          </NavigationLink>
        ) : null}
      </div>
      {view.finished ? (
        <button
          type="button"
          className="ds-toast__close"
          aria-label="Dismiss notification"
          onClick={onDone}
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

/** Card-shaped placeholders in the grid's own layout, so the page does not jump on load. */
function ShopSkeleton() {
  return (
    <SkeletonGroup label="Checking the catalogue…" className="shop-grid shop-grid--loading">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="shop-card" aria-hidden="true">
          <div className="shop-card__media">
            <div className="shop-preview" />
          </div>
          <div className="shop-card__body">
            <div className="shop-card__copy shop-skeleton__copy">
              <Skeleton width="3.5rem" height="0.6rem" />
              <Skeleton width="7rem" height="1rem" />
              <Skeleton width="5.5rem" height="0.7rem" />
            </div>
            <Skeleton shape="pill" width="4.5rem" />
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** True while a purchase is recorded but its ownership or coins are not verified yet. */
function verifying(resources: TemplateResources | undefined) {
  return (
    !!resources &&
    (resources.account.data.state === 'synchronization_pending' ||
      resources.catalogue.data.templates.some(
        (item) => item.ownershipState === 'synchronization_pending',
      ))
  );
}

/** Template store: the backend catalogue grouped into looks, unlocked with coins. */
export function Shop({
  session,
  balance,
  selected,
  onSelect,
  purchase = null,
  onPurchaseSeen = () => undefined,
}: {
  session: CreatorSession;
  balance: ReactNode;
  selected: string | null;
  onSelect: (family: string | null) => void;
  /** Set when Stripe returns here: the purchase id and how the checkout ended. */
  purchase?: { id: string; outcome: 'success' | 'cancel' } | null;
  onPurchaseSeen?: () => void;
}) {
  const client = useMemo(() => createTemplateClient(session), [session]);
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const query = useQuery({
    queryKey: client.scope.key(['templates', 'resources']),
    queryFn: ({ signal }) => client.resources(signal),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    // Re-check every 1.5 s while a purchase is being verified, so no manual refresh is needed.
    refetchInterval: (query) =>
      verifying(query.state.data) || ['pending', 'uncertain'].includes(client.getSnapshot().phase)
        ? 1500
        : false,
  });
  const refetch = query.refetch;
  // A checkout tab that finished reports back here, so this tab shows the result.
  const [relayed, setRelayed] = useState<PurchaseReturn | null>(null);
  useEffect(
    () =>
      listenForPurchases((message) => {
        setRelayed(message);
        void refetch();
      }),
    [refetch],
  );
  const notice = purchase ?? relayed;
  useEffect(() => {
    if (['pending', 'uncertain', 'rejected'].includes(state.phase)) void refetch();
  }, [state.phase, refetch]);
  useEffect(() => {
    if (query.data && !query.isError && !client.scope.signal.aborted) client.reconcile(query.data);
  }, [query.data, query.isError, client, state.phase]);
  const settled = !verifying(query.data);
  useEffect(() => {
    // The coin chip and Coins page read their own account query; refresh it after an unlock
    // and again once verification settles, so the balance never stays on "—".
    if ((state.phase === 'confirmed' || settled) && !client.scope.signal.aborted)
      void client.scope.queryClient.invalidateQueries({ queryKey: client.scope.key(['coins']) });
  }, [state.phase, settled, client]);
  const data = !query.isError ? query.data : undefined;
  const families = useMemo(() => (data ? shopFamilies(data.catalogue.data.templates) : []), [data]);
  const gridRef = useRef<HTMLElement>(null);
  // Re-send card slots to the catalogue frame whenever the set of cards changes.
  const slotKey = families.map((family) => family.id + ':' + family.colours[0]!.item.id).join('|');
  const open = families.find((family) => family.id === selected) ?? null;
  const busy = query.isFetching || state.phase === 'sending';
  const buy = async (item: TemplateItem) => {
    // Open the tab inside the click, before any await, so the browser does not block it.
    // Stripe then returns to /shop in that tab, which verifies and settles the purchase.
    const tab = window.open('', '_blank');
    const fail = (message: string) => {
      tab?.close();
      return message;
    };
    const result = await openTemplatePurchase(session, item);
    if (result.kind !== 'data')
      return fail(
        result.code === 'PRICE_CHANGED'
          ? 'The price changed. Check the new price, then try again.'
          : 'The checkout could not be opened. Try again in a moment.',
      );
    const { purchase: opened } = result;
    if (opened.state === 'already_owned') {
      void refetch();
      return fail('This look is already yours.');
    }
    const url = stripeCheckout(opened.checkoutUrl);
    if (opened.state !== 'open' || !url)
      return fail('The checkout could not be opened. Try again.');
    if (!tab || tab.closed) {
      // Pop-ups blocked: fall back to this tab.
      window.location.assign(url.href);
      return null;
    }
    tab.opener = null;
    tab.location.href = url.href;
    // Coming back to this tab after paying shows the new ownership.
    window.addEventListener('focus', () => void refetch(), { once: true });
    showToast({
      title: 'Checkout opened in a new tab',
      body: 'Finish the payment there. That tab closes itself when it is done.',
    });
    return null;
  };

  if (!data)
    return (
      <div className="shop-page">
        <PageIntro
          level={1}
          title="Catalogue"
          actions={balance}
          info={{
            topic: 'the shop',
            label:
              'Browse overlay templates and unlock them with coins. Templates you own can be chosen in Overlay.',
          }}
        />
        {query.isPending ? (
          <ShopSkeleton />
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
      {notice ? (
        <PurchaseNotice
          key={notice.id}
          session={session}
          client={client}
          purchase={notice}
          resources={data}
          closeTab={notice === purchase}
          onDone={() => {
            if (notice === purchase) onPurchaseSeen();
            setRelayed(null);
          }}
        />
      ) : null}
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
          onBuy={buy}
        />
      ) : (
        <>
          <PageIntro
            level={1}
            title="Catalogue"
            actions={balance}
            info={{
              topic: 'the shop',
              label:
                'Browse overlay templates and unlock them with coins. Templates you own can be chosen in Overlay.',
            }}
          />
          {!data.account.data.redemptionAllowed && (
            <p className="shop-page__notice" role="status">
              New unlocks are currently unavailable for this account. Recorded ownership stays.
            </p>
          )}
          {families.length ? (
            <section className="shop-grid" aria-label="Catalogue" ref={gridRef}>
              <CatalogueFrame grid={gridRef} layoutKey={slotKey} />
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
            <ContentState kind="empty" title="No looks yet" icon={LayoutTemplate}>
              New overlay looks appear here as soon as they are added.
            </ContentState>
          )}
        </>
      )}
    </div>
  );
}
