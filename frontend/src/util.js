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

// Rótulo da situação para a família (Rodada 2): linguagem de crescimento, sem termo punitivo.
// A média numérica continua sempre visível ao lado; situacaoNota segue como chave interna.
export function rotuloSituacaoNota(media) {
  return {
    Aprovado: 'Indo muito bem',
    Recuperação: 'Em crescimento',
    Reprovado: 'Precisa de apoio',
    'Sem notas': 'Sem notas ainda',
  }[situacaoNota(media)];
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

// ---------- revisão sênior: rótulos claros, vencimentos e validações ----------

export const ROTULOS_PAPEL = { Admin: 'Secretaria', Professor: 'Professor(a)', Aluno: 'Família' };
export function rotuloPapel(papel) { return ROTULOS_PAPEL[papel] || papel || ''; }

export function rotuloStatusMatricula(status) {
  return { Ativa: 'Ativa', Trancada: 'Trancada', Concluida: 'Concluída' }[status] || status || '—';
}

export function rotuloFormaPagamento(forma) {
  return { Pix: 'Pix', Dinheiro: 'Dinheiro', Transferencia: 'Transferência', Outro: 'Outra forma' }[forma] || forma || '';
}

export const ROTULOS_STATUS_MENSALIDADE = {
  Paga: 'Paga', Pendente: 'A vencer', Vencida: 'Vencida', Cancelada: 'Cancelada',
};
export function rotuloStatusMensalidade(status) { return ROTULOS_STATUS_MENSALIDADE[status] || status || '—'; }

// Diferença em dias entre duas datas ISO (b - a). Positivo quando b é depois de a.
export function diasEntreIso(aIso, bIso) {
  const a = String(aIso || '').slice(0, 10).split('-').map(Number);
  const b = String(bIso || '').slice(0, 10).split('-').map(Number);
  if (a.length !== 3 || b.length !== 3 || a.some(Number.isNaN) || b.some(Number.isNaN)) return null;
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
}

// Frase clara sobre o vencimento de uma mensalidade, para família e secretaria.
export function descricaoVencimento(mensalidade, hojeIso = dataLocalIso()) {
  if (!mensalidade) return '';
  const { status, vencimento, dataPagamento, formaPagamento } = mensalidade;
  if (status === 'Paga') {
    const forma = formaPagamento ? ` via ${rotuloFormaPagamento(formaPagamento)}` : '';
    return dataPagamento ? `Paga em ${formatarData(dataPagamento)}${forma}` : 'Paga';
  }
  if (status === 'Cancelada') return 'Cancelada pela secretaria';
  const dias = diasEntreIso(hojeIso, vencimento);
  if (dias === null) return `Vencimento em ${formatarData(vencimento)}`;
  if (status === 'Vencida' || dias < 0) {
    const atraso = Math.abs(dias);
    return atraso === 1
      ? `Venceu ontem (${formatarData(vencimento)})`
      : `Vencida há ${atraso} dias (venceu em ${formatarData(vencimento)})`;
  }
  if (dias === 0) return `Vence hoje (${formatarData(vencimento)})`;
  if (dias === 1) return `Vence amanhã (${formatarData(vencimento)})`;
  return `Vence em ${dias} dias (${formatarData(vencimento)})`;
}

// Resumo financeiro de uma lista de mensalidades (família ou secretaria).
export function resumoMensalidades(lista = [], hojeIso = dataLocalIso()) {
  const itens = Array.isArray(lista) ? lista : [];
  const abertas = itens.filter((m) => m.status === 'Pendente' || m.status === 'Vencida');
  const vencidas = abertas.filter((m) => m.status === 'Vencida' || String(m.vencimento) < hojeIso);
  const soma = (itens) => Math.round(itens.reduce((s, m) => s + Number(m.valor || 0), 0) * 100) / 100;
  const proxima = [...abertas].sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)))[0] || null;
  const vencemEm7Dias = abertas.filter((m) => {
    const d = diasEntreIso(hojeIso, m.vencimento);
    return d !== null && d >= 0 && d <= 7;
  });
  return {
    abertas, vencidas, proxima, vencemEm7Dias,
    totalAberto: soma(abertas), totalVencido: soma(vencidas), totalVencemEm7Dias: soma(vencemEm7Dias),
  };
}

// Agrupa mensalidades vencidas por aluno: quem deve, quanto e desde quando.
export function agruparInadimplentes(lista = []) {
  const grupos = new Map();
  for (const m of Array.isArray(lista) ? lista : []) {
    const chave = m.alunoId ?? m.alunoNome;
    if (!grupos.has(chave)) {
      grupos.set(chave, {
        alunoId: m.alunoId ?? null, alunoNome: m.alunoNome || 'Aluno',
        telefoneResponsavel: m.telefoneResponsavel || null, itens: [],
        total: 0, vencimentoMaisAntigo: null, maiorAtrasoDias: 0, ultimoLembreteEm: null,
      });
    }
    const g = grupos.get(chave);
    g.itens.push(m);
    g.total = Math.round((g.total + Number(m.valor || 0)) * 100) / 100;
    if (!g.vencimentoMaisAntigo || String(m.vencimento) < g.vencimentoMaisAntigo) g.vencimentoMaisAntigo = m.vencimento;
    g.maiorAtrasoDias = Math.max(g.maiorAtrasoDias, Number(m.diasAtraso || 0));
    if (m.ultimoLembreteEm && (!g.ultimoLembreteEm || m.ultimoLembreteEm > g.ultimoLembreteEm)) g.ultimoLembreteEm = m.ultimoLembreteEm;
    if (!g.telefoneResponsavel && m.telefoneResponsavel) g.telefoneResponsavel = m.telefoneResponsavel;
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, itens: [...g.itens].sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))) }))
    .sort((a, b) => b.maiorAtrasoDias - a.maiorAtrasoDias || b.total - a.total);
}

// Texto pronto para colar no WhatsApp da família (a secretaria revisa antes de enviar).
export function textoLembreteCobranca({ alunoNome, itens = [], total }) {
  const primeiroNome = String(alunoNome || '').split(' ')[0] || 'aluno(a)';
  const linhas = itens.map((m) => `• ${String(m.competenciaMes).padStart(2, '0')}/${m.competenciaAno}: ${formatarMoeda(m.valor)} (venceu em ${formatarData(m.vencimento)})`);
  return [
    `Olá! Aqui é da secretaria do Pequenos Discípulos.`,
    `Passando para lembrar da mensalidade de ${primeiroNome} que está em aberto:`,
    ...linhas,
    `Total em aberto: ${formatarMoeda(total)}.`,
    `Você pode pagar por Pix, transferência ou dinheiro na secretaria. Se já pagou, desconsidere e nos envie o comprovante, por favor. Obrigado!`,
  ].join('\n');
}

// Nota em texto pt-BR: "8,5" → 8.5. Retorna null quando vazio ou inválido.
export function parseNota(texto) {
  const limpo = String(texto ?? '').trim().replace(',', '.');
  if (limpo === '') return null;
  const n = Number(limpo);
  return Number.isNaN(n) ? null : n;
}

export function formatarNota(valor) {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return '—';
  return (Math.round(Number(valor) * 10) / 10).toFixed(1).replace('.', ',');
}

export function frequenciaPercentual(presencas, faltas) {
  const total = Number(presencas || 0) + Number(faltas || 0);
  if (!total) return null;
  return Math.round((Number(presencas || 0) / total) * 1000) / 10;
}

export function emailValido(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
}

export function telefoneValido(telefone) {
  const d = String(telefone || '').replace(/\D/g, '');
  return d.length === 10 || d.length === 11;
}

// Validação do cadastro de aluno com mensagens por campo, em português claro.
// Retorna {} quando válido. `hojeIso` permite fixar a data nos testes.
export function validarAlunoForm(form = {}, hojeIso = dataLocalIso()) {
  const erros = {};
  const nome = String(form.nome || '').trim();
  if (nome.split(/\s+/).filter(Boolean).length < 2) erros.nome = 'Escreva o nome completo da criança (nome e sobrenome).';
  if (!cpfValido(form.cpf)) erros.cpf = 'Confira o CPF: são 11 números e algum dígito parece errado.';
  if (!emailValido(form.email)) erros.email = 'Confira o e-mail do responsável: falta o @ ou o final (ex.: familia@email.com).';
  if (String(form.telefone || '').trim() && !telefoneValido(form.telefone)) erros.telefone = 'Confira o telefone: DDD + número, com 10 ou 11 dígitos.';
  const nasc = String(form.dataNascimento || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nasc)) erros.dataNascimento = 'Informe a data de nascimento da criança.';
  else if (nasc > hojeIso) erros.dataNascimento = 'A data de nascimento não pode ser no futuro.';
  else {
    const idadeAnos = Math.floor((diasEntreIso(nasc, hojeIso) || 0) / 365.25);
    if (idadeAnos > 30) erros.dataNascimento = 'Confira o ano de nascimento: a idade ficou acima de 30 anos.';
  }
  return erros;
}

// Prévia da primeira mensalidade de uma matrícula nova.
export function primeiraMensalidadePreview({ valorMensalidade, diaVencimento }, hojeIso = dataLocalIso()) {
  const dia = Math.min(28, Math.max(1, Number(diaVencimento) || 10));
  const [ano, mes, diaHoje] = hojeIso.split('-').map(Number);
  const comp = dia >= diaHoje ? { ano, mes } : (mes === 12 ? { ano: ano + 1, mes: 1 } : { ano, mes: mes + 1 });
  return {
    valor: Number(valorMensalidade || 0),
    competenciaAno: comp.ano, competenciaMes: comp.mes,
    vencimento: `${comp.ano}-${String(comp.mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`,
  };
}
