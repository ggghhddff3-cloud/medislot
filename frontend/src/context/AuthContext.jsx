import { createContext, useContext, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL;

// Global auth state: { user, token, role } + login() / logout() / refresh().
// Persisted in localStorage so a page refresh keeps the session.
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('medislot_user'));
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('medislot_token') || null);

  const role = user?.role || null;

  function login({ user: nextUser, token: nextToken }) {
    setUser(nextUser);
    setToken(nextToken);
    localStorage.setItem('medislot_user', JSON.stringify(nextUser));
    localStorage.setItem('medislot_token', nextToken);
  }

  function logout() {
    setUser(null);
    setToken(null);
    localStorage.removeItem('medislot_user');
    localStorage.removeItem('medislot_token');
  }

  // Re-fetch the signed-in user's profile (including doctorId for doctors)
  // and update the stored user. Returns the fresh user, or null on failure.
  async function refresh() {
    const storedToken = localStorage.getItem('medislot_token');
    if (!storedToken) return null;
    try {
      const res = await fetch(`${API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${storedToken}` },
      });
      if (!res.ok) {
        if (res.status === 401) logout();
        return null;
      }
      const body = await res.json();
      if (body.data) {
        setUser(body.data);
        localStorage.setItem('medislot_user', JSON.stringify(body.data));
        return body.data;
      }
      return null;
    } catch {
      return null;
    }
  }

  return (
    <AuthContext.Provider value={{ user, token, role, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
