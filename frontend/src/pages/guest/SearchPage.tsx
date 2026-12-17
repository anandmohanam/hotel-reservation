import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { availabilityApi } from '../../api/endpoints';
import { EmptyState, QueryState } from '../../components/feedback';
import { Pagination } from '../../components/Pagination';
import { RoomCard } from '../../components/RoomCard';
import { StayForm } from '../../components/StayForm';
import { usePageParam } from '../../hooks/usePageParam';
import { stayToQuery, useStayParams } from '../../hooks/useStayParams';
import type { AvailabilityResult } from '../../types/api';
import { formatDate, formatMoney } from '../../utils/format';

function availabilityText(r: AvailabilityResult): string {
  if (r.isAvailable) return `${r.availableRooms} left for your dates`;
  if (r.availableRooms > 0) return `Only ${r.availableRooms} room(s) free`;
  return 'Sold out for these dates';
}

export function SearchPage() {
  const [stay, setStay] = useStayParams();
  const [page, setPage] = usePageParam();
  const query = useQuery({
    queryKey: ['availability', stay, page],
    queryFn: () => availabilityApi.search({ ...stay, page, limit: 5 }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Check availability</h1>
          <p>
            {formatDate(stay.checkIn)} → {formatDate(stay.checkOut)} · {stay.guestCount} guest(s) · {stay.roomCount} room(s)
          </p>
        </div>
      </div>
      {/* key resets the form when URL params change (e.g. back button) */}
      <StayForm key={stayToQuery(stay)} value={stay} onSubmit={setStay} />

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState title="No room types can host this many guests." icon="⌕">
            <p className="muted">Try adding rooms or reducing the number of guests.</p>
          </EmptyState>
        }
      >
        {({ items, meta }) => (
          <>
            <div className="list">
              {items.map((r) => (
                <RoomCard
                  key={r.roomType.id}
                  room={r.roomType}
                  footer={
                    <>
                      <span className={`availability ${r.isAvailable ? 'available' : 'unavailable'}`}>{availabilityText(r)}</span>
                      <div className="actions">
                        <div className="price-block">
                          <span className="price">{formatMoney(r.totalAmountCents, r.roomType.currency)}</span>
                          <span className="muted">
                            {r.nights} night(s) · {stay.roomCount} room(s)
                          </span>
                        </div>
                        {r.isAvailable && (
                          <Link to={`/rooms/${r.roomType.id}?${stayToQuery(stay)}`} className="btn btn-primary">
                            Book now
                          </Link>
                        )}
                      </div>
                    </>
                  }
                />
              ))}
            </div>
            <Pagination meta={meta} onPageChange={setPage} />
          </>
        )}
      </QueryState>
    </>
  );
}
