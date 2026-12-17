import { useMutation } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiError, errorMessage } from '../../api/client';
import { toast } from '../../notifications/toastStore';
import { authApi } from '../../api/endpoints';
import { useAuth } from '../../auth/useAuth';
import { Alert } from '../../components/feedback';
import type { AuthResponse } from '../../types/api';

function useAfterAuth() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  return (auth: AuthResponse) => {
    signIn(auth);
    toast.success(`Signed in as ${auth.user.email}.`, { title: `Welcome, ${auth.user.name.split(' ')[0]}!` });
    const staff = auth.user.role !== 'guest';
    navigate(from ?? (staff ? '/staff' : '/'), { replace: true });
  };
}

/** Seconds left on a server-side account lock, ticking down once a second. */
function useLockCountdown(): [number, (err: unknown) => void] {
  const [now, setNow] = useState(() => Date.now());
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);

  useEffect(() => {
    if (!lockedUntil) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [lockedUntil]);

  /** Call with the login error; starts the countdown for 429 ACCOUNT_LOCKED responses. */
  const onLoginError = (err: unknown) => {
    const retry =
      err instanceof ApiError && err.code === 'ACCOUNT_LOCKED'
        ? (err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds
        : undefined;
    const t = Date.now();
    setNow(t);
    setLockedUntil(retry ? t + retry * 1000 : null);
  };

  const seconds = lockedUntil ? Math.max(0, Math.ceil((lockedUntil - now) / 1000)) : 0;
  return [seconds, onLoginError];
}

const formatCountdown = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function LoginPage() {
  const { user } = useAuth();
  const afterAuth = useAfterAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [lockSeconds, onLoginError] = useLockCountdown();
  const login = useMutation({
    mutationFn: () => authApi.login(email, password),
    onSuccess: afterAuth,
    onError: onLoginError,
  });
  const locked = lockSeconds > 0;

  if (user) return <Navigate to="/" replace />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!locked) login.mutate();
  };

  return (
    <div className="auth-wrap">
      <form className="card auth-form" onSubmit={submit}>
        <h1>Welcome back</h1>
        <p className="subtitle">Sign in to manage your reservations.</p>
        {locked ? (
          <Alert kind="error">
            Too many failed attempts. For your security this account is locked. Try again in{' '}
            <strong>{formatCountdown(lockSeconds)}</strong>.
          </Alert>
        ) : (
          login.isError && <Alert kind="error">{errorMessage(login.error)}</Alert>
        )}
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="btn btn-primary btn-block" disabled={login.isPending || locked}>
          {login.isPending ? 'Signing in…' : locked ? `Locked · ${formatCountdown(lockSeconds)}` : 'Sign in'}
        </button>
        <p className="demo">
          Demo guest: <strong>guest@hotel.local</strong> / <strong>guest12345</strong>
        </p>
        <p className="muted">
          New here? <Link to="/register">Create an account</Link>
        </p>
      </form>
    </div>
  );
}

export function RegisterPage() {
  const { user } = useAuth();
  const afterAuth = useAfterAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const register = useMutation({
    mutationFn: () => authApi.register(form.name, form.email, form.password),
    onSuccess: afterAuth,
  });

  if (user) return <Navigate to="/" replace />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    register.mutate();
  };

  return (
    <div className="auth-wrap">
    <form className="card auth-form" onSubmit={submit}>
      <h1>Create your account</h1>
      <p className="subtitle">Book faster and keep track of your stays.</p>
      {register.isError && <Alert kind="error">{errorMessage(register.error)}</Alert>}
      <label>
        Full name
        <input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </label>
      <label>
        Email
        <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      </label>
      <label>
        Password <small className="muted">(min 8 characters)</small>
        <input
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
      </label>
      <button className="btn btn-primary btn-block" disabled={register.isPending}>
        {register.isPending ? 'Creating account…' : 'Register'}
      </button>
      <p className="muted">
        Already registered? <Link to="/login">Sign in</Link>
      </p>
    </form>
    </div>
  );
}
