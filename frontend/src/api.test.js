import { describe, it, expect, beforeEach, vi } from 'vitest';
import { salvarToken, lerToken, limparToken, baixarCsv, nomeDoArquivoCsv } from './api.js';

describe('token de acesso', () => {
  beforeEach(() => localStorage.clear());
  it('salva e lê o token', () => { salvarToken('abc'); expect(lerToken()).toBe('abc'); });
  it('limpa o token', () => { salvarToken('abc'); limparToken(); expect(lerToken()).toBeNull(); });
  it('sem token retorna null', () => { expect(lerToken()).toBeNull(); });
});

describe('nomeDoArquivoCsv', () => {
  it('lê filename simples entre aspas', () => {
    expect(nomeDoArquivoCsv('attachment; filename="alunos.csv"', 'x.csv')).toBe('alunos.csv');
  });
  it('lê filename* codificado em UTF-8', () => {
    expect(nomeDoArquivoCsv("attachment; filename*=UTF-8''mensalidades%202026.csv", 'x.csv')).toBe('mensalidades 2026.csv');
  });
  it('sem cabeçalho usa o nome padrão', () => {
    expect(nomeDoArquivoCsv(null, 'notas.csv')).toBe('notas.csv');
    expect(nomeDoArquivoCsv('attachment', 'notas.csv')).toBe('notas.csv');
  });
});

describe('baixarCsv', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('busca com Authorization, cria o blob e dispara o download com o nome do servidor', async () => {
    salvarToken('token-admin');
    const blob = new Blob(['nome;email'], { type: 'text/csv' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: (nome) => (nome.toLowerCase() === 'content-disposition' ? 'attachment; filename="alunos.csv"' : null) },
      blob: () => Promise.resolve(blob),
    });
    vi.stubGlobal('fetch', fetchMock);
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = vi.fn();
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const nome = await baixarCsv('/api/exportacoes/alunos.csv', 'alunos.csv');

    expect(fetchMock).toHaveBeenCalledWith('/api/exportacoes/alunos.csv', { headers: { Authorization: 'Bearer token-admin' } });
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(clique).toHaveBeenCalled();
    expect(nome).toBe('alunos.csv');
    const link = document.querySelector('a[download="alunos.csv"]');
    expect(link).toBeNull(); // removido após o clique
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
    vi.unstubAllGlobals();
  });

  it('usa o nome padrão quando o servidor não manda Content-Disposition', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      blob: () => Promise.resolve(new Blob(['x'])),
    });
    vi.stubGlobal('fetch', fetchMock);
    URL.createObjectURL = vi.fn(() => 'blob:fake2');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await expect(baixarCsv('/api/exportacoes/notas.csv', 'notas.csv')).resolves.toBe('notas.csv');
    vi.unstubAllGlobals();
  });

  it('propaga o erro do servidor sem baixar nada', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      headers: { get: () => null },
      json: () => Promise.resolve({ erro: 'Sem permissão.' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    URL.createObjectURL = vi.fn();
    await expect(baixarCsv('/api/exportacoes/alunos.csv', 'alunos.csv')).rejects.toThrow('Sem permissão.');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
