import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { roomTypeApi } from '../../api/endpoints';
import { EmptyState, QueryState } from '../../components/feedback';
import { Pagination } from '../../components/Pagination';
import { RoomCard } from '../../components/RoomCard';
import { StayForm } from '../../components/StayForm';
import { usePageParam } from '../../hooks/usePageParam';
import { stayToQuery } from '../../hooks/useStayParams';
import { isoDateFromToday } from '../../utils/format';

export function HomePage() {
  const navigate = useNavigate();
  const [page, setPage] = usePageParam();
  const query = useQuery({
    queryKey: ['room-types', { page }],
    queryFn: () => roomTypeApi.list({ page, limit: 6, sort: 'price_asc' }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <section className="hero">
        <span className="hero-eyebrow">Great Indian Hotel</span>
        <h1>Indian hospitality, made effortless.</h1>
        <p>Comfortable rooms and elegant suites with warm, attentive service. Check live availability and book your stay in under a minute.</p>
        <StayForm
          value={{ checkIn: isoDateFromToday(1), checkOut: isoDateFromToday(3), guestCount: 2, roomCount: 1 }}
          onSubmit={(stay) => navigate(`/search?${stayToQuery(stay)}`)}
          submitLabel="Check availability"
        />
        <div className="hero-features">
          <span>Best rate when booking direct</span>
          <span>Free cancellation until the day before arrival</span>
          <span>24/7 front desk</span>
        </div>
      </section>

      <section className="section">
        <div className="section-title">
          <h2>Rooms & suites</h2>
          <Link to="/search">See availability →</Link>
        </div>
        <QueryState
          query={query}
          isEmpty={(d) => d.items.length === 0}
          empty={<EmptyState title="No rooms are available right now." />}
        >
          {({ items, meta }) => (
            <>
              <div className="grid">
                {items.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    footer={
                      <>
                        <span className="muted">{room.facilities.length} facilities</span>
                        <Link to={`/rooms/${room.id}`} className="btn btn-primary btn-sm">
                          View & book
                        </Link>
                      </>
                    }
                  />
                ))}
              </div>
              <Pagination meta={meta} onPageChange={setPage} />
            </>
          )}
        </QueryState>
      </section>
    </>
  );
}
