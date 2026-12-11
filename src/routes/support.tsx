import { useContext, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { CreatorAccess } from '@/features/creator-access/index';
import { SupportContextSchema, SupportListFilterSchema } from '@/services/contracts/index';
import { Support } from '@/features/support/index';

function Configured() {
  const { controller, snapshot } = useCreatorSession();
  const { ticketId } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const page = Math.max(1, Number.parseInt(search.get('page') ?? '1', 10) || 1);
  const status = SupportListFilterSchema.safeParse(search.get('status'));
  const filter = status.success ? status.data : 'all';
  const listSearch = (next: { page?: number; filter?: typeof filter }) => {
    const nextFilter = next.filter ?? filter;
    const nextPage = next.page ?? 0;
    return {
      ...(nextFilter !== 'all' ? { status: nextFilter } : {}),
      ...(nextPage > 0 ? { page: String(nextPage + 1) } : {}),
    };
  };
  const linked = SupportContextSchema.safeParse({
    kind: search.get('context'),
    id: search.get('resource'),
  });
  const context = linked.success ? linked.data : undefined;
  // Support remains reachable before accepting terms and while business admission is denied.
  if (snapshot.phase !== 'authenticated')
    return (
      <CreatorAccess
        runtime={{ origin: controller.origin!, session: controller, snapshot }}
        notice={null}
        mode="connect"
      />
    );
  return (
    <Support
      key={snapshot.scope.id + ':' + (context?.kind ?? '') + ':' + (context?.id ?? '')}
      session={controller}
      id={ticketId}
      initialContext={context}
      page={page - 1}
      onPage={(next) => {
        void setSearch(listSearch({ page: next }));
      }}
      filter={filter}
      onFilter={(next) => {
        void setSearch(listSearch({ filter: next, page: 0 }));
      }}
      onOpen={(id) => {
        void navigate('/support/' + id);
      }}
      onList={() => {
        void navigate('/support');
      }}
      onContext={(context) => {
        if (context.kind === 'challenge') void navigate('/challenges/' + context.id);
        if (context.kind === 'round') void navigate('/collection/' + context.id);
      }}
    />
  );
}
export function Component() {
  const session = useContext(CreatorSessionContext);
  useEffect(() => {
    document.title = 'Support — Darve';
  }, []);
  return session?.origin ? (
    <Configured />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode="connect" />
  );
}
