import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ActionLink } from '@/design-system/action-link';
import { Button } from '@/design-system/button';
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
          background: 'transparent',
        }}
      />
    </div>
  );
}

function priceLabel(family: ShopFamily) {
  if (family.owned) return 'Included';
  return [family.coinPrice ? `${family.coinPrice} coins` : null, family.moneyLabel]
    .filter(Boolean)
    .join(' · ');
}

function ProductCard({ family, onOpen }: { family: ShopFamily; onOpen: () => void }) {
  const cover = family.colours[0]!;
  const premium = !family.owned;
  return (
    <button type="button" className="shop-card" onClick={onOpen}>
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
            {premium ? 'Premium' : 'Included'}
          </p>
          <h2>{family.name}</h2>
          <p className="shop-card__price">{priceLabel(family)}</p>
        </div>
      </div>
    </button>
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
          ← Store
        </button>
        {balance}
      </div>

      <div className="shop-product__layout">
        <div className="shop-product__visual">
          <Preview templateId={active.templateId} scene={scene} className="shop-preview--hero" />
          <div className="shop-product__moments" role="group" aria-label="Preview moment">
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
                className={'shop-product__moment' + (scene === id ? ' is-active' : '')}
                aria-pressed={scene === id}
                onClick={() => setScene(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="shop-product__info">
          <p
            className={
              'shop-card__kind' +
              (!family.owned ? ' shop-card__kind--premium' : ' shop-card__kind--included')
            }
          >
            {family.owned ? 'Included' : 'Premium'}
          </p>
          <h2>{family.name}</h2>
          <p className="shop-product__price">{priceLabel(family)}</p>
          <p className="shop-product__blurb">{family.blurb}</p>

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

          <div className="shop-product__buy">
            {family.owned ? (
              <ActionLink href={`/obs?template=${active.templateId}`}>Use on OBS</ActionLink>
            ) : (
              <>
                <ActionLink href="/templates">Unlock · {family.coinPrice} coins</ActionLink>
                <Button tone="quiet" disabled title="Card checkout comes later">
                  Buy {family.moneyLabel}
                </Button>
              </>
            )}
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
          <header className="shop-intro">
            <div className="shop-intro__row">
              <div className="shop-tabs" role="tablist" aria-label="Shop sections">
                <button type="button" role="tab" className="shop-tabs__tab is-active" aria-selected>
                  Overlays
                </button>
              </div>
              {balance}
            </div>
            <p>Compact is yours. Unlock Glass or Sky when you want a new look on stream.</p>
          </header>

          <section className="shop-grid" aria-label="Overlays">
            {shopFamilies.map((family) => (
              <ProductCard key={family.id} family={family} onOpen={() => setOpenId(family.id)} />
            ))}
          </section>
        </>
      )}
    </div>
  );
}
