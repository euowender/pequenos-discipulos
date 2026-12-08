const TOKEN_KEY = 'gt_token';

export function salvarToken(token) { localStorage.setItem(TOKEN_KEY, token); }
export function lerToken() { return localStorage.getItem(TOKEN_KEY); }
export function limparToken() { localStorage.removeItem(TOKEN_KEY); }

export async function api(caminho, opcoes = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opcoes.headers || {}) };
  const token = lerToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const resposta = await fetch(caminho, { ...opcoes, headers });
  const tipo = resposta.headers.get('content-type') || '';
  if (tipo.includes('text/html')) {
    if (!resposta.ok) throw new Error('Não foi possível carregar o documento.');
    return resposta.text();
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.erro || `Erro ${resposta.status}`);
  return dados;
}

export const post = (caminho, corpo) => api(caminho, { method: 'POST', body: JSON.stringify(corpo) });
export const put = (caminho, corpo) => api(caminho, { method: 'PUT', body: JSON.stringify(corpo) });
export const patch = (caminho, corpo) => api(caminho, { method: 'PATCH', body: JSON.stringify(corpo) });
