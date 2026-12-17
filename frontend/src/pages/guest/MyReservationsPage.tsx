import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { toast } from '../../notifications/toastStore';
import { reservationApi } from '../../api/endpoints';
import { EmptyState, QueryState } from '../../components/feedback';
import { Pagination } from '../../components/Pagination';
import { ReservationSummary } from '../../components/ReservationSummary';
import { usePageParam } from '../../hooks/usePageParam';
import { RESERVATION_STATUSES, type ReservationStatus } from '../../types/api';
import { STATUS_LABELS } from '../../utils/format';

export function MyReservationsPage() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = usePageParam();
  const status = (params.get('status') as ReservationStatus | null) ?? undefined;
  const created = params.get('created');

  const query = useQuery({
    queryKey: ['my-reservations', { page, status }],
    queryFn: () => reservationApi.mine({ page, limit: 5, status }),
    placeholderData: keepPreviousData,
  });

  const cancel = useMutation({
    mutationFn: (id: string) => reservationApi.cancel(id),
    onSuccess: (r) => {
      toast.success(`Your stay ${r.reference} has been cancelled and the room released.`, { title: 'Reservation cancelled' });
      void queryClient.invalidateQueries({ queryKey: ['my-reservations'] });
    },
    onError: (err) => toast.error(errorMessage(err), { title: 'Could not cancel' }),
  });

  const setStatus = (value: string) => {
    const next = new URLSearchParams();
    if (value) next.set('status', value);
    setParams(next);
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>My reservations</h1>
          <p>View your upcoming and past stays.</p>
        </div>
        <div className="page-header-actions">
          <select aria-label="Filter by status" value={status ?? ''} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {RESERVATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <Link to="/search" className="btn btn-primary">
            Book a stay
          </Link>
        </div>
      </div>

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState title="No reservations found." icon="☾">
            <Link to="/search" className="btn btn-primary">
              Find a room
            </Link>
          </EmptyState>
        }
      >
        {({ items, meta }) => (
          <>
            <div className="list">
              {items.map((r) => (
                <article key={r.id} className={`card ${r.reference === created ? 'highlight' : ''}`}>
                  <ReservationSummary reservation={r} />
                  {r.canCancel && (
                    <div className="reservation-card-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={cancel.isPending}
                        onClick={() => {
                          if (window.confirm(`Cancel reservation ${r.reference}?`)) cancel.mutate(r.id);
                        }}
                      >
                        Cancel reservation
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
            <Pagination meta={meta} onPageChange={setPage} />
          </>
        )}
      </QueryState>
    </>
  );
}
