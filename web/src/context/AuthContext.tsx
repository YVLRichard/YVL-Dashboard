import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';

interface AuthContextValue {
  loading: boolean;
  needsSetup: boolean;
  authenticated: boolean;
  username: string;
  role: 'admin' | 'viewer';
  isAdmin: boolean;
  ssoActive: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'admin' | 'viewer'>('admin');
  const [ssoActive, setSsoActive] = useState(false);

  const refresh = async () => {
    try {
      const st = await api.authStatus();
      setNeedsSetup(st.needs_setup);
      setAuthenticated(st.authenticated);
      setUsername(st.username || '');
      setRole(st.role === 'viewer' ? 'viewer' : 'admin');
      setSsoActive(Boolean(st.sso_active));
    } catch {
      setAuthenticated(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const logout = async () => {
    await api.logout();
    setAuthenticated(false);
    setUsername('');
  };

  return (
    <AuthContext.Provider
      value={{
        loading,
        needsSetup,
        authenticated,
        username,
        role,
        isAdmin: role === 'admin',
        ssoActive,
        refresh,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
