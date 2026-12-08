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
export const del = (caminho) => api(caminho, { method: 'DELETE' });

// Nome do arquivo a partir do Content-Disposition (com ou sem filename*).
export function nomeDoArquivoCsv(contentDisposition, nomePadrao = 'exportacao.csv') {
  const cabecalho = String(contentDisposition || '');
  const estendido = cabecalho.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (estendido) {
    try { return decodeURIComponent(estendido[1].trim()); } catch { return estendido[1].trim(); }
  }
  const simples = cabecalho.match(/filename\s*=\s*"?([^";]+)"?/i);
  return simples ? simples[1].trim() : nomePadrao;
}

// Baixa um CSV protegido (com Authorization) e dispara o download no navegador.
export async function baixarCsv(caminho, nomePadrao = 'exportacao.csv') {
  const headers = {};
  const token = lerToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const resposta = await fetch(caminho, { headers });
  if (!resposta.ok) {
    const dados = await resposta.json().catch(() => ({}));
    throw new Error(dados.erro || `Erro ${resposta.status} ao exportar.`);
  }
  const blob = await resposta.blob();
  const nome = nomeDoArquivoCsv(resposta.headers.get('content-disposition'), nomePadrao);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return nome;
}
