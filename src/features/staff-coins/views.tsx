import { Badge } from '@/design-system/badge';
import { ContentState } from '@/design-system/content-state';
import { LayoutTemplate, Palette, EyeOff } from 'lucide-react';
import { SkeletonRows } from '@/design-system/skeleton';
import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { coinAmount } from '@/services/coins/index';
import { paletteMember, templateFamily } from '@/entities/overlay-template/index';
import type { StaffCoinClient } from '@/services/staff-coins/index';
import {
  ConfigurationForm,
  AdjustmentForm,
  PriceForm,
  CashPriceForm,
  FeeForm,
  VisibilityForm,
  PaletteForm,
} from './forms';
import { feeText, minorText } from './model';
import { History, ReadFailure } from './history';
import { useAccountSync } from './use-account-sync';
export function Configuration({
  client,
  epoch,
  blocked,
}: {
  client: StaffCoinClient;
  epoch: number;
  blocked: boolean;
}) {
  const [cursor, setCursor] = useState<string | null>(null);
  const read = useQuery({
    queryKey: client.scope.key(['staff-coins', 'configuration', epoch, cursor]),
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const [current, history] = await Promise.all([
        client.configuration(signal),
        client.configurationHistory(cursor, signal),
      ]);
      return { current, history };
    },
  });
  if (read.isError)
    return (
      <ReadFailure
        error={read.error}
        historyCursor={cursor !== null}
        first={() => setCursor(null)}
        refresh={() => void read.refetch()}
      />
    );
  if (!read.data || read.isFetching)
    return <SkeletonRows label="Reading reward configuration and history…" />;
  const { current, history } = read.data;
  return (
    <>
      <section>
        <h2>Reward configuration</h2>
        <p>
          Program {current.programId} · Revision {current.revision}
        </p>
        {!current.configurations.length ? (
          <p>No reward configuration is recorded. Enter each reward explicitly before review.</p>
        ) : null}
        <ConfigurationForm
          key={current.revision}
          client={client}
          current={current}
          disabled={blocked || !client.access.getSnapshot().permissions.includes('coins.configure')}
        />
      </section>
      <History
        items={history.items}
        next={history.nextCursor}
        first={() => {
          setCursor(null);
          void read.refetch();
        }}
        advance={setCursor}
        disabled={blocked}
      />
    </>
  );
}
export function Account({
  client,
  owner,
  epoch,
  blocked,
}: {
  client: StaffCoinClient;
  owner: string;
  epoch: number;
  blocked: boolean;
}) {
  const [cursor, setCursor] = useState<string | null>(null);
  const read = useQuery({
    queryKey: client.scope.key(['staff-coins', 'account', owner, epoch, cursor]),
    retry: false,
    gcTime: 0,
    enabled: Boolean(owner),
    queryFn: async ({ signal }) => {
      const [current, history] = await Promise.all([
        client.account(owner, signal),
        client.ledger(owner, cursor, signal),
      ]);
      return { current, history };
    },
  });
  const exhausted = useAccountSync(
    !read.isError && read.data?.current.state === 'synchronization_pending',
    read.refetch,
  );
  if (!owner) return null;
  if (read.isError)
    return (
      <ReadFailure
        error={read.error}
        historyCursor={cursor !== null}
        first={() => setCursor(null)}
        refresh={() => void read.refetch()}
      />
    );
  if (!read.data || read.isFetching)
    return <SkeletonRows label="Reading the current creator account…" />;
  const { current, history } = read.data;
  return (
    <>
      <section>
        <h2>Creator coin account</h2>
        <p>Creator {current.ownerId}</p>
        <dl>
          <dt>Recorded balance</dt>
          <dd>{coinAmount(current.balance)} coins</dd>
          <dt>Synchronization</dt>
          <dd>{current.state.replaceAll('_', ' ')}</dd>
          <dt>Account revision</dt>
          <dd>{current.revision}</dd>
          <dt>Qualifying progress</dt>
          <dd>
            {current.progress} / {current.progressCap}
          </dd>
        </dl>
        {exhausted && current.state === 'synchronization_pending' ? (
          <p role="status">Synchronization is still pending. Automatic checks have stopped.</p>
        ) : null}
        <Button tone="quiet" disabled={read.isFetching} onClick={() => void read.refetch()}>
          Refresh account
        </Button>
        <AdjustmentForm
          key={current.revision}
          client={client}
          current={current}
          disabled={blocked || !client.access.getSnapshot().permissions.includes('coins.adjust')}
        />
      </section>
      <History
        items={history.items}
        next={history.nextCursor}
        first={() => {
          setCursor(null);
          void read.refetch();
        }}
        advance={setCursor}
        disabled={blocked}
      />
    </>
  );
}
export function Prices({
  client,
  template,
  epoch,
  blocked,
  choose,
}: {
  client: StaffCoinClient;
  template: string;
  epoch: number;
  blocked: boolean;
  choose: (id: string) => void;
}) {
  const [cursor, setCursor] = useState<string | null>(null),
    selectId = useId();
  const read = useQuery({
    queryKey: client.scope.key(['staff-coins', 'prices', template, epoch, cursor]),
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const [catalogue, history] = await Promise.all([
        client.catalogue(signal),
        template ? client.prices(template, cursor, signal) : Promise.resolve(null),
      ]);
      return { catalogue, history };
    },
  });
  if (read.isError)
    return (
      <ReadFailure
        error={read.error}
        historyCursor={cursor !== null}
        first={() => setCursor(null)}
        refresh={() => void read.refetch()}
      />
    );
  if (!read.data || read.isFetching)
    return <SkeletonRows label="Reading available template prices…" />;
  const { catalogue, history } = read.data,
    item = catalogue.find((row) => row.id === template);
  // One price per look: colours follow their family's default template.
  const known = new Set(catalogue.map((row) => row.id));
  const colourOf = (id: string) => {
    const match = templateFamily(id);
    return match && match.colour !== 'default' && known.has(match.family.ids.default)
      ? match.family
      : null;
  };
  const palettes = new Map(
    catalogue.flatMap((row) => (row.palette ? [[row.palette.id, row.palette] as const] : [])),
  );
  const colours = (id: string) =>
    (templateFamily(id)?.colour === 'default'
      ? Object.values(templateFamily(id)!.family.ids).filter(
          (value) => value !== id && known.has(value),
        ).length
      : 0) + catalogue.filter((row) => paletteMember(row.id)?.lookId === id).length;
  const familyOfItem = item ? colourOf(item.id) : null;
  return (
    <>
      <section>
        <h2>Template prices</h2>
        <label htmlFor={selectId}>Template to inspect</label>
        <select
          id={selectId}
          disabled={blocked}
          value={template}
          onChange={(event) => choose(event.target.value)}
        >
          <option value="">Choose a template</option>
          {catalogue
            .filter((row) => !colourOf(row.id) && !paletteMember(row.id))
            .map((row) => (
              <option key={row.id} value={row.id}>
                {row.displayName} ({row.id})
                {colours(row.id) ? ` · price covers ${colours(row.id)} colours` : ''}
                {row.hidden ? ' · hidden' : ''}
              </option>
            ))}
        </select>
        {!catalogue.length ? (
          <ContentState kind="empty" title="No templates yet" icon={LayoutTemplate} compact>
            The catalogue is empty.
          </ContentState>
        ) : null}
        {item && familyOfItem ? (
          <p role="status">
            {item.id} is a {familyOfItem.label} colour. Its price follows{' '}
            <Button tone="secondary" onClick={() => choose(familyOfItem.ids.default)}>
              {familyOfItem.ids.default}
            </Button>
          </p>
        ) : item ? (
          <>
            <p>
              Template {item.id} · Version {item.assetVersion}{' '}
              <Badge
                size="sm"
                tone={item.hidden ? 'warning' : item.available ? 'success' : 'neutral'}
                icon={item.hidden ? EyeOff : undefined}
              >
                {item.hidden ? 'Hidden for everyone' : item.available ? 'Available' : 'Unavailable'}
              </Badge>
            </p>
            <p>
              Current price:{' '}
              {item.amount === null ? 'Not configured' : coinAmount(item.amount) + ' coins'} · Price
              revision: {item.priceRevision ?? 'none'}
            </p>
            <p>
              Card price (test mode):{' '}
              {item.cashPrice
                ? '€' + (Number(item.cashPrice.amountMinor) / 100).toFixed(2)
                : 'Not for sale'}{' '}
              · Cash revision: {item.cashRevision ?? 0}
            </p>
            {colours(item.id) ? (
              <p>This price also applies to its {colours(item.id)} colour versions.</p>
            ) : null}
            <PriceForm
              key={item.id + ':' + item.priceRevision}
              client={client}
              item={item}
              disabled={blocked || !client.access.getSnapshot().permissions.includes('coins.price')}
            />
            {item.id !== 'standalone' ? (
              <CashPriceForm
                key={'cash:' + item.id + ':' + String(item.cashRevision)}
                client={client}
                item={item}
                disabled={
                  blocked || !client.access.getSnapshot().permissions.includes('coins.price')
                }
              />
            ) : null}
            {item.id !== 'standalone' ? (
              <VisibilityForm
                key={'visibility:' + item.id + ':' + String(item.hidden)}
                client={client}
                item={item}
                disabled={
                  blocked || !client.access.getSnapshot().permissions.includes('coins.price')
                }
              />
            ) : null}
          </>
        ) : template ? (
          <p role="alert">The requested template is not in the current catalogue.</p>
        ) : null}
      </section>
      <section aria-labelledby={selectId + '-palettes'}>
        <h2 id={selectId + '-palettes'}>Staff colours</h2>
        {palettes.size ? (
          <ul className="staff-palette-list">
            {[...palettes.values()].map((palette) => (
              <li key={palette.id}>
                {[palette.accent, palette.soft, palette.mid, palette.deep].map((hex, index) => (
                  <span
                    key={index}
                    className="staff-palette-chip"
                    style={{ background: hex }}
                    aria-hidden="true"
                  />
                ))}
                {palette.name} ({palette.id})
              </li>
            ))}
          </ul>
        ) : (
          <ContentState kind="empty" title="No staff colours yet" icon={Palette} compact>
            Each look offers its built-in colours only. Add one below.
          </ContentState>
        )}
        <PaletteForm
          client={client}
          taken={[...palettes.keys()]}
          disabled={blocked || !client.access.getSnapshot().permissions.includes('coins.price')}
        />
      </section>
      {history ? (
        <History
          items={history.items}
          next={history.nextCursor}
          first={() => {
            setCursor(null);
            void read.refetch();
          }}
          advance={setCursor}
          disabled={blocked}
        />
      ) : null}
    </>
  );
}
export function Fees({
  client,
  owner,
  epoch,
  blocked,
}: {
  client: StaffCoinClient;
  owner: string;
  epoch: number;
  blocked: boolean;
}) {
  const read = useQuery({
    queryKey: client.scope.key(['staff-coins', 'fees', owner, epoch]),
    enabled: Boolean(owner),
    retry: false,
    gcTime: 0,
    queryFn: ({ signal }) => client.feeAgreements(owner, signal),
  });
  if (!owner) return <p>Enter a creator account ID to read their fee agreement.</p>;
  if (read.isError)
    return (
      <ReadFailure
        error={read.error}
        historyCursor={false}
        first={() => undefined}
        refresh={() => void read.refetch()}
      />
    );
  if (!read.data || read.isFetching) return <SkeletonRows label="Reading the fee agreement…" />;
  const current = read.data.items[0] ?? null;
  return (
    <>
      <section aria-labelledby="staff-fees-current">
        <h2 id="staff-fees-current">Creator fee agreement</h2>
        {current ? (
          <>
            <p>
              Version {current.revision} ·{' '}
              {current.reason === null ? 'Darve default' : 'Staff offer: ' + current.reason}
            </p>
            <ul>
              {Object.entries(current.policy.currencies).map(([currency, terms]) => (
                <li key={currency}>
                  {currency}: {feeText(terms.darveFee, currency)} · contributions{' '}
                  {minorText(terms.minimumMinor)}–{minorText(terms.maximumMinor)}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>
            This creator has no fee agreement, so their viewers cannot pay yet. An offer creates
            version 1.
          </p>
        )}
      </section>
      <FeeForm client={client} owner={owner} current={current} disabled={blocked} />
      {read.data.items.length > 1 ? (
        <section aria-labelledby="staff-fees-history">
          <h2 id="staff-fees-history">Earlier versions</h2>
          <ol>
            {read.data.items.slice(1).map((item) => (
              <li key={item.id}>
                Version {item.revision} · {new Date(item.createdAt).toLocaleString()} ·{' '}
                {item.reason === null ? 'Darve default' : item.reason} ·{' '}
                {Object.entries(item.policy.currencies)
                  .map(([currency, terms]) => currency + ' ' + feeText(terms.darveFee, currency))
                  .join(', ')}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );
}
