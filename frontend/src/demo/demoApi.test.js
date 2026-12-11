import { describe, it, expect, beforeEach, vi } from 'vitest';
import { apiDemo, gerarCsvDemo, reiniciarDemo } from './demoApi.js';
import { api } from '../api.js';
import { urlPublica } from '../util.js';

const HOJE = new Date(2026, 11, 8); // 08/12/2026, data fixa para o seed

const post = (caminho, corpo, token) => apiDemo(caminho, { method: 'POST', body: JSON.stringify(corpo) }, token);
const put = (caminho, corpo, token) => apiDemo(caminho, { method: 'PUT', body: JSON.stringify(corpo) }, token);
const patch = (caminho, corpo, token) => apiDemo(caminho, { method: 'PATCH', body: JSON.stringify(corpo) }, token);
const del = (caminho, token) => apiDemo(caminho, { method: 'DELETE' }, token);
const get = (caminho, token) => apiDemo(caminho, {}, token);

async function loginFamilia() {
  const r = await post('/api/auth/login', { email: 'maria@teologia.local', senha: 'aluno123' });
  return r.token;
}
async function loginProfessor() {
  const r = await post('/api/auth/login', { email: 'professor@teologia.local', senha: 'prof123' });
  return r.token;
}
async function loginAdmin() {
  const r = await post('/api/auth/login', { email: 'admin@teologia.local', senha: 'admin123' });
  await post('/api/auth/2fa/configurar', { desafioToken: r.desafioToken, codigo: '000000' });
  const ativado = await post('/api/auth/2fa/ativar', { desafioToken: r.desafioToken, codigo: '123456' });
  return ativado.token;
}

describe('demoApi — autenticação', () => {
  beforeEach(() => reiniciarDemo(HOJE));

  it('família entra direto, sem 2FA', async () => {
    const r = await post('/api/auth/login', { email: 'maria@teologia.local', senha: 'aluno123' });
    expect(r.token).toBeTruthy();
    expect(r.papel).toBe('Aluno');
    expect(r.requer2fa).toBeUndefined();
    expect(r.requerConfigurar2fa).toBeUndefined();
  });

  it('professor entra direto, sem 2FA', async () => {
    const r = await post('/api/auth/login', { email: 'professor@teologia.local', senha: 'prof123' });
    expect(r.papel).toBe('Professor');
    expect(r.token).toBeTruthy();
  });

  it('senha errada é recusada', async () => {
    await expect(post('/api/auth/login', { email: 'maria@teologia.local', senha: 'errada' }))
      .rejects.toThrow('E-mail ou senha inválidos.');
  });

  it('admin passa pela configuração do 2FA demo no primeiro acesso', async () => {
    const r = await post('/api/auth/login', { email: 'admin@teologia.local', senha: 'admin123' });
    expect(r.requerConfigurar2fa).toBe(true);
    expect(r.token).toBeUndefined();

    const cfg = await post('/api/auth/2fa/configurar', { desafioToken: r.desafioToken, codigo: '000000' });
    expect(cfg.segredoManual).toBe('DEMOTESTEDEMO2FA');
    expect(cfg.otpauthUrl).toContain('otpauth://totp/');

    await expect(post('/api/auth/2fa/ativar', { desafioToken: r.desafioToken, codigo: '123' }))
      .rejects.toThrow(/qualquer código de 6 dígitos/);

    const ativado = await post('/api/auth/2fa/ativar', { desafioToken: r.desafioToken, codigo: '123456' });
    expect(ativado.papel).toBe('Admin');
    expect(ativado.token).toBeTruthy();
  });

  it('admin com 2FA ativo verifica com qualquer código de 6 dígitos', async () => {
    await loginAdmin();
    const r = await post('/api/auth/login', { email: 'admin@teologia.local', senha: 'admin123' });
    expect(r.requer2fa).toBe(true);
    await expect(post('/api/auth/2fa/verificar', { desafioToken: r.desafioToken, codigo: '12' }))
      .rejects.toThrow(/6 dígitos/);
    const ok = await post('/api/auth/2fa/verificar', { desafioToken: r.desafioToken, codigo: '654321' });
    expect(ok.papel).toBe('Admin');
  });

  it('/api/auth/eu devolve o usuário do token e recusa sem token', async () => {
    const token = await loginFamilia();
    const eu = await get('/api/auth/eu', token);
    expect(eu).toMatchObject({ nome: 'Maria Clara Santos', papel: 'Aluno', alunoId: 1 });
    await expect(get('/api/auth/eu', null)).rejects.toThrow(/login novamente/);
  });

  it('registro de nova família cria conta que entra direto', async () => {
    const r = await post('/api/auth/registro-aluno', {
      nome: 'Enzo Gabriel Silva', cpf: '52998224725', email: 'enzo@exemplo.com',
      telefone: '11999998888', dataNascimento: '2018-04-02', senha: 'senha12345',
    }).catch((e) => e);
    // CPF da Maria já existe no seed: precisa recusar
    expect(r.message).toMatch(/CPF/);

    const ok = await post('/api/auth/registro-aluno', {
      nome: 'Enzo Gabriel Silva', cpf: '11144477735', email: 'enzo@exemplo.com',
      telefone: '11999998888', dataNascimento: '2018-04-02', senha: 'senha12345',
    });
    expect(ok.papel).toBe('Aluno');
    const inicio = await get('/api/aluno/inicio', ok.token);
    expect(inicio.versiculoSemana.referencia).toBeTruthy();
    expect(inicio.conquistas).toHaveLength(4);
    expect(inicio.conquistas.every((c) => !c.conquistada)).toBe(true);
    expect(inicio.evolucao).toEqual([]);
    expect(inicio.proximosEventos.length).toBeGreaterThan(0); // eventos gerais visíveis
  });
});

describe('demoApi — família', () => {
  beforeEach(() => reiniciarDemo(HOJE));

  it('início traz versículo, medalhas, evolução, eventos e avisos coerentes', async () => {
    const token = await loginFamilia();
    const inicio = await get('/api/aluno/inicio', token);

    expect(inicio.versiculoSemana.texto).toBeTruthy();
    expect(inicio.versiculoSemana.devocional).toBeTruthy();
    expect(inicio.versiculoSemana.semana).toBeGreaterThanOrEqual(1);

    const porCodigo = Object.fromEntries(inicio.conquistas.map((c) => [c.codigo, c]));
    expect(porCodigo['primeiros-passos'].conquistada).toBe(true);
    expect(porCodigo['presenca-fiel'].conquistada).toBe(true);
    expect(porCodigo.crescendo.conquistada).toBe(true);
    expect(porCodigo['estrela-nas-notas'].conquistada).toBe(false);
    expect(porCodigo['estrela-nas-notas'].progresso).toBe(8.5);
    expect(porCodigo['estrela-nas-notas'].meta).toBe(9);

    const at = inicio.evolucao.find((e) => e.disciplina.includes('Antigo Testamento'));
    expect(at.pontos.map((p) => p.media)).toEqual([6.2, 7.7, 9.7]);

    expect(inicio.proximosEventos).toHaveLength(3);
    expect(inicio.avisosRecentes.map((a) => a.id)).toEqual([2, 1, 3]); // sem avisos das Turmas B/C
  });

  it('boletim calcula média ponderada e frequência', async () => {
    const token = await loginFamilia();
    const boletim = await get('/api/aluno/boletim', token);
    const at = boletim.find((d) => d.disciplina.includes('Antigo Testamento'));
    expect(at.media).toBe(7.87);
    expect(at.presencas).toBe(6);
    expect(at.faltas).toBe(0);
    expect(at.notas).toHaveLength(6);
  });

  it('mensalidades da família e documento de cobrança', async () => {
    const token = await loginFamilia();
    const lista = await get('/api/aluno/mensalidades', token);
    expect(lista).toHaveLength(6);
    expect(lista[0]).toMatchObject({ competenciaMes: 12, competenciaAno: 2026, status: 'Pendente' });

    const html = await get(`/api/aluno/mensalidades/${lista[0].id}/boleto`, token);
    expect(html).toContain('Maria Clara Santos');
    expect(html).toContain('Documento de cobrança');
    expect(html).toContain('Demonstração');

    const tokenJoao = (await post('/api/auth/login', { email: 'joao@teologia.local', senha: 'aluno123' })).token;
    await expect(get(`/api/aluno/mensalidades/${lista[0].id}/boleto`, tokenJoao))
      .rejects.toThrow('Mensalidade não encontrada.');
  });

  it('materiais incluem os 3 PDFs e respeitam a turma da criança', async () => {
    const token = await loginFamilia();
    const materiais = await get('/api/materiais', token);
    const urls = materiais.map((m) => m.url);
    expect(urls).toContain('/materiais/colorir-arca-de-noe.pdf');
    expect(urls).toContain('/materiais/ligue-os-animais.pdf');
    expect(urls).toContain('/materiais/versiculo-para-memorizar.pdf');
    expect(materiais.some((m) => m.turmaId === 3)).toBe(false);
  });

  it('calendário filtra eventos por período e visibilidade', async () => {
    const token = await loginFamilia();
    const eventos = await get('/api/eventos?de=2026-12-01&ate=2026-12-31', token);
    const titulos = eventos.map((e) => e.titulo);
    expect(titulos).toContain('Cultinho das crianças');
    expect(titulos).toContain('Reunião de pais da Turma A');
    expect(titulos).not.toContain('Oficina de histórias da Turma B');
  });

  it('perfil devolve os dados da criança', async () => {
    const token = await loginFamilia();
    const perfil = await get('/api/aluno/perfil', token);
    expect(perfil).toMatchObject({ nome: 'Maria Clara Santos', email: 'maria@teologia.local' });
  });
});

describe('demoApi — professor', () => {
  beforeEach(() => reiniciarDemo(HOJE));

  it('vê apenas as próprias turmas e disciplinas', async () => {
    const token = await loginProfessor();
    const turmas = await get('/api/turmas', token);
    expect(turmas.map((t) => t.nome)).toEqual(['Turma A — Noite', 'Turma B — Sábado']);
    const disciplinas = await get('/api/disciplinas', token);
    expect(disciplinas.map((d) => d.nome)).not.toContain('Histórias do Novo Testamento');
    await expect(get('/api/turmas/3/resumo', token)).rejects.toThrow(/permissão/);
  });

  it('chamada: pré-preenche registros existentes e salva com upsert', async () => {
    const token = await loginProfessor();
    const existentes = await get('/api/frequencias?disciplinaId=1&data=2026-11-05', token);
    expect(existentes.find((f) => f.alunoId === 1).presente).toBe(true);
    expect(existentes.find((f) => f.alunoId === 2).presente).toBe(false);

    const alunos = await get('/api/turmas/1/alunos', token);
    const itens = alunos.map((a) => ({ alunoId: a.id, presente: a.id !== 2 }));
    await post('/api/frequencias', { disciplinaId: 1, data: '2026-12-08', itens }, token);
    const salvas = await get('/api/frequencias?disciplinaId=1&data=2026-12-08', token);
    expect(salvas).toHaveLength(4);
    expect(salvas.find((f) => f.alunoId === 2).presente).toBe(false);

    // Salvar de novo atualiza (upsert), sem duplicar
    await post('/api/frequencias', { disciplinaId: 1, data: '2026-12-08', itens: itens.map((i) => ({ ...i, presente: true })) }, token);
    const atualizadas = await get('/api/frequencias?disciplinaId=1&data=2026-12-08', token);
    expect(atualizadas).toHaveLength(4);
    expect(atualizadas.every((f) => f.presente)).toBe(true);
  });

  it('notas em lote lança válidas e reporta inválidas', async () => {
    const token = await loginProfessor();
    const r = await post('/api/notas/lote', {
      disciplinaId: 1, tipo: 'Prova', data: '2026-12-08',
      itens: [
        { alunoId: 1, valor: 9.5 },
        { alunoId: 2, valor: 11 },
        { alunoId: 5, valor: 8 }, // Sofia é da Turma B
      ],
    }, token);
    expect(r.lancadas).toBe(1);
    expect(r.erros).toHaveLength(2);

    const tokenMaria = await loginFamilia();
    const boletim = await get('/api/aluno/boletim', tokenMaria);
    const at = boletim.find((d) => d.disciplinaId === 1);
    expect(at.notas).toHaveLength(7);
  });

  it('publica aviso só nas próprias turmas e apaga só os próprios', async () => {
    const token = await loginProfessor();
    const criado = await post('/api/avisos', { titulo: 'Aula de sábado', texto: 'Não esqueçam o caderno!', turmaId: 1 }, token);
    expect(criado.autorNome).toBe('Pr. Daniel Souza');

    await expect(post('/api/avisos', { titulo: 'Geral', texto: 'x', turmaId: null }, token))
      .rejects.toThrow(/só pode publicar avisos nas suas turmas/);
    await expect(post('/api/avisos', { titulo: 'Turma C', texto: 'x', turmaId: 3 }, token))
      .rejects.toThrow(/só pode publicar avisos nas suas turmas/);

    await expect(del('/api/avisos/1', token)).rejects.toThrow(/só pode apagar os próprios avisos/);
    await del(`/api/avisos/${criado.id}`, token);
    const avisos = await get('/api/avisos', token);
    expect(avisos.some((a) => a.id === criado.id)).toBe(false);
  });

  it('resumo da turma sinaliza média baixa e faltas', async () => {
    const token = await loginProfessor();
    const resumo = await get('/api/turmas/1/resumo', token);
    expect(resumo.totalAlunos).toBe(4);
    expect(resumo.mediaGeral).toBeGreaterThan(0);
    expect(resumo.frequenciaMedia).toBeGreaterThan(0);
    const joao = resumo.atencao.find((a) => a.nome === 'João Pedro Almeida');
    expect(joao).toBeTruthy();
    expect(joao.motivo).toMatch(/Média 5,5 abaixo de 6/);
    expect(joao.motivo).toMatch(/Faltas em/);
  });
});

describe('demoApi — secretaria (admin)', () => {
  beforeEach(() => reiniciarDemo(HOJE));

  it('dashboard e gráficos são calculados dos dados', async () => {
    const token = await loginAdmin();
    const dash = await get('/api/dashboard', token);
    expect(dash).toMatchObject({
      alunosAtivos: 9, totalTurmas: 3, mensalidadesVencidas: 3,
      valorVencido: 560, recebidoMes: 180, aReceberMes: 1480,
    });
    const graficos = await get('/api/dashboard/graficos', token);
    expect(graficos.meses).toHaveLength(6);
    expect(graficos.meses.at(-1)).toMatchObject({ ano: 2026, mes: 12, recebido: 180, aReceber: 1480 });
    expect(graficos.alunosPorTurma).toContainEqual({ turmaNome: 'Turma A — Noite', alunos: 4 });
    expect(graficos.inadimplencia).toEqual({ quantidade: 3, valor: 560 });
  });

  it('inadimplentes trazem dias de atraso', async () => {
    const token = await loginAdmin();
    const lista = await get('/api/mensalidades/inadimplentes', token);
    expect(lista).toHaveLength(3);
    expect(lista.every((m) => m.diasAtraso > 0)).toBe(true);
    expect(lista.map((m) => m.alunoNome)).toContain('João Pedro Almeida');
  });

  it('cadastra aluno, recusa CPF duplicado e matrícula duplicada', async () => {
    const token = await loginAdmin();
    await expect(post('/api/alunos', {
      nome: 'Cópia', cpf: '52998224725', email: 'copia@exemplo.com', telefone: '', dataNascimento: '2017-01-01',
    }, token)).rejects.toThrow(/CPF/);

    const aluno = await post('/api/alunos', {
      nome: 'Lívia Martins', cpf: '11144477735', email: 'livia@exemplo.com', telefone: '11988887777', dataNascimento: '2017-08-19',
    }, token);
    const lista = await get('/api/alunos?tamanho=100', token);
    expect(lista.itens.some((a) => a.id === aluno.id)).toBe(true);

    const matricula = await post('/api/matriculas', { alunoId: aluno.id, turmaId: 2, diaVencimento: 10 }, token);
    expect(matricula.status).toBe('Ativa');
    await expect(post('/api/matriculas', { alunoId: aluno.id, turmaId: 2, diaVencimento: 10 }, token))
      .rejects.toThrow(/matrícula ativa/);

    const status = await patch(`/api/matriculas/${matricula.id}/status`, { status: 'Trancada' }, token);
    expect(status.status).toBe('Trancada');
  });

  it('cria curso, turma e disciplina', async () => {
    const token = await loginAdmin();
    const curso = await post('/api/cursos', { nome: 'Música e louvor', descricao: '', cargaHoraria: 120, valorMensalidade: 150 }, token);
    const turma = await post('/api/turmas', { nome: 'Turma D — Tarde', periodo: '2026.2', cursoId: curso.id, professorId: 1 }, token);
    expect(turma.cursoNome).toBe('Música e louvor');
    const disciplina = await post('/api/disciplinas', { nome: 'Canto coral', turmaId: turma.id }, token);
    expect(disciplina.turmaNome).toBe('Turma D — Tarde');
  });

  it('gera mensalidades de forma idempotente e registra pagamento', async () => {
    const token = await loginAdmin();
    const gerar = { matriculaId: 1, anoInicio: 2027, mesInicio: 1, quantidade: 2 };
    expect(await post('/api/mensalidades/gerar', gerar, token)).toEqual({ criadas: 2, existentes: 0 });
    expect(await post('/api/mensalidades/gerar', gerar, token)).toEqual({ criadas: 0, existentes: 2 });

    const lista = await get('/api/mensalidades?tamanho=100', token);
    const pendenteMaria = lista.itens.find((m) => m.alunoNome === 'Maria Clara Santos' && m.competenciaMes === 12 && m.competenciaAno === 2026);
    const pago = await post(`/api/mensalidades/${pendenteMaria.id}/registrar-pagamento`, { forma: 'Pix', dataPagamento: '2026-12-08', observacao: 'Baixa manual pela secretaria' }, token);
    expect(pago.status).toBe('Paga');
    await expect(post(`/api/mensalidades/${pendenteMaria.id}/registrar-pagamento`, { forma: 'Pix', dataPagamento: '2026-12-08' }, token))
      .rejects.toThrow(/já está paga/);

    const dash = await get('/api/dashboard', token);
    expect(dash.recebidoMes).toBe(360);
  });

  it('eventos e materiais: criar, editar e excluir', async () => {
    const token = await loginAdmin();
    const evento = await post('/api/eventos', {
      titulo: 'Festa de encerramento', descricao: 'Celebração do período.', data: '2026-12-20',
      hora: '18:00', local: 'Auditório', tipo: 'Apresentacao', turmaId: null,
    }, token);
    const editado = await put(`/api/eventos/${evento.id}`, {
      titulo: 'Festa de encerramento do período', descricao: 'Celebração.', data: '2026-12-21',
      hora: '18:30', local: 'Auditório', tipo: 'Apresentacao', turmaId: null,
    }, token);
    expect(editado.titulo).toContain('do período');
    await del(`/api/eventos/${evento.id}`, token);
    const eventos = await get('/api/eventos?de=2026-12-01&ate=2026-12-31', token);
    expect(eventos.some((e) => e.id === evento.id)).toBe(false);

    const material = await post('/api/materiais', {
      titulo: 'Desenho da criação', descricao: 'Para colorir.', tipo: 'Pdf',
      url: '/materiais/colorir-arca-de-noe.pdf', turmaId: 2,
    }, token);
    const editadoMat = await put(`/api/materiais/${material.id}`, {
      titulo: 'Desenho da criação (novo)', descricao: 'Para colorir.', tipo: 'Pdf',
      url: '/materiais/colorir-arca-de-noe.pdf', turmaId: 2,
    }, token);
    expect(editadoMat.titulo).toContain('(novo)');
    await del(`/api/materiais/${material.id}`, token);
    const materiais = await get('/api/materiais', token);
    expect(materiais.some((x) => x.id === material.id)).toBe(false);
  });

  it('professor não cria eventos nem acessa o financeiro', async () => {
    const token = await loginProfessor();
    await expect(post('/api/eventos', { titulo: 'X', data: '2026-12-20', tipo: 'Outro', turmaId: null }, token))
      .rejects.toThrow(/permissão/);
    await expect(get('/api/mensalidades', token)).rejects.toThrow(/permissão/);
    await expect(get('/api/dashboard', token)).rejects.toThrow(/permissão/);
  });

  it('exportações CSV pt-BR geradas dos dados mock', async () => {
    const token = await loginAdmin();
    const alunos = gerarCsvDemo('/api/exportacoes/alunos.csv', token);
    expect(alunos.nome).toBe('alunos.csv');
    expect(alunos.conteudo.startsWith('\uFEFFNome;CPF;E-mail;Telefone;Nascimento')).toBe(true);
    expect(alunos.conteudo).toContain('Maria Clara Santos;52998224725;maria@teologia.local');

    const mensalidades = gerarCsvDemo('/api/exportacoes/mensalidades.csv', token);
    expect(mensalidades.conteudo).toContain('Aluno;Turma;Mês;Valor;Vencimento;Status');
    expect(mensalidades.conteudo).toContain('180,00');
    expect(mensalidades.conteudo).toContain('Vencida');

    const notas = gerarCsvDemo('/api/exportacoes/notas.csv', token);
    expect(notas.conteudo).toContain('Maria Clara Santos;Histórias do Antigo Testamento;Turma A — Noite;Prova;9,50');

    const tokenProf = await loginProfessor();
    expect(() => gerarCsvDemo('/api/exportacoes/alunos.csv', tokenProf)).toThrow(/permissão/);
  });
});

describe('integração com api.js', () => {
  beforeEach(() => {
    reiniciarDemo(HOJE);
    localStorage.clear();
  });

  it('com VITE_DEMO_MODE=1, api() responde sem chamar fetch', async () => {
    vi.stubEnv('VITE_DEMO_MODE', '1');
    const fetchMock = vi.fn(() => Promise.reject(new Error('rede não deveria ser chamada')));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const r = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'maria@teologia.local', senha: 'aluno123' }) });
      expect(r.papel).toBe('Aluno');
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it('sem VITE_DEMO_MODE, api() continua usando fetch (API real)', async () => {
    vi.stubEnv('VITE_DEMO_MODE', '');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/json' },
      json: () => Promise.resolve({ ok: true }),
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const r = await api('/api/dashboard');
      expect(r).toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it('urlPublica respeita a base da build', () => {
    expect(urlPublica('/materiais/colorir-arca-de-noe.pdf')).toBe('/materiais/colorir-arca-de-noe.pdf');
    expect(urlPublica('https://exemplo.com/video')).toBe('https://exemplo.com/video');
    vi.stubEnv('BASE_URL', '/pequenos-discipulos/');
    try {
      expect(urlPublica('/materiais/colorir-arca-de-noe.pdf')).toBe('/pequenos-discipulos/materiais/colorir-arca-de-noe.pdf');
      expect(urlPublica('https://exemplo.com/video')).toBe('https://exemplo.com/video');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('demoApi — contratos da revisão sênior', () => {
  beforeEach(() => reiniciarDemo(HOJE));

  it('inadimplentes traz alunoId, telefone do responsável e último lembrete', async () => {
    const token = await loginAdmin();
    const lista = await get('/api/mensalidades/inadimplentes', token);
    expect(lista.length).toBeGreaterThan(0);
    const joao = lista.find((m) => m.alunoNome === 'João Pedro Almeida');
    expect(joao.alunoId).toBe(2);
    expect(joao.telefoneResponsavel).toBe('11987654322');
    expect(joao).toHaveProperty('ultimoLembreteEm', null);
  });

  it('lembrete registra, conta e aparece nos inadimplentes', async () => {
    const token = await loginAdmin();
    const lista = await get('/api/mensalidades/inadimplentes', token);
    const alvo = lista[0];
    const r = await post(`/api/mensalidades/${alvo.id}/lembrete`, { canal: 'WhatsApp' }, token);
    expect(r.totalLembretes).toBe(1);
    expect(r.lembreteEm).toBeTruthy();
    const depois = await get('/api/mensalidades/inadimplentes', token);
    expect(depois.find((m) => m.id === alvo.id).ultimoLembreteEm).toBe(r.lembreteEm);
  });

  it('lembrete em mensalidade paga é recusado', async () => {
    const token = await loginAdmin();
    const pagas = await get('/api/mensalidades?tamanho=100', token);
    const paga = pagas.itens.find((m) => m.status === 'Paga');
    await expect(post(`/api/mensalidades/${paga.id}/lembrete`, { canal: 'WhatsApp' }, token))
      .rejects.toThrow(/já está paga/);
  });

  it('família atualiza e-mail e telefone do perfil', async () => {
    const token = await loginFamilia();
    const atualizado = await put('/api/aluno/perfil', { email: 'nova-familia@exemplo.com', telefone: '11977776666', senhaAtual: 'aluno123' }, token);
    expect(atualizado.email).toBe('nova-familia@exemplo.com');
    expect(atualizado.telefone).toBe('11977776666');
    const perfil = await get('/api/aluno/perfil', token);
    expect(perfil.email).toBe('nova-familia@exemplo.com');
    const relogin = await post('/api/auth/login', { email: 'nova-familia@exemplo.com', senha: 'aluno123' });
    expect(relogin.token).toBeTruthy();
  });

  it('perfil recusa e-mail inválido e e-mail de outra conta', async () => {
    const token = await loginFamilia();
    await expect(put('/api/aluno/perfil', { email: 'invalido', telefone: '', senhaAtual: 'aluno123' }, token)).rejects.toThrow(/e-mail/i);
    await expect(put('/api/aluno/perfil', { email: 'joao@teologia.local', telefone: '', senhaAtual: 'aluno123' }, token)).rejects.toThrow(/já está em uso/);
    await expect(put('/api/aluno/perfil', { email: 'nova-familia@exemplo.com', telefone: '', senhaAtual: 'errada' }, token)).rejects.toThrow(/senha atual não confere/i);
  });

  it('trocar senha exige a atual e a nova vale no login', async () => {
    const token = await loginFamilia();
    await expect(post('/api/auth/trocar-senha', { senhaAtual: 'errada', novaSenha: 'nova-senha-456' }, token)).rejects.toThrow(/não confere/);
    const r = await post('/api/auth/trocar-senha', { senhaAtual: 'aluno123', novaSenha: 'nova-senha-456' }, token);
    expect(r.token).toBeTruthy();
    await expect(post('/api/auth/login', { email: 'maria@teologia.local', senha: 'aluno123' })).rejects.toThrow(/inválidos/);
    const relogin = await post('/api/auth/login', { email: 'maria@teologia.local', senha: 'nova-senha-456' });
    expect(relogin.token).toBeTruthy();
  });

  it('mensalidades da família incluem a forma de pagamento', async () => {
    const token = await loginFamilia();
    const lista = await get('/api/aluno/mensalidades', token);
    const paga = lista.find((m) => m.status === 'Paga');
    expect(paga.formaPagamento).toBeTruthy();
  });

  it('secretaria edita aluno e curso (PUT) e cadastra professor com acesso', async () => {
    const token = await loginAdmin();
    const aluno = await put('/api/alunos/1', { nome: 'Maria Clara Santos', cpf: '52998224725', email: 'maria@teologia.local', telefone: '11911112222', dataNascimento: '2017-05-12' }, token);
    expect(aluno.telefone).toBe('11911112222');
    await expect(put('/api/alunos/1', { nome: 'Maria Clara Santos', cpf: '39053344705', email: 'maria@teologia.local', telefone: '', dataNascimento: '2017-05-12' }, token))
      .rejects.toThrow(/Já existe aluno com este CPF/);
    const curso = await put('/api/cursos/1', { nome: 'Teologia para Crianças', descricao: 'Atualizado', cargaHoraria: 500, valorMensalidade: 190 }, token);
    expect(curso.valorMensalidade).toBe(190);
    const professor = await post('/api/professores', { nome: 'Profa. Nova', email: 'nova@teologia.local', senha: 'senha-nova-123' }, token);
    expect(professor.id).toBeGreaterThan(0);
    const acesso = await post('/api/auth/login', { email: 'nova@teologia.local', senha: 'senha-nova-123' });
    expect(acesso.papel).toBe('Professor');
  });
});
