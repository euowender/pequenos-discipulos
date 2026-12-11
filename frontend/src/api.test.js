import { describe, it, expect, beforeEach, vi } from 'vitest';
import { salvarToken, lerToken, limparToken, baixarCsv, nomeDoArquivoCsv, api, post, assinarEsperaServidor } from './api.js';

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

describe('servidor acordando (cold start)', () => {
  const semDormir = { _dormir: () => Promise.resolve() };
  const respostaAcordando = () => ({
    ok: false,
    status: 503,
    headers: { get: (nome) => (nome.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) },
    text: () => Promise.resolve('<html>acordando</html>'),
    json: () => Promise.reject(new Error('não é json')),
  });
  const respostaJson = (status, dados) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (nome) => (nome.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: () => Promise.resolve(dados),
    text: () => Promise.resolve(JSON.stringify(dados)),
  });

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('login espera o servidor acordar (503 HTML) e entra na tentativa seguinte', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(respostaAcordando())
      .mockResolvedValueOnce(respostaAcordando())
      .mockResolvedValueOnce(respostaJson(200, { token: 'jwt-ok', papel: 'Professor' }));
    vi.stubGlobal('fetch', fetchMock);

    const r = await post('/api/auth/login', { email: 'professor@teologia.local', senha: 'prof123' }, semDormir);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(r.token).toBe('jwt-ok');
    vi.unstubAllGlobals();
  });

  it('avisa a tela enquanto espera e desliga o aviso ao concluir', async () => {
    const estados = [];
    const cancelar = assinarEsperaServidor((aguardando) => estados.push(aguardando));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(respostaAcordando())
      .mockResolvedValueOnce(respostaJson(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await api('/api/turmas', semDormir);
    cancelar();

    expect(estados).toEqual([false, true, false]);
    vi.unstubAllGlobals();
  });

  it('credencial errada (401) não repete e mantém a mensagem do servidor', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respostaJson(401, { erro: 'E-mail ou senha inválidos.' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(post('/api/auth/login', { email: 'a@b.c', senha: 'errada' }, semDormir))
      .rejects.toThrow('E-mail ou senha inválidos.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('falha de rede numa leitura repete e resolve quando o servidor volta', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(respostaJson(200, [{ id: 1 }]));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api('/api/turmas', semDormir)).resolves.toEqual([{ id: 1 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('falha de rede num envio que não é login não repete (não duplica o envio)', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(post('/api/mensalidades/1/registrar-pagamento', { valor: 180 }, semDormir))
      .rejects.toThrow('Failed to fetch');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('se o servidor não acordar no limite, o erro é claro e específico', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respostaAcordando());
    vi.stubGlobal('fetch', fetchMock);

    const promessa = post('/api/auth/login', { email: 'a@b.c', senha: 'x' }, { _dormir: () => Promise.resolve(), _limiteMs: 0 });
    await expect(promessa).rejects.toThrow('O servidor demorou para acordar');
    await expect(promessa).rejects.not.toThrow('carregar o documento');
    vi.unstubAllGlobals();
  });

  it('documento de cobrança em HTML continua sendo entregue como texto', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (nome) => (nome.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) },
      text: () => Promise.resolve('<html>documento</html>'),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(api('/api/mensalidades/1/documento', semDormir)).resolves.toBe('<html>documento</html>');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
