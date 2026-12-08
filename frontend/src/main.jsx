import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App.jsx';
import { modoDemoAtivo } from './demo/modoDemo.js';
import './styles.css';

// No modo demo (GitHub Pages) não há fallback de SPA no servidor, então as
// rotas vivem no hash (#/aluno, #/admin...). Com a API real, BrowserRouter.
const Roteador = modoDemoAtivo() ? HashRouter : BrowserRouter;

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Roteador>
      <App />
    </Roteador>
  </React.StrictMode>
);
