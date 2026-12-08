import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Base configurável (VITE_BASE) para hospedar em subpasta, como o GitHub
// Pages: VITE_BASE=/pequenos-discipulos/. Sem a variável, base '/'.
function normalizarBase(base) {
  if (!base || base === '/') return '/';
  const comInicio = base.startsWith('/') ? base : `/${base}`;
  return comInicio.endsWith('/') ? comInicio : `${comInicio}/`;
}

// No modo demo, copia index.html para 404.html ao final do build: o GitHub
// Pages serve esse arquivo em caminhos desconhecidos e o app (HashRouter)
// assume a navegação a partir dele.
function plugin404Demo(modoDemo) {
  return {
    name: 'copiar-index-para-404-demo',
    apply: 'build',
    closeBundle() {
      if (!modoDemo) return;
      copyFileSync(resolve(process.cwd(), 'dist/index.html'), resolve(process.cwd(), 'dist/404.html'));
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const modoDemo = env.VITE_DEMO_MODE === '1' || env.VITE_DEMO_MODE === 'true';
  return {
    base: normalizarBase(env.VITE_BASE),
    plugins: [react(), plugin404Demo(modoDemo)],
    server: { port: 5173, proxy: { '/api': { target: 'http://localhost:5080', changeOrigin: true } } },
    preview: { port: 4173, proxy: { '/api': { target: 'http://localhost:5080', changeOrigin: true } } },
    test: { environment: 'jsdom', globals: true, setupFiles: ['./src/tests/setup.js'], include: ['src/**/*.test.{js,jsx}'] },
  };
});
