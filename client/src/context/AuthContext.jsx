import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';
import { AuthContext } from './contexts';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('dineflow_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('dineflow_token')));

  const clearSession = useCallback(() => {
    localStorage.removeItem('dineflow_token');
    localStorage.removeItem('dineflow_user');
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = localStorage.getItem('dineflow_token');
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
      localStorage.setItem('dineflow_user', JSON.stringify(res.data.user));
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('dineflow_token');
    if (token) {
      api
        .get('/auth/me')
        .then((res) => {
          if (!active) return;
          setUser(res.data.user);
          localStorage.setItem('dineflow_user', JSON.stringify(res.data.user));
        })
        .catch(() => {
          if (active) clearSession();
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    const handleUnauth = () => clearSession();
    window.addEventListener('dineflow:unauthorized', handleUnauth);
    return () => {
      active = false;
      window.removeEventListener('dineflow:unauthorized', handleUnauth);
    };
  }, [clearSession]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('dineflow_token', res.data.token);
    localStorage.setItem('dineflow_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    localStorage.setItem('dineflow_token', res.data.token);
    localStorage.setItem('dineflow_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore network error during logout cleanup
    }
    clearSession();
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}
