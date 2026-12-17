import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, errorMessage } from '../../api/client';
import { toast } from '../../notifications/toastStore';
import { availabilityApi, reservationApi, roomTypeApi } from '../../api/endpoints';
import { useAuth } from '../../auth/useAuth';
import { Alert, ErrorState, QueryState, Spinner } from '../../components/feedback';
import { RoomCard } from '../../components/RoomCard';
import { StayForm } from '../../components/StayForm';
import { stayToQuery, useStayParams } from '../../hooks/useStayParams';
import { formatMoney } from '../../utils/format';

export function RoomDetailsPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, isStaff } = useAuth();
  const [stay, setStay] = useStayParams();
  const [specialRequests, setSpecialRequests] = useState('');

  const room = useQuery({ queryKey: ['room-type', id], queryFn: () => roomTypeApi.get(id) });
  // Price, nights and availability all come from the server.
  const quote = useQuery({
    queryKey: ['quote', id, stay],
    queryFn: () => availabilityApi.quote(id, stay),
    retry: false,
  });

  // One idempotency key per distinct booking attempt: double-clicks and network retries
  // reuse it, so the server returns the same reservation instead of creating a second one.
  const idempotency = useRef<{ stay: string; key: string } | null>(null);
  const keyFor = (stayKey: string) => {
    if (idempotency.current?.stay !== stayKey) idempotency.current = { stay: stayKey, key: crypto.randomUUID() };
    return idempotency.current.key;
  };

  const book = useMutation({
    mutationFn: () =>
      reservationApi.create(
        { roomTypeId: id, ...stay, specialRequests: specialRequests.trim() || undefined },
        keyFor(stayToQuery(stay)),
      ),
    onSuccess: (reservation) => {
      idempotency.current = null;
      toast.success(
        `${reservation.roomType.name}, ${reservation.nights} night(s). ${
          reservation.status === 'Pending' ? 'We will confirm it shortly.' : 'See you soon!'
        }`,
        { title: `Booking received · ${reservation.reference}` },
      );
      queryClient.invalidateQueries({ queryKey: ['my-reservations'] });
      navigate(`/my-reservations?created=${reservation.reference}`);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'ROOM_UNAVAILABLE') {
        toast.warning('Someone just booked the last room for these dates. Try other dates or another room type.', {
          title: 'Room no longer available',
        });
        idempotency.current = null;
        void quote.refetch();
      }
    },
  });

  const submit = () => {
    if (!user) {
      navigate('/login', { state: { from: `/rooms/${id}?${stayToQuery(stay)}` } });
      return;
    }
    book.mutate();
  };

  return (
    <QueryState query={room}>
      {(rt) => (
        <>
          <div className="page-header">
            <div>
              <Link to="/" className="muted">
                ← All rooms
              </Link>
              <h1>{rt.name}</h1>
            </div>
          </div>
          <div className="two-col">
            <RoomCard room={rt} />
            <section className="card booking-panel" aria-label="Booking">
              <h2>Your stay</h2>
              <StayForm key={stayToQuery(stay)} value={stay} onSubmit={setStay} submitLabel="Update price" />

              {quote.isPending && <Spinner label="Calculating price…" />}
              {quote.isError && <ErrorState error={quote.error} />}
              {quote.data && (
                <div className="quote">
                  <div className="quote-row">
                    <span>
                      {formatMoney(quote.data.pricePerNightCents, quote.data.currency)} × {quote.data.nights} night(s)
                    </span>
                    <span>× {quote.data.roomCount} room(s)</span>
                  </div>
                  <div className="quote-total">
                    <span>Total</span>
                    <strong>{formatMoney(quote.data.totalAmountCents, quote.data.currency)}</strong>
                  </div>
                  {quote.data.isAvailable ? (
                    <p className="availability available">{quote.data.availableRooms} room(s) available for every night</p>
                  ) : (
                    <p className="availability unavailable">
                      {quote.data.availableRooms < quote.data.roomCount
                        ? `Not enough rooms: ${quote.data.availableRooms} available for every night of this stay.`
                        : `This room holds ${rt.capacity} guests per room — add rooms or reduce guests.`}
                    </p>
                  )}
                </div>
              )}

              <label>
                <span>
                  Special requests <span className="hint">(optional)</span>
                </span>
                <textarea
                  maxLength={1000}
                  rows={3}
                  placeholder="Late arrival, high floor, extra pillows…"
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                />
              </label>

              {book.isError && <Alert kind="error">{errorMessage(book.error)}</Alert>}
              {isStaff && <Alert kind="info">Staff accounts can browse, but bookings should be made with a guest account.</Alert>}

              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                disabled={!quote.data?.isAvailable || book.isPending}
                onClick={submit}
              >
                {book.isPending ? 'Booking…' : user ? 'Confirm reservation' : 'Sign in to book'}
              </button>
              <p className="hint" style={{ margin: 0, textAlign: 'center' }}>
                Free cancellation until the day before arrival.
              </p>
            </section>
          </div>
        </>
      )}
    </QueryState>
  );
}
