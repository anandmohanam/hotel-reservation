import type { ReservationStatus } from '../types/api';
import { STATUS_LABELS } from '../utils/format';

export function StatusBadge({ status }: { status: ReservationStatus }) {
  return <span className={`badge badge-${status.toLowerCase()}`}>{STATUS_LABELS[status]}</span>;
}
