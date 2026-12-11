
const TOKEN_KEY = 'gt_token';

export function salvarToken(token) { localStorage.setItem(TOKEN_KEY, token); }
export function lerToken() { return localStorage.getItem(TOKEN_KEY); }
export function limparToken() { localStorage.removeItem(TOKEN_KEY); }

// ---------- Servidor acordando (cold start da hospedagem gratuita) ----------
// O backend gratuito dorme após ~15 min sem visitas. A primeira chamada
// recebe a página de "acordando" da hospedagem (503 em HTML) em vez de JSON.
// Em vez de mostrar erro, a chamada espera e tenta de novo sozinha por até
// ~5 minutos (o despertar real já passou de 2 minutos), avisando a tela
// pelo canal abaixo.
const ouvintesEspera = new Set();
let chamadasAguardando = 0;

export function assinarEsperaServidor(ouvinte) {
  ouvintesEspera.add(ouvinte);
  ouvinte(chamadasAguardando > 0);
  return () => ouvintesEspera.delete(ouvinte);
}

function notificarEspera() {
  const aguardando = chamadasAguardando > 0;
  ouvintesEspera.forEach((ouvinte) => ouvinte(aguardando));
}

const STATUS_TRANSITORIOS = new Set([502, 503, 504]);
const LIMITE_ESPERA_MS = 300_000;
const ESPERAS_MS = [2_000, 3_000, 5_000];

const dormirPadrao = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function erroServidorIndisponivel() {
  const erro = new Error('O servidor demorou para acordar. Confira sua internet e tente entrar de novo em instantes.');
  erro.servidorIndisponivel = true;
  return erro;
}

// Executa o fetch repetindo enquanto a falha for transitória (servidor
// acordando ou queda rápida de rede). Respostas 502/503/504 e a página HTML
// de "acordando" vêm da hospedagem antes de a requisição chegar ao sistema,
// então repetir é seguro para qualquer método. Falha de rede (fetch rejeita)
// só repete em leituras e no login, para nunca duplicar um envio que talvez
// tenha sido processado.
async function fetchComEspera(caminho, opcoesFetch, opcoes) {
  const dormir = opcoes._dormir || dormirPadrao;
  const limiteMs = opcoes._limiteMs ?? LIMITE_ESPERA_MS;
  const metodo = (opcoesFetch.method || 'GET').toUpperCase();
  const repeteEmFalhaDeRede = metodo === 'GET' || metodo === 'HEAD' || caminho.startsWith('/api/auth/login');
  const inicio = Date.now();
  let tentativa = 0;
  let contouEspera = false;
  try {
    for (;;) {
      let resposta;
      try {
        resposta = await fetch(caminho, opcoesFetch);
      } catch (erroRede) {
        if (!repeteEmFalhaDeRede) throw erroRede;
        if (Date.now() - inicio >= limiteMs) throw erroServidorIndisponivel();
        if (!contouEspera) { chamadasAguardando += 1; contouEspera = true; notificarEspera(); }
        await dormir(ESPERAS_MS[Math.min(tentativa, ESPERAS_MS.length - 1)]);
        tentativa += 1;
        continue;
      }
      const tipo = resposta.headers.get('content-type') || '';
      const paginaAcordando = tipo.includes('text/html') && !resposta.ok;
      if (STATUS_TRANSITORIOS.has(resposta.status) || paginaAcordando) {
        if (Date.now() - inicio >= limiteMs) throw erroServidorIndisponivel();
        if (!contouEspera) { chamadasAguardando += 1; contouEspera = true; notificarEspera(); }
        await dormir(ESPERAS_MS[Math.min(tentativa, ESPERAS_MS.length - 1)]);
        tentativa += 1;
        continue;
      }
      return resposta;
    }
  } finally {
    if (contouEspera) { chamadasAguardando -= 1; notificarEspera(); }
  }
}

export async function api(caminho, opcoes = {}) {
  // Modo demo (GitHub Pages): responde a partir dos dados fictícios em
  // memória, sem nenhuma chamada de rede. A condição usa a variável de
  // build diretamente para o bundler eliminar o módulo demo (com as
  // contas públicas) do build de produção.
  if (import.meta.env?.VITE_DEMO_MODE === '1' || import.meta.env?.VITE_DEMO_MODE === 'true') {
    const { apiDemo } = await import('./demo/demoApi.js');
    return apiDemo(caminho, opcoes, lerToken());
  }
  const headers = { 'Content-Type': 'application/json', ...(opcoes.headers || {}) };
  const token = lerToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const { _dormir, _limiteMs, ...opcoesFetch } = opcoes;
  const resposta = await fetchComEspera(caminho, { ...opcoesFetch, headers }, opcoes);
  const tipo = resposta.headers.get('content-type') || '';
  if (tipo.includes('text/html')) {
    if (!resposta.ok) {
      // Só o documento de cobrança é HTML de verdade; erro em HTML fora dele
      // é resposta inesperada do servidor, não "documento".
      throw new Error(caminho.includes('/documento')
        ? 'Não foi possível carregar o documento.'
        : 'O servidor respondeu de um jeito inesperado. Tente de novo em instantes.');
    }
    return resposta.text();
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.erro || `Erro ${resposta.status}`);
  return dados;
}

export const post = (caminho, corpo, opcoes = {}) => api(caminho, { method: 'POST', body: JSON.stringify(corpo), ...opcoes });
export const put = (caminho, corpo, opcoes = {}) => api(caminho, { method: 'PUT', body: JSON.stringify(corpo), ...opcoes });
export const patch = (caminho, corpo, opcoes = {}) => api(caminho, { method: 'PATCH', body: JSON.stringify(corpo), ...opcoes });
export const del = (caminho, opcoes = {}) => api(caminho, { method: 'DELETE', ...opcoes });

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

function dispararDownload(blob, nome) {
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

// Baixa um CSV protegido (com Authorization) e dispara o download no navegador.
// No modo demo, o CSV é gerado no navegador a partir dos dados fictícios.
export async function baixarCsv(caminho, nomePadrao = 'exportacao.csv') {
  if (import.meta.env?.VITE_DEMO_MODE === '1' || import.meta.env?.VITE_DEMO_MODE === 'true') {
    const { gerarCsvDemo } = await import('./demo/demoApi.js');
    const { nome, conteudo } = gerarCsvDemo(caminho, lerToken());
    return dispararDownload(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }), nome || nomePadrao);
  }
  const headers = {};
  const token = lerToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const resposta = await fetchComEspera(caminho, { headers }, {});
  if (!resposta.ok) {
    const dados = await resposta.json().catch(() => ({}));
    throw new Error(dados.erro || `Erro ${resposta.status} ao exportar.`);
  }
  const blob = await resposta.blob();
  const nome = nomeDoArquivoCsv(resposta.headers.get('content-disposition'), nomePadrao);
  return dispararDownload(blob, nome);
}
