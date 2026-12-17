import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../../api/client';
import { toast } from '../../notifications/toastStore';
import { staffApi } from '../../api/endpoints';
import { EmptyState, QueryState } from '../../components/feedback';
import { Pagination } from '../../components/Pagination';
import { usePageParam } from '../../hooks/usePageParam';
import type { PageParams, Paginated, Reservation } from '../../types/api';
import { formatDate } from '../../utils/format';

interface DeskListProps {
  title: string;
  pageKey: string;
  queryKey: string;
  fetchPage: (p: PageParams) => Promise<Paginated<Reservation>>;
  actionLabel: string;
  onAction: (r: Reservation) => void;
  busy: boolean;
  emptyText: string;
}

function DeskList({ title, pageKey, queryKey, fetchPage, actionLabel, onAction, busy, emptyText }: DeskListProps) {
  const [page, setPage] = usePageParam(pageKey);
  const query = useQuery({
    queryKey: [queryKey, page],
    queryFn: () => fetchPage({ page, limit: 8 }),
    placeholderData: keepPreviousData,
  });
  return (
    <section className="card">
      <div className="card-title">
        <h2>{title}</h2>
        {query.data && <span className="badge badge-checkedout">{query.data.meta.total}</span>}
      </div>
      <QueryState query={query} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title={emptyText} />}>
        {({ items, meta }) => (
          <>
            <ul className="desk-list">
              {items.map((r) => (
                <li key={r.id}>
                  <div className="desk-guest">
                    <span className="avatar" aria-hidden>
                      {r.guest.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                    <strong>{r.guest.name}</strong> <span className="mono muted">{r.reference}</span>
                    <small className="muted">
                      {r.roomType.name} ×{r.roomCount} · {r.guestCount} guest(s) · {formatDate(r.checkIn)} → {formatDate(r.checkOut)}
                    </small>
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => onAction(r)}>
                    {actionLabel}
                  </button>
                </li>
              ))}
            </ul>
            <Pagination meta={meta} onPageChange={setPage} />
          </>
        )}
      </QueryState>
    </section>
  );
}

export function FrontDeskPage() {
  const queryClient = useQueryClient();

  const invalidate = () =>
    Promise.all(
      ['front-desk-arrivals', 'front-desk-in-house', 'dashboard', 'staff-reservations'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );

  const checkIn = useMutation({
    mutationFn: (r: Reservation) => staffApi.checkIn(r.id),
    onSuccess: (r) => {
      toast.success(`${r.guest.name} is checked in (${r.roomType.name} ×${r.roomCount}).`, { title: `Checked in · ${r.reference}` });
      void invalidate();
    },
    onError: (err) => toast.error(errorMessage(err), { title: 'Check-in failed' }),
  });
  const checkOut = useMutation({
    mutationFn: (r: Reservation) => staffApi.checkOut(r.id),
    onSuccess: (r) => {
      toast.success(`${r.guest.name} has checked out. Thank you for staying with us.`, { title: `Checked out · ${r.reference}` });
      void invalidate();
    },
    onError: (err) => toast.error(errorMessage(err), { title: 'Check-out failed' }),
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Front desk</h1>
          <p>Check guests in on arrival and out on departure.</p>
        </div>
      </div>
      <div className="split">
        <DeskList
          title="Arrivals"
          pageKey="arrivalsPage"
          queryKey="front-desk-arrivals"
          fetchPage={staffApi.arrivals}
          actionLabel="Check in"
          onAction={(r) => checkIn.mutate(r)}
          busy={checkIn.isPending}
          emptyText="No confirmed arrivals for today."
        />
        <DeskList
          title="In house"
          pageKey="inHousePage"
          queryKey="front-desk-in-house"
          fetchPage={staffApi.inHouse}
          actionLabel="Check out"
          onAction={(r) => {
            if (window.confirm(`Check out ${r.guest.name}?`)) checkOut.mutate(r);
          }}
          busy={checkOut.isPending}
          emptyText="No guests are currently checked in."
        />
      </div>
      <p className="muted" style={{ marginTop: '1rem' }}>
        Pending reservations must be confirmed in <em>Reservations</em> before check-in.
      </p>
    </>
  );
}
