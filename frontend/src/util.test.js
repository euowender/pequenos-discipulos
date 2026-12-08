import { describe, it, expect } from 'vitest';
import { formatarMoeda, formatarData, mascaraCpf, mascaraTelefone, cpfValido, mediaPonderada, situacaoNota } from './util.js';

describe('formatarMoeda', () => {
  it('formata em reais', () => { expect(formatarMoeda(180)).toContain('180'); });
  it('zero vira R$ 0,00', () => { expect(formatarMoeda(0)).toContain('0,00'); });
  it('nulo não quebra', () => { expect(formatarMoeda(null)).toContain('0'); });
});

describe('formatarData', () => {
  it('converte ISO para dd/mm/aaaa', () => { expect(formatarData('2026-03-10')).toBe('10/03/2026'); });
  it('vazio vira travessão', () => { expect(formatarData('')).toBe('—'); });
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
