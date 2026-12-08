import { describe, it, expect } from 'vitest';
import {
  formatarMoeda, formatarData, formatarDataHora, dataLocalIso, mascaraCpf, mascaraTelefone, cpfValido, mediaPonderada, situacaoNota,
  destinoPorPapel, formatarPercentual, percentualProgresso, gradeCalendario, intervaloDoMes,
  serieEvolucao, escalaBarras, rotuloMes,
} from './util.js';

describe('formatarMoeda', () => {
  it('formata em reais', () => { expect(formatarMoeda(180)).toContain('180'); });
  it('zero vira R$ 0,00', () => { expect(formatarMoeda(0)).toContain('0,00'); });
  it('nulo não quebra', () => { expect(formatarMoeda(null)).toContain('0'); });
});

describe('formatarData', () => {
  it('converte ISO para dd/mm/aaaa', () => { expect(formatarData('2026-03-10')).toBe('10/03/2026'); });
  it('vazio vira travessão', () => { expect(formatarData('')).toBe('—'); });
});

describe('formatarDataHora (fuso horário)', () => {
  const SP = 'America/Sao_Paulo';

  it('converte o instante UTC para o horário de Brasília', () => {
    // Regressão: o mural mostrava 19:23 (UTC) em vez de 16:23 (Brasília).
    expect(formatarDataHora('2026-12-08T19:23:00Z', SP)).toBe('08/12/2026 às 16:23');
  });

  it('trata ISO sem fuso como UTC (serialização do SQLite)', () => {
    expect(formatarDataHora('2026-12-08T19:23:00', SP)).toBe('08/12/2026 às 16:23');
  });

  it('respeita a virada do dia no fuso local', () => {
    expect(formatarDataHora('2026-12-09T02:30:00Z', SP)).toBe('08/12/2026 às 23:30');
  });

  it('aceita deslocamento explícito', () => {
    expect(formatarDataHora('2026-12-08T19:23:00+00:00', SP)).toBe('08/12/2026 às 16:23');
  });

  it('data sem hora cai para a data simples', () => {
    expect(formatarDataHora('2026-03-10', SP)).toBe('10/03/2026');
  });

  it('vazio vira travessão', () => {
    expect(formatarDataHora('', SP)).toBe('—');
    expect(formatarDataHora(null, SP)).toBe('—');
  });
});

describe('dataLocalIso', () => {
  it('usa os componentes locais da data, sem virar o dia em UTC', () => {
    expect(dataLocalIso(new Date(2026, 11, 8, 23, 30))).toBe('2026-12-08');
    expect(dataLocalIso(new Date(2026, 0, 5, 0, 5))).toBe('2026-01-05');
  });
});

describe('mascaraCpf', () => {
  it('aplica máscara completa', () => { expect(mascaraCpf('52998224725')).toBe('529.982.247-25'); });
  it('parcial não quebra', () => { expect(mascaraCpf('529')).toBe('529'); });
  it('ignora letras', () => { expect(mascaraCpf('abc')).toBe(''); });
});

describe('mascaraTelefone', () => {
  it('celular com 11 dígitos', () => { expect(mascaraTelefone('11987654321')).toBe('(11) 98765-4321'); });
  it('fixo com 10 dígitos', () => { expect(mascaraTelefone('1133334444')).toBe('(11) 3333-4444'); });
});

describe('cpfValido', () => {
  it.each([['52998224725', true], ['529.982.247-25', true], ['11111111111', false], ['52998224726', false], ['123', false], ['', false]])(
    'cpf %s -> %s', (cpf, esperado) => { expect(cpfValido(cpf)).toBe(esperado); });
});

describe('mediaPonderada', () => {
  it('prova 60% e trabalho 40%', () => {
    expect(mediaPonderada([{ tipo: 'Prova', valor: 8 }, { tipo: 'Trabalho', valor: 10 }])).toBe(8.8);
  });
  it('só provas usa média simples', () => {
    expect(mediaPonderada([{ tipo: 'Prova', valor: 6 }, { tipo: 'Prova', valor: 8 }])).toBe(7);
  });
  it('sem notas retorna null', () => { expect(mediaPonderada([])).toBeNull(); });
  it('várias provas e um trabalho', () => {
    expect(mediaPonderada([{ tipo: 'Prova', valor: 6 }, { tipo: 'Prova', valor: 8 }, { tipo: 'Trabalho', valor: 10 }])).toBe(8.2);
  });
});

describe('situacaoNota', () => {
  it.each([[9, 'Aprovado'], [7, 'Aprovado'], [6, 'Recuperação'], [5, 'Recuperação'], [4, 'Reprovado'], [null, 'Sem notas']])(
    'média %s -> %s', (media, esperado) => { expect(situacaoNota(media)).toBe(esperado); });
});

describe('destinoPorPapel', () => {
  it.each([['Admin', '/admin'], ['Professor', '/professor'], ['Aluno', '/aluno'], [undefined, '/aluno']])(
    '%s -> %s', (papel, esperado) => { expect(destinoPorPapel(papel)).toBe(esperado); });
});

describe('formatarPercentual e percentualProgresso', () => {
  it('fração vira percentual', () => { expect(formatarPercentual(0.85)).toBe('85%'); });
  it('percentual pronto é mantido', () => { expect(formatarPercentual(92.5)).toBe('92,5%'); });
  it('nulo vira travessão', () => { expect(formatarPercentual(null)).toBe('—'); });
  it('progresso calcula e limita entre 0 e 100', () => {
    expect(percentualProgresso(3, 4)).toBe(75);
    expect(percentualProgresso(9, 4)).toBe(100);
    expect(percentualProgresso(1, 0)).toBe(0);
  });
});

describe('gradeCalendario', () => {
  it('monta semanas de 7 dias com todos os dias do mês', () => {
    const grade = gradeCalendario(2026, 2, []);
    const dias = grade.semanas.flat().filter(Boolean).map((c) => c.dia);
    expect(dias).toHaveLength(28); // fevereiro de 2026
    expect(dias[0]).toBe(1);
    expect(dias[27]).toBe(28);
    grade.semanas.forEach((semana) => expect(semana).toHaveLength(7));
  });

  it('o dia 1 cai no dia da semana certo', () => {
    const grade = gradeCalendario(2026, 3, []);
    const diaSemanaEsperado = new Date(Date.UTC(2026, 2, 1)).getUTCDay();
    const primeiraSemana = grade.semanas[0];
    expect(primeiraSemana[diaSemanaEsperado].dia).toBe(1);
    expect(primeiraSemana.slice(0, diaSemanaEsperado).every((c) => c === null)).toBe(true);
  });

  it('marca os eventos no dia certo e ignora outros meses', () => {
    const eventos = [
      { id: 1, titulo: 'Cultinho', data: '2026-03-15' },
      { id: 2, titulo: 'Apresentação', data: '2026-03-15T19:00:00' },
      { id: 3, titulo: 'Outro mês', data: '2026-04-01' },
    ];
    const grade = gradeCalendario(2026, 3, eventos);
    const dia15 = grade.semanas.flat().find((c) => c && c.dia === 15);
    expect(dia15.data).toBe('2026-03-15');
    expect(dia15.eventos.map((e) => e.id)).toEqual([1, 2]);
    const dia16 = grade.semanas.flat().find((c) => c && c.dia === 16);
    expect(dia16.eventos).toEqual([]);
  });

  it('intervaloDoMes cobre o mês inteiro', () => {
    expect(intervaloDoMes(2026, 2)).toEqual({ de: '2026-02-01', ate: '2026-02-28' });
    expect(intervaloDoMes(2024, 2).ate).toBe('2024-02-29'); // ano bissexto
  });
});

describe('serieEvolucao', () => {
  const evolucao = [{
    disciplinaId: 1, disciplina: 'Histórias da Bíblia',
    pontos: [
      { ano: 2026, mes: 3, media: 10 },
      { ano: 2026, mes: 1, media: 0 },
      { ano: 2026, mes: 2, media: 5 },
    ],
  }];

  it('ordena os meses e mapeia média 0–10 para o eixo Y invertido', () => {
    const g = serieEvolucao(evolucao, { largura: 560, altura: 220, margem: 32 });
    expect(g.meses.map((m) => m.rotulo)).toEqual(['jan/26', 'fev/26', 'mar/26']);
    const pontos = g.series[0].pontos;
    expect(pontos.map((p) => p.media)).toEqual([0, 5, 10]);
    expect(pontos[0].y).toBe(220 - 32); // média 0 na base
    expect(pontos[2].y).toBe(32); // média 10 no topo
    expect(pontos[1].y).toBe((pontos[0].y + pontos[2].y) / 2);
    expect(pontos[0].x).toBeLessThan(pontos[1].x);
    expect(pontos[1].x).toBeLessThan(pontos[2].x);
  });

  it('gera a linha SVG a partir dos pontos', () => {
    const g = serieEvolucao(evolucao);
    expect(g.series[0].linha.split(' ')).toHaveLength(3);
    expect(g.series[0].linha).toContain(`${g.series[0].pontos[0].x},${g.series[0].pontos[0].y}`);
  });

  it('evolução vazia não quebra', () => {
    const g = serieEvolucao([]);
    expect(g.meses).toEqual([]);
    expect(g.series).toEqual([]);
  });

  it('rotuloMes abrevia em pt-BR', () => {
    expect(rotuloMes(2026, 1)).toBe('jan/26');
    expect(rotuloMes(2026, 12)).toBe('dez/26');
  });
});

describe('escalaBarras', () => {
  it('maior valor atinge a altura máxima e os demais são proporcionais', () => {
    expect(escalaBarras([100, 50, 0], 160)).toEqual([160, 80, 0]);
  });
  it('tudo zero não divide por zero', () => {
    expect(escalaBarras([0, 0], 160)).toEqual([0, 0]);
  });
});
