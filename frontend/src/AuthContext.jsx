import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, limparToken, lerToken } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!lerToken()) { setCarregando(false); return; }
    api('/api/auth/eu').then(setUsuario).catch(() => limparToken()).finally(() => setCarregando(false));
  }, []);

  function sair() { limparToken(); setUsuario(null); }

  return <AuthContext.Provider value={{ usuario, setUsuario, sair, carregando }}>{children}</AuthContext.Provider>;
}

export function useAuth() { return useContext(AuthContext); }
