// Proxy serverless para a Vercel: encaminha /api/* para o backend C#.
// Troque BACKEND_URL (ou defina a variável de ambiente BACKEND_URL na Vercel) quando o backend estiver hospedado.
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:5080';

export default async function handler(req, res) {
  const caminho = req.url.replace(/^\/api/, '');
  const destino = `${BACKEND_URL}/api${caminho}`;
  const headers = { ...req.headers };
  delete headers.host;
  const init = { method: req.method, headers };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    init.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    headers['content-type'] = 'application/json';
  }
  const resposta = await fetch(destino, init);
  const corpo = await resposta.text();
  res.status(resposta.status);
  const tipo = resposta.headers.get('content-type');
  if (tipo) res.setHeader('content-type', tipo);
  res.send(corpo);
}
