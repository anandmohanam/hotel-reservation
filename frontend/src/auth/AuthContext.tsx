import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setUnauthorizedHandler } from '../api/client';
import { authApi } from '../api/endpoints';
import { toast } from '../notifications/toastStore';
import type { AuthResponse, User } from '../types/api';

export interface AuthState {
  user: User | null;
  /** True while asking the server whether the session cookie is still valid. */
  initializing: boolean;
  isStaff: boolean;
  signIn: (auth: AuthResponse) => void;
  signOut: () => Promise<void>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);

  /** Local-only reset, used when the server already says the session is gone (401). */
  const clearLocal = useCallback(() => {
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  /** Revokes the session on the server so the cookie is useless even if it was copied. */
  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Already expired / network error: the local state is still cleared below.
    }
    clearLocal();
    toast.info('You have been signed out securely.', { title: 'Signed out' });
  }, [clearLocal]);

  const signIn = useCallback(
    (auth: AuthResponse) => {
      queryClient.clear();
      setUser(auth.user);
    },
    [queryClient],
  );

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearLocal();
      toast.warning('For your security, please sign in again.', { title: 'Session expired' });
    });
    // Tokens are no longer kept in JS-readable storage; remove any left by older versions.
    localStorage.removeItem('hotel.token');
    // The httpOnly cookie is invisible to JS, so ask the server who we are.
    authApi
      .me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setInitializing(false));
  }, [clearLocal]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      initializing,
      isStaff: user?.role === 'staff' || user?.role === 'admin',
      signIn,
      signOut,
    }),
    [user, initializing, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
