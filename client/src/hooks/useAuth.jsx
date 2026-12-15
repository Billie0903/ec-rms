import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/auth.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore the session from the httpOnly cookie on first load.
  useEffect(() => {
    authApi.me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (identifier, password) => {
    const u = await authApi.login(identifier, password);
    setUser(u);
    return u;
  }, []);

  const activate = useCallback(async (payload) => {
    const u = await authApi.activate(payload);
    setUser(u);
    return u;
  }, []);

  /** Set a new password from a reset link; signs in. */
  const resetPassword = useCallback(async (payload) => {
    const u = await authApi.resetPassword(payload);
    setUser(u);
    return u;
  }, []);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } finally { setUser(null); }
  }, []);

  /** Replace the signed-in user after they change their own details (e.g. photo). */
  const updateUser = useCallback((u) => setUser(u), []);

  const value = useMemo(() => ({ user, loading, login, activate, resetPassword, logout, updateUser }),
    [user, loading, login, activate, resetPassword, logout, updateUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Where each role lands after login. */
export function homePathFor(user) {
  return user?.role === 'relative' ? '/family' : '/residents';
}
