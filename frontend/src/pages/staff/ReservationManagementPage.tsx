import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { toast } from '../../notifications/toastStore';
import { staffApi } from '../../api/endpoints';
import { Drawer } from '../../components/Drawer';
import { Alert, EmptyState, QueryState } from '../../components/feedback';
import { Pagination } from '../../components/Pagination';
import { ReservationSummary } from '../../components/ReservationSummary';
import { StatusBadge } from '../../components/StatusBadge';
import { usePageParam } from '../../hooks/usePageParam';
import {
  RESERVATION_STATUSES,
  type Reservation,
  type ReservationSort,
  type ReservationStatus,
  type StaffReservationFilters,
} from '../../types/api';
import { formatDateShort, formatMoney, STATUS_LABELS } from '../../utils/format';

const FILTER_KEYS = ['status', 'dateField', 'from', 'to', 'q', 'sort'] as const;

/** Filters live in the URL and are sent to the server, which filters before paginating. */
function useFilters(): [StaffReservationFilters, (f: Partial<StaffReservationFilters>) => void] {
  const [params, setParams] = useSearchParams();
  const [page] = usePageParam();
  const filters: StaffReservationFilters = {
    page,
    limit: 10,
    status: (params.get('status') as ReservationStatus | null) ?? undefined,
    dateField: (params.get('dateField') as StaffReservationFilters['dateField']) ?? 'checkIn',
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
    q: params.get('q') ?? undefined,
    sort: (params.get('sort') as ReservationSort | null) ?? 'createdAt_desc',
  };
  const apply = (next: Partial<StaffReservationFilters>) => {
    const merged = new URLSearchParams();
    const values = { ...filters, ...next };
    for (const key of FILTER_KEYS) {
      const v = values[key];
      if (v) merged.set(key, String(v));
    }
    setParams(merged); // resets to page 1
  };
  return [filters, apply];
}

function FilterBar({ filters, onApply }: { filters: StaffReservationFilters; onApply: (f: Partial<StaffReservationFilters>) => void }) {
  const [draft, setDraft] = useState(filters);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onApply(draft);
  };
  return (
    <form className="filters" onSubmit={submit}>
      <input placeholder="Reference (HR-…) or guest email" value={draft.q ?? ''} onChange={(e) => setDraft({ ...draft, q: e.target.value })} />
      <select value={draft.status ?? ''} onChange={(e) => setDraft({ ...draft, status: (e.target.value || undefined) as ReservationStatus })}>
        <option value="">All statuses</option>
        {RESERVATION_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <select value={draft.dateField} onChange={(e) => setDraft({ ...draft, dateField: e.target.value as StaffReservationFilters['dateField'] })}>
        <option value="checkIn">Check-in date</option>
        <option value="checkOut">Check-out date</option>
        <option value="createdAt">Booked date</option>
      </select>
      <input type="date" aria-label="From" value={draft.from ?? ''} onChange={(e) => setDraft({ ...draft, from: e.target.value || undefined })} />
      <input type="date" aria-label="To" value={draft.to ?? ''} onChange={(e) => setDraft({ ...draft, to: e.target.value || undefined })} />
      <select value={draft.sort} onChange={(e) => setDraft({ ...draft, sort: e.target.value as ReservationSort })}>
        <option value="createdAt_desc">Newest first</option>
        <option value="checkIn_asc">Check-in ↑</option>
        <option value="checkIn_desc">Check-in ↓</option>
      </select>
      <button className="btn btn-primary">Apply</button>
    </form>
  );
}

const ACTION_LABELS: Record<ReservationStatus, string> = {
  Pending: 'Mark pending',
  Confirmed: 'Confirm',
  CheckedIn: 'Check in',
  CheckedOut: 'Check out',
  Cancelled: 'Cancel',
};

function ReservationDetail({ reservation, onChanged }: { reservation: Reservation; onChanged: (r: Reservation) => void }) {
  const [note, setNote] = useState('');
  const update = useMutation({
    mutationFn: (status: ReservationStatus) => staffApi.updateStatus(reservation.id, status, note || undefined),
    onSuccess: (r) => {
      setNote('');
      toast.success(`${r.reference} is now ${STATUS_LABELS[r.status].toLowerCase()}.`, { title: 'Reservation updated' });
      onChanged(r);
    },
    onError: (err) => toast.error(errorMessage(err), { title: 'Status not changed' }),
  });
  return (
    <div>
      <ReservationSummary reservation={reservation} showGuest />
      {update.isError && <Alert kind="error">{errorMessage(update.error)}</Alert>}
      {reservation.allowedTransitions.length > 0 ? (
        <div className="status-actions">
          <input placeholder="Optional note (e.g. reason)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          {/* The server decides which transitions are allowed; we only render them. */}
          {reservation.allowedTransitions.map((s) => (
            <button
              key={s}
              type="button"
              className={`btn ${s === 'Cancelled' ? 'btn-danger' : 'btn-primary'}`}
              disabled={update.isPending}
              onClick={() => update.mutate(s)}
            >
              {ACTION_LABELS[s]}
            </button>
          ))}
        </div>
      ) : (
        <Alert kind="info">This reservation is closed; no further status changes are possible.</Alert>
      )}
    </div>
  );
}

export function ReservationManagementPage() {
  const queryClient = useQueryClient();
  const [filters, applyFilters] = useFilters();
  const [, setPage] = usePageParam();
  const [selected, setSelected] = useState<Reservation | null>(null);
  const closeDetail = useCallback(() => setSelected(null), []);

  const query = useQuery({
    queryKey: ['staff-reservations', filters],
    queryFn: () => staffApi.reservations(filters),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Reservations</h1>
          <p>Search, filter and update every booking. Select a row to see details.</p>
        </div>
      </div>
      <FilterBar key={JSON.stringify(filters)} filters={filters} onApply={applyFilters} />

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No reservations match these filters." icon="⌕" />}
      >
        {({ items, meta }) => (
          <>
            <div className="table-wrap">
              <table className="responsive">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Guest</th>
                    <th>Room</th>
                    <th>Check-in</th>
                    <th>Check-out</th>
                    <th className="num">Total</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((r) => (
                    <tr
                      key={r.id}
                      className={`clickable ${selected?.id === r.id ? 'selected' : ''}`}
                      tabIndex={0}
                      onClick={() => setSelected(r)}
                      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSelected(r)}
                    >
                      <td data-label="Reference">
                        <span className="mono cell-primary">{r.reference}</span>
                      </td>
                      <td data-label="Guest">
                        <div>
                          {r.guest.name}
                          <span className="cell-sub">{r.guest.email}</span>
                        </div>
                      </td>
                      <td data-label="Room">
                        {r.roomType.name} ×{r.roomCount}
                      </td>
                      <td data-label="Check-in" className="nowrap">{formatDateShort(r.checkIn)}</td>
                      <td data-label="Check-out" className="nowrap">{formatDateShort(r.checkOut)}</td>
                      <td data-label="Total" className="num nowrap">
                        {formatMoney(r.totalAmountCents, r.currency)}
                      </td>
                      <td data-label="Status">
                        <StatusBadge status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination meta={meta} onPageChange={setPage} />
          </>
        )}
      </QueryState>

      {selected && (
        <Drawer title="Reservation details" onClose={closeDetail}>
          <ReservationDetail
            key={selected.id + selected.status}
            reservation={selected}
            onChanged={(r) => {
              setSelected(r);
              void queryClient.invalidateQueries({ queryKey: ['staff-reservations'] });
              void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            }}
          />
        </Drawer>
      )}
    </>
  );
}
