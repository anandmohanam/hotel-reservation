import type { ReactNode } from 'react';
import type { RoomType } from '../types/api';
import { formatMoney } from '../utils/format';

/** Stable per-room hue so placeholders look intentional rather than identical. */
function hueFor(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return 190 + (h % 50); // keep within the brand's blue/teal range
}

export function RoomImage({ room }: { room: RoomType }) {
  if (room.imageUrl) return <img className="room-image" src={room.imageUrl} alt={room.name} loading="lazy" />;
  const hue = hueFor(room.name);
  return (
    <div
      className="room-image-placeholder"
      aria-hidden
      style={{ background: `linear-gradient(135deg, hsl(${hue} 55% 42%), hsl(${hue + 20} 60% 26%))` }}
    >
      {room.name
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)}
    </div>
  );
}

export function RoomCard({ room, footer }: { room: RoomType; footer?: ReactNode }) {
  return (
    <article className="card room-card">
      <div className="room-media">
        <RoomImage room={room} />
        <span className="capacity-pill">Sleeps {room.capacity}</span>
      </div>
      <div className="room-card-body">
        <header className="room-card-header">
          <h3>{room.name}</h3>
          <span className="price">
            {formatMoney(room.pricePerNightCents, room.currency)} <small>/ night</small>
          </span>
        </header>
        <p className="room-desc">{room.description}</p>
        <ul className="chips" aria-label="Facilities">
          {room.facilities.map((f) => (
            <li key={f} className="chip">
              {f}
            </li>
          ))}
        </ul>
        {footer && <div className="room-card-footer">{footer}</div>}
      </div>
    </article>
  );
}
