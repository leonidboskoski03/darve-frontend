import { connectSupportSound } from '@/services/support-sound/index';
import { useEffect, useMemo } from 'react';
import {
  createSupportClient,
  type SupportContext,
  type SupportListFilter,
} from '@/services/support/index';
import type { CreatorSession } from '@/services/creator-session/index';
import { TicketList } from './list';
import { TicketThread } from './thread';
import './support.css';

export function Support({
  session,
  id,
  onOpen,
  initialContext,
  onList,
  onContext,
  page,
  onPage,
  filter,
  onFilter,
}: {
  session: CreatorSession;
  id?: string | undefined;
  initialContext?: SupportContext | undefined;
  onOpen: (id: string) => void;
  onList: () => void;
  onContext: (context: SupportContext) => void;
  /** Zero-based conversation list page. */
  page: number;
  onPage: (next: number) => void;
  filter: SupportListFilter | 'all';
  onFilter: (next: SupportListFilter | 'all') => void;
}) {
  useEffect(connectSupportSound, []);
  const client = useMemo(() => createSupportClient(session), [session]);
  return id ? (
    <TicketThread key={id} client={client} id={id} onList={onList} onContext={onContext} />
  ) : (
    <TicketList
      client={client}
      onOpen={onOpen}
      initialContext={initialContext}
      page={page}
      onPage={onPage}
      filter={filter}
      onFilter={onFilter}
    />
  );
}
