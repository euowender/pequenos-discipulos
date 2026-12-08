export function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatarData(iso) {
  if (!iso) return '—';
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

export function mascaraCpf(valor) {
  const d = String(valor || '').replace(/\D/g, '').slice(0, 11);
  return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

export function mascaraTelefone(valor) {
  const d = String(valor || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 10) return d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  return d.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
}

export function cpfValido(cpf) {
  const d = String(cpf || '').replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const digito = (pos) => {
    let soma = 0;
    for (let i = 0; i < pos; i++) soma += Number(d[i]) * (pos + 1 - i);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

export function mediaPonderada(notas) {
  if (!notas || notas.length === 0) return null;
  const provas = notas.filter((n) => n.tipo === 'Prova');
  const trabalhos = notas.filter((n) => n.tipo === 'Trabalho');
  const media = (lista) => lista.reduce((s, n) => s + Number(n.valor), 0) / lista.length;
  if (provas.length && trabalhos.length) return Math.round((media(provas) * 0.6 + media(trabalhos) * 0.4) * 100) / 100;
  return Math.round(media(notas) * 100) / 100;
}

export function situacaoNota(media) {
  if (media === null || media === undefined) return 'Sem notas';
  if (media >= 7) return 'Aprovado';
  if (media >= 5) return 'Recuperação';
  return 'Reprovado';
}

export function destinoPorPapel(papel) {
  if (papel === 'Admin') return '/admin';
  if (papel === 'Professor') return '/professor';
  return '/aluno';
}

// O backend guarda os instantes em UTC (DateTime.UtcNow); a exibição converte
// para o fuso do navegador. Textos ISO sem fuso (serialização do SQLite) são
// tratados como UTC. O parâmetro `fuso` existe para os testes fixarem o fuso.
export function formatarDataHora(iso, fuso) {
  if (!iso) return '—';
  let texto = String(iso).trim();
  if (!texto.includes('T') && !texto.includes(' ')) return formatarData(texto); // só data (DateOnly)
  if (texto.includes(' ') && !texto.includes('T')) texto = texto.replace(' ', 'T');
  const comFuso = /([zZ]|[+-]\d{2}:?\d{2})$/.test(texto) ? texto : `${texto}Z`;
  const instante = new Date(comFuso);
  if (Number.isNaN(instante.getTime())) return formatarData(texto);
  const opcoes = fuso ? { timeZone: fuso } : {};
  const data = instante.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', ...opcoes });
  const hora = instante.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...opcoes });
  return `${data} às ${hora}`;
}

// Data local (fuso do navegador) em yyyy-mm-dd. toISOString() usa UTC e,
// depois das 21h em Brasília, já devolveria o dia seguinte.
export function dataLocalIso(data = new Date()) {
  const d = data instanceof Date ? data : new Date(data);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// Aceita fração (0–1) ou percentual (0–100) e devolve texto como "85%".
export function formatarPercentual(valor) {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return '—';
  const n = Number(valor);
  const pct = n <= 1 ? n * 100 : n;
  return `${Math.round(pct * 10) / 10}%`.replace('.', ',');
}

export function percentualProgresso(progresso, meta) {
  const m = Number(meta);
  if (!m || m <= 0) return 0;
  const pct = (Number(progresso || 0) / m) * 100;
  return Math.min(100, Math.max(0, Math.round(pct * 10) / 10));
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function rotuloMes(ano, mes) {
  const nome = MESES_CURTOS[Number(mes) - 1] || '';
  return `${nome}/${String(ano).slice(-2)}`;
}

export function nomeDoMes(ano, mes) {
  return new Date(Date.UTC(Number(ano), Number(mes) - 1, 1))
    .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function intervaloDoMes(ano, mes) {
  const a = Number(ano); const m = Number(mes);
  const ultimoDia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { de: `${a}-${mm}-01`, ate: `${a}-${mm}-${String(ultimoDia).padStart(2, '0')}` };
}

// Grade mensal para o calendário: semanas (domingo a sábado) com células
// { dia, data, eventos } ou null fora do mês. Eventos casam pela data ISO.
export function gradeCalendario(ano, mes, eventos = []) {
  const a = Number(ano); const m = Number(mes);
  const porData = new Map();
  for (const ev of eventos || []) {
    const chave = String(ev.data || '').slice(0, 10);
    if (!porData.has(chave)) porData.set(chave, []);
    porData.get(chave).push(ev);
  }
  const primeiroDiaSemana = new Date(Date.UTC(a, m - 1, 1)).getUTCDay();
  const diasNoMes = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const celulas = [];
  for (let i = 0; i < primeiroDiaSemana; i++) celulas.push(null);
  for (let dia = 1; dia <= diasNoMes; dia++) {
    const data = `${a}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    celulas.push({ dia, data, eventos: porData.get(data) || [] });
  }
  while (celulas.length % 7 !== 0) celulas.push(null);
  const semanas = [];
  for (let i = 0; i < celulas.length; i += 7) semanas.push(celulas.slice(i, i + 7));
  return { ano: a, mes: m, semanas };
}

// Converte a evolução (médias 0–10 por mês) em coordenadas SVG.
// Retorna os meses do eixo X e, por disciplina, os pontos e a linha.
export function serieEvolucao(evolucao = [], { largura = 560, altura = 220, margem = 32 } = {}) {
  const chave = (p) => Number(p.ano) * 12 + Number(p.mes);
  const mesesMap = new Map();
  for (const serie of evolucao || []) {
    for (const p of serie.pontos || []) mesesMap.set(chave(p), { ano: Number(p.ano), mes: Number(p.mes) });
  }
  const meses = [...mesesMap.values()].sort((x, y) => chave(x) - chave(y));
  const larguraUtil = largura - margem * 2;
  const alturaUtil = altura - margem * 2;
  const xDe = (indice) => (meses.length <= 1 ? largura / 2 : margem + (indice / (meses.length - 1)) * larguraUtil);
  const yDe = (media) => margem + alturaUtil - (Math.min(10, Math.max(0, Number(media || 0))) / 10) * alturaUtil;
  const indiceDoMes = new Map(meses.map((m, i) => [chave(m), i]));
  const series = (evolucao || []).map((serie) => {
    const pontos = [...(serie.pontos || [])]
      .sort((x, y) => chave(x) - chave(y))
      .map((p) => ({
        x: Math.round(xDe(indiceDoMes.get(chave(p))) * 10) / 10,
        y: Math.round(yDe(p.media) * 10) / 10,
        media: Number(p.media),
        ano: Number(p.ano),
        mes: Number(p.mes),
        rotulo: rotuloMes(p.ano, p.mes),
      }));
    return {
      disciplinaId: serie.disciplinaId,
      disciplina: serie.disciplina,
      pontos,
      linha: pontos.map((p) => `${p.x},${p.y}`).join(' '),
    };
  });
  return {
    meses: meses.map((m, i) => ({ ...m, rotulo: rotuloMes(m.ano, m.mes), x: Math.round(xDe(i) * 10) / 10 })),
    series,
    largura,
    altura,
    margem,
    yDe: (media) => Math.round(yDe(media) * 10) / 10,
  };
}

// Alturas proporcionais para gráficos de barras (maior valor = alturaMax).
export function escalaBarras(valores = [], alturaMax = 160) {
  const max = Math.max(0, ...(valores || []).map((v) => Number(v || 0)));
  return (valores || []).map((v) => (max === 0 ? 0 : Math.round((Number(v || 0) / max) * alturaMax * 10) / 10));
}

export const ROTULOS_TIPO_EVENTO = {
  AulaEspecial: 'Aula especial',
  Apresentacao: 'Apresentação',
  Cultinho: 'Cultinho',
  ReuniaoPais: 'Reunião de pais',
  Outro: 'Outro',
};

export const ROTULOS_TIPO_MATERIAL = {
  Pdf: 'PDF para imprimir',
  Link: 'Link',
  Video: 'Vídeo',
  Outro: 'Material',
};

// Resolve um caminho público local (ex.: /materiais/arquivo.pdf) em relação
// à base da build (VITE_BASE), para funcionar em subpastas como o GitHub
// Pages (/pequenos-discipulos/). URLs externas passam intactas.
export function urlPublica(caminho) {
  const c = String(caminho || '');
  if (!c.startsWith('/')) return c;
  const base = import.meta.env?.BASE_URL || '/';
  if (base === '/') return c;
  return `${base.replace(/\/$/, '')}${c}`;
}

export function rotuloTipoEvento(tipo) { return ROTULOS_TIPO_EVENTO[tipo] || tipo || 'Evento'; }
export function rotuloTipoMaterial(tipo) { return ROTULOS_TIPO_MATERIAL[tipo] || tipo || 'Material'; }
