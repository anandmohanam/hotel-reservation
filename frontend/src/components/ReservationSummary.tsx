import type { Reservation } from '../types/api';
import { formatDate, formatDateTime, formatMoney, STATUS_LABELS } from '../utils/format';
import { StatusBadge } from './StatusBadge';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Read-only reservation details shared by guest and staff views. */
export function ReservationSummary({ reservation: r, showGuest = false }: { reservation: Reservation; showGuest?: boolean }) {
  return (
    <div className="reservation-summary">
      <div className="summary-header">
        <h3>
          <span className="mono">{r.reference}</span> <StatusBadge status={r.status} />
        </h3>
        <div className="price-block">
          <span className="price">{formatMoney(r.totalAmountCents, r.currency)}</span>
          <span className="muted">total</span>
        </div>
      </div>
      <dl className="details-grid">
        {showGuest && (
          <>
            <dt>Guest</dt>
            <dd>
              {r.guest.name}
              <span className="cell-sub">{r.guest.email}</span>
            </dd>
          </>
        )}
        <dt>Room</dt>
        <dd>
          {r.roomType.name} · {plural(r.roomCount, 'room')}
        </dd>
        <dt>Stay</dt>
        <dd>
          {formatDate(r.checkIn)} → {formatDate(r.checkOut)}
          <span className="cell-sub">{plural(r.nights, 'night')}</span>
        </dd>
        <dt>Guests</dt>
        <dd>{plural(r.guestCount, 'guest')}</dd>
        <dt>Rate</dt>
        <dd>
          {formatMoney(r.pricePerNightCents, r.currency)} / night
          <span className="cell-sub">
            × {plural(r.nights, 'night')} × {plural(r.roomCount, 'room')}
          </span>
        </dd>
        {r.specialRequests && (
          <>
            <dt>Requests</dt>
            <dd>{r.specialRequests}</dd>
          </>
        )}
        <dt>Booked</dt>
        <dd>{formatDateTime(r.createdAt)}</dd>
      </dl>
      {r.statusHistory.length > 0 && (
        <details className="history">
          <summary>Status history ({r.statusHistory.length})</summary>
          <ol className="timeline">
            {r.statusHistory.map((h, i) => (
              <li key={i}>
                <strong>{STATUS_LABELS[h.status]}</strong>
                <span className="cell-sub">
                  {formatDateTime(h.at)}
                  {h.note ? ` · ${h.note}` : ''}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
