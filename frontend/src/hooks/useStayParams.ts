import { useSearchParams } from 'react-router-dom';
import type { StayParams } from '../types/api';
import { isoDateFromToday } from '../utils/format';

/**
 * Keeps the stay (dates, guests, rooms) in the URL so search results and the booking page can
 * be shared/bookmarked and survive reloads.
 */
export function useStayParams(): [StayParams, (next: StayParams) => void] {
  const [params, setParams] = useSearchParams();
  const stay: StayParams = {
    checkIn: params.get('checkIn') ?? isoDateFromToday(1),
    checkOut: params.get('checkOut') ?? isoDateFromToday(2),
    guestCount: Number(params.get('guestCount') ?? 2) || 1,
    roomCount: Number(params.get('roomCount') ?? 1) || 1,
  };
  const setStay = (next: StayParams) => {
    const merged = new URLSearchParams(params);
    merged.set('checkIn', next.checkIn);
    merged.set('checkOut', next.checkOut);
    merged.set('guestCount', String(next.guestCount));
    merged.set('roomCount', String(next.roomCount));
    merged.delete('page');
    setParams(merged);
  };
  return [stay, setStay];
}

export function stayToQuery(stay: StayParams): string {
  return new URLSearchParams({
    checkIn: stay.checkIn,
    checkOut: stay.checkOut,
    guestCount: String(stay.guestCount),
    roomCount: String(stay.roomCount),
  }).toString();
}
