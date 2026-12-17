import { useState, type FormEvent } from 'react';
import type { StayParams } from '../types/api';
import { isoDateFromToday } from '../utils/format';

/** Dates + guests + rooms picker used on search and booking pages. Server re-validates everything. */
export function StayForm({
  value,
  onSubmit,
  submitLabel = 'Search',
}: {
  value: StayParams;
  onSubmit: (stay: StayParams) => void;
  submitLabel?: string;
}) {
  const [stay, setStay] = useState<StayParams>(value);
  const [hint, setHint] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Quick client-side hint for obvious mistakes; the API is still the authority.
    if (stay.checkOut <= stay.checkIn) return setHint('Check-out must be after check-in.');
    setHint(null);
    onSubmit(stay);
  };

  return (
    <form className="stay-form" onSubmit={submit}>
      <label>
        Check-in
        <input
          type="date"
          required
          min={isoDateFromToday(0)}
          value={stay.checkIn}
          onChange={(e) => setStay({ ...stay, checkIn: e.target.value })}
        />
      </label>
      <label>
        Check-out
        <input
          type="date"
          required
          min={stay.checkIn || isoDateFromToday(1)}
          value={stay.checkOut}
          onChange={(e) => setStay({ ...stay, checkOut: e.target.value })}
        />
      </label>
      <label>
        Guests
        <input
          type="number"
          min={1}
          max={20}
          required
          value={stay.guestCount}
          onChange={(e) => setStay({ ...stay, guestCount: Number(e.target.value) })}
        />
      </label>
      <label>
        Rooms
        <input
          type="number"
          min={1}
          max={5}
          required
          value={stay.roomCount}
          onChange={(e) => setStay({ ...stay, roomCount: Number(e.target.value) })}
        />
      </label>
      <button type="submit" className="btn btn-primary">
        {submitLabel}
      </button>
      {hint && <p className="form-error full-row">{hint}</p>}
    </form>
  );
}
