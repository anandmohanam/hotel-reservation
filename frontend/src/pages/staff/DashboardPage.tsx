import { useQuery } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { staffApi } from '../../api/endpoints';
import { QueryState } from '../../components/feedback';
import { formatDate } from '../../utils/format';

interface StatProps {
  label: string;
  value: ReactNode;
  color: string;
  to?: string;
  linkText?: string;
  children?: ReactNode;
}

function Stat({ label, value, color, to, linkText, children }: StatProps) {
  const style = { '--stat-color': color } as CSSProperties;
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {children}
      {to && <span className="stat-link">{linkText ?? 'View'} →</span>}
    </>
  );
  return to ? (
    <Link to={to} className="card stat" style={style}>
      {body}
    </Link>
  ) : (
    <div className="card stat" style={style}>
      {body}
    </div>
  );
}

export function DashboardPage() {
  const query = useQuery({ queryKey: ['dashboard'], queryFn: staffApi.dashboard, refetchInterval: 60_000 });
  return (
    <>
      <QueryState query={query}>
        {(d) => {
          const occupancy = d.totalActiveRooms ? Math.round((d.occupiedRooms / d.totalActiveRooms) * 100) : 0;
          return (
            <>
              <div className="page-header">
                <div>
                  <h1>Dashboard</h1>
                  <p>{formatDate(d.date)} · refreshes every minute</p>
                </div>
                <div className="page-header-actions">
                  <Link to="/staff/front-desk" className="btn btn-primary">
                    Open front desk
                  </Link>
                </div>
              </div>
              <div className="stats">
                <Stat label="Arrivals today" value={d.arrivalsToday} color="#0b5cad" to="/staff/front-desk" linkText="Check in" />
                <Stat label="Departures due" value={d.departuresToday} color="#c8963e" to="/staff/front-desk" linkText="Check out" />
                <Stat
                  label="Pending reservations"
                  value={d.pendingReservations}
                  color="#b54708"
                  to="/staff/reservations?status=Pending"
                  linkText="Review"
                />
                <Stat label="Occupied rooms" value={`${d.occupiedRooms} / ${d.totalActiveRooms}`} color="#067647">
                  <div className="meter" aria-label={`Occupancy ${occupancy}%`}>
                    <span style={{ width: `${occupancy}%` }} />
                  </div>
                  <span className="stat-foot">{occupancy}% occupancy</span>
                </Stat>
                <Stat label="Guests in house" value={d.inHouseGuests} color="#175cd3" />
              </div>
            </>
          );
        }}
      </QueryState>
    </>
  );
}
