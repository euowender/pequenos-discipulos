import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Base configurável (VITE_BASE) para hospedar em subpasta, como o GitHub
// Pages: VITE_BASE=/pequenos-discipulos/. Sem a variável, base '/'.
function normalizarBase(base) {
  if (!base || base === '/') return '/';
  const comInicio = base.startsWith('/') ? base : `/${base}`;
  return comInicio.endsWith('/') ? comInicio : `${comInicio}/`;
}

function decodificarBase64(caminho) {
  return Buffer.from(readFileSync(caminho, 'utf8').replace(/\s+/g, ''), 'base64');
}

// As ilustrações e ícones binários são versionados como texto base64
// (.b64) para atravessar a publicação por arquivos de texto sem virar
// "imagem" contendo apenas o texto base64. No build, este plugin decodifica
// a fonte e emite o arquivo binário real; em dev/testes, entrega data URI.
function pluginAssetsBase64(comando) {
  return {
    name: 'assets-base64-binarios',
    enforce: 'pre',
    load(id) {
      const caminho = id.split('?')[0];
      if (!caminho.endsWith('.webp.b64')) return null;
      const bytes = decodificarBase64(caminho);
      if (comando !== 'build') {
        return `export default ${JSON.stringify(`data:image/webp;base64,${bytes.toString('base64')}`)};`;
      }
      const referencia = this.emitFile({
        type: 'asset',
        name: basename(caminho, '.b64'),
        source: bytes,
      });
      return `export default import.meta.ROLLUP_FILE_URL_${referencia};`;
    },
    closeBundle() {
      if (comando !== 'build') return;
      const saida = resolve(process.cwd(), 'dist');
      mkdirSync(saida, { recursive: true });
      for (const nome of ['favicon.ico', 'apple-touch-icon.png', 'favicon-32.png', 'icone-512.png']) {
        const origem = resolve(process.cwd(), 'src/assets/icones', `${nome}.b64`);
        writeFileSync(resolve(saida, nome), decodificarBase64(origem));
      }
    },
  };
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

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const modoDemo = env.VITE_DEMO_MODE === '1' || env.VITE_DEMO_MODE === 'true';
  return {
    base: normalizarBase(env.VITE_BASE),
    plugins: [pluginAssetsBase64(command), react(), plugin404Demo(modoDemo)],
    server: { port: 5173, proxy: { '/api': { target: 'http://localhost:5080', changeOrigin: true } } },
    preview: { port: 4173, proxy: { '/api': { target: 'http://localhost:5080', changeOrigin: true } } },
    test: { environment: 'jsdom', globals: true, setupFiles: ['./src/tests/setup.js'], include: ['src/**/*.test.{js,jsx}'] },
  };
});
