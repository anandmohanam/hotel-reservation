import { useState, type MouseEvent } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { ThemeToggle } from '../theme/ThemeToggle';
import { Spinner } from './feedback';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function Layout() {
  const { user, isStaff, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  // Close the mobile menu after a link or button inside it is used.
  const closeOnSelect = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('a, button')) setMenuOpen(false);
  };

  return (
    <div className="app">
      <header className={`topbar ${menuOpen ? 'menu-open' : ''}`}>
        <div className="container topbar-inner">
          <Link to="/" className="brand" aria-label="Great Indian Hotel home">
            <span className="brand-mark" aria-hidden>
              G
            </span>
            <span className="brand-name">
              Great Indian <span>Hotel</span>
            </span>
          </Link>

          <button
            type="button"
            className="menu-toggle"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="main-nav"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span />
          </button>

          <div className="nav-panel" id="main-nav" onClick={closeOnSelect}>
            <nav className="nav" aria-label="Main">
              <NavLink to="/" end>
                Rooms
              </NavLink>
              <NavLink to="/search">Availability</NavLink>
              {user && !isStaff && <NavLink to="/my-reservations">My reservations</NavLink>}
              {isStaff && <NavLink to="/staff">Staff dashboard</NavLink>}
            </nav>
            <div className="nav-user">
              {user ? (
                <>
                  <span className="user-chip">
                    <span className="avatar" aria-hidden>
                      {initials(user.name)}
                    </span>
                    <span>
                      {user.name}
                      {isStaff && (
                        <>
                          <br />
                          <span className="role-tag">{user.role}</span>
                        </>
                      )}
                    </span>
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void signOut()}>
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" className="btn btn-ghost btn-sm">
                    Sign in
                  </Link>
                  <Link to="/register" className="btn btn-primary btn-sm">
                    Create account
                  </Link>
                </>
              )}
            </div>
          </div>

          <ThemeToggle />
        </div>
      </header>

      <main className="main container">
        <Outlet />
      </main>

      <footer className="footer">
        <div className="container">
          <span>© {new Date().getFullYear()} Great Indian Hotel</span>
          <span>Front desk open 24/7</span>
        </div>
      </footer>
    </div>
  );
}

const STAFF_LINKS = [
  { to: '/staff', label: 'Dashboard', icon: '▦', end: true },
  { to: '/staff/front-desk', label: 'Front desk', icon: '⇄', end: false },
  { to: '/staff/reservations', label: 'Reservations', icon: '☰', end: false },
  { to: '/staff/rooms', label: 'Room management', icon: '⌂', end: false },
];

export function StaffLayout() {
  return (
    <div className="staff-layout">
      <nav className="staff-nav" aria-label="Staff">
        <span className="staff-nav-title">Operations</span>
        {STAFF_LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end}>
            <span className="icon" aria-hidden>
              {l.icon}
            </span>
            {l.label}
          </NavLink>
        ))}
      </nav>
      <section className="staff-content">
        <Outlet />
      </section>
    </div>
  );
}

/** UX guard only — the API enforces authentication and roles on every request. */
export function RequireAuth({ staff = false }: { staff?: boolean }) {
  const { user, isStaff, initializing } = useAuth();
  const location = useLocation();
  if (initializing) return <Spinner label="Restoring session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (staff && !isStaff) return <Navigate to="/" replace />;
  return <Outlet />;
}
