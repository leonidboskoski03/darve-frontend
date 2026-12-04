import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ActionLink } from '@/design-system/action-link';
import { Button } from '@/design-system/button';
import { PageIntro } from '@/design-system/page-intro';
import {
  shopFamilies,
  showcasePreviewUrl,
  type ShopColour,
  type ShopFamily,
  type ShopScene,
} from './catalog';
import './shop.css';

const CARD_WIDTH = 960;
const CARD_HEIGHT = 236;

function Preview({
  templateId,
  scene = 'funding',
  className,
}: {
  templateId: string;
  scene?: ShopScene;
  className?: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const update = () => {
      const width = shell.clientWidth;
      if (width > 0) setScale(width / CARD_WIDTH);
    };
    update();
    const frame = requestAnimationFrame(() => {
      update();
      requestAnimationFrame(update);
    });
    const observer = new ResizeObserver(update);
    observer.observe(shell);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [templateId, scene]);

  return (
    <div className={['shop-preview', className].filter(Boolean).join(' ')} ref={shellRef}>
      <iframe
        className="shop-preview__frame"
        src={showcasePreviewUrl(templateId, scene)}
        title="Overlay preview"
        loading="lazy"
        tabIndex={-1}
        style={{
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          transform: `scale(${scale})`,
          background: 'var(--color-outer)',
        }}
      />
    </div>
  );
}

function priceLabel(family: ShopFamily) {
  if (family.owned) return 'Included with your account';
  return [family.coinPrice ? `${family.coinPrice} coins` : null, family.moneyLabel]
    .filter(Boolean)
    .join(' · ');
}

function cardCta(family: ShopFamily) {
  if (family.owned) return 'Open';
  if (family.coinPrice) return `Unlock · ${family.coinPrice} coins`;
  if (family.moneyLabel) return `Buy ${family.moneyLabel}`;
  return 'Preview';
}

function ProductCard({ family, onOpen }: { family: ShopFamily; onOpen: () => void }) {
  const cover = family.colours[0]!;
  const premium = !family.owned;
  return (
    <article className="shop-card">
      <button type="button" className="shop-card__hit" onClick={onOpen}>
        <div className="shop-card__media">
          <Preview templateId={cover.templateId} />
        </div>
        <div className="shop-card__body">
          <div className="shop-card__copy">
            <p
              className={
                'shop-card__kind' +
                (premium ? ' shop-card__kind--premium' : ' shop-card__kind--included')
              }
            >
              {premium ? 'Premium' : 'STANDARD'}
            </p>
            <h2>{family.name}</h2>
            <p className="shop-card__price">{priceLabel(family)}</p>
          </div>
          <span
            className={
              'shop-card__cta' +
              (family.owned ? ' shop-card__cta--open' : ' shop-card__cta--unlock')
            }
          >
            {cardCta(family)}
          </span>
        </div>
      </button>
    </article>
  );
}

function ProductPage({
  family,
  onBack,
  balance,
}: {
  family: ShopFamily;
  onBack: () => void;
  balance: ReactNode;
}) {
  const [colour, setColour] = useState<ShopColour>('default');
  const [scene, setScene] = useState<ShopScene>('funding');
  const active = family.colours.find((value) => value.id === colour) ?? family.colours[0]!;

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
                (!family.owned ? ' shop-card__kind--premium' : ' shop-card__kind--included')
              }
            >
              {family.owned ? 'STANDARD' : 'Premium'}
            </p>
            <h2>{family.name}</h2>
            <p className="shop-product__price">{priceLabel(family)}</p>
            {family.blurb ? <p className="shop-product__blurb">{family.blurb}</p> : null}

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
                    style={{ '--swatch': value.swatch } as CSSProperties}
                    onClick={() => setColour(value.id)}
                  />
                ))}
              </div>
              <p className="shop-product__variant-name">
                {family.colours.find((value) => value.id === colour)?.label}
              </p>
            </div>
          </div>

          <div className="shop-product__visual">
            <Preview templateId={active.templateId} scene={scene} className="shop-preview--hero" />
          </div>

          <div className="shop-product__buy">
            {family.owned ? (
              <ActionLink
                className="shop-product__primary"
                href={`/obs?template=${active.templateId}`}
              >
                Use on OBS
              </ActionLink>
            ) : (
              <>
                <ActionLink className="shop-product__primary" href="/templates">
                  Unlock · {family.coinPrice} coins
                </ActionLink>
                {family.moneyLabel ? (
                  <Button tone="quiet" disabled title="Card checkout comes later">
                    Buy {family.moneyLabel}
                  </Button>
                ) : null}
              </>
            )}
          </div>

          <div
            className="ds-segment shop-product__moments"
            role="group"
            aria-label="Preview moment"
          >
            {(
              [
                ['collecting', 'Collecting'],
                ['funding', 'Funding'],
                ['funded', 'Funded'],
              ] as const
            ).map(([id, label]) => (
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
    </div>
  );
}

export function Shop({ balance }: { balance: ReactNode }) {
  const [openId, setOpenId] = useState<ShopFamily['id'] | null>(null);
  const open = shopFamilies.find((family) => family.id === openId) ?? null;

  return (
    <div className="shop-page">
      {open ? (
        <ProductPage family={open} onBack={() => setOpenId(null)} balance={balance} />
      ) : (
        <>
          <PageIntro
            title="Catalogue"
            lede="Pick an overlay look for your stream. Preview colours and moments before you unlock."
            actions={balance}
          />

          <section className="shop-grid" aria-label="Catalogue">
            {shopFamilies.map((family) => (
              <ProductCard key={family.id} family={family} onOpen={() => setOpenId(family.id)} />
            ))}
          </section>
        </>
      )}
    </div>
  );
}
