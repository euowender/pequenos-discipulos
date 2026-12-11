import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FinanceiroAdmin, MatriculasAdmin } from './Admin.jsx';
import { TurmasProfessor } from './Professor.jsx';
import { BoletimAluno, MensalidadesAluno, PerfilAluno } from './Aluno.jsx';
import { api, post, put } from '../api.js';

vi.mock('../api.js', () => ({
  api: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  baixarCsv: vi.fn(),
  assinarEsperaServidor: () => () => {},
}));

vi.mock('../AuthContext.jsx', () => ({
  useAuth: () => ({ usuario: { id: 2, nome: 'Pr. Daniel Souza', papel: 'Professor' } }),
}));

const HOJE = new Date();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const diasAtras = (n) => { const d = new Date(HOJE); d.setDate(d.getDate() - n); return iso(d); };
const diasFrente = (n) => { const d = new Date(HOJE); d.setDate(d.getDate() + n); return iso(d); };

function mockApi(rotas) {
  api.mockImplementation((caminho) => {
    for (const [prefixo, resposta] of Object.entries(rotas)) {
      if (caminho.startsWith(prefixo)) {
        return typeof resposta === 'function' ? resposta(caminho) : Promise.resolve(resposta);
      }
    }
    return Promise.reject(new Error(`rota sem mock: ${caminho}`));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.confirm = vi.fn(() => true);
});

describe('FinanceiroAdmin — inadimplência acionável', () => {
  const vencida = {
    id: 11, alunoId: 2, alunoNome: 'João Pedro Almeida', telefoneResponsavel: '11987654322',
    competenciaAno: HOJE.getFullYear(), competenciaMes: HOJE.getMonth() + 1, valor: 180,
    vencimento: diasAtras(10), status: 'Vencida', diasAtraso: 10, ultimoLembreteEm: null,
  };

  function montar() {
    mockApi({
      '/api/mensalidades/inadimplentes': [vencida],
      '/api/mensalidades': { itens: [vencida] },
      '/api/matriculas': { itens: [] },
    });
    return render(<MemoryRouter><FinanceiroAdmin /></MemoryRouter>);
  }

  it('mostra quem deve, quanto, desde quando e o contato', async () => {
    montar();
    expect(await screen.findByText('Quem está em atraso (cobrar agora)')).toBeInTheDocument();
    expect(screen.getAllByText('João Pedro Almeida').length).toBeGreaterThan(0);
    expect(screen.getByText(/WhatsApp do responsável: \(11\) 98765-4322/)).toBeInTheDocument();
    expect(screen.getByText(/em atraso desde/)).toBeInTheDocument();
    expect(screen.getAllByText(/R\$\s?180,00/).length).toBeGreaterThan(0);
  });

  it('copiar lembrete copia o texto e registra o lembrete', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    post.mockResolvedValue({ id: 11, canal: 'WhatsApp', lembreteEm: `${iso(HOJE)}T13:00:00Z`, totalLembretes: 1 });
    montar();
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar lembrete para o WhatsApp' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/mensalidades/11/lembrete', { canal: 'WhatsApp' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/João/));
    expect(await screen.findByText(/copiado e registrado/)).toBeInTheDocument();
  });

  it('registra pagamento com forma escolhida pela secretaria', async () => {
    post.mockResolvedValue({ id: 11, status: 'Paga' });
    montar();
    const botoes = await screen.findAllByRole('button', { name: 'Registrar pagamento' });
    fireEvent.click(botoes[0]);
    fireEvent.change(await screen.findByLabelText('Forma de pagamento'), { target: { value: 'Dinheiro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar pagamento' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(
      '/api/mensalidades/11/registrar-pagamento',
      expect.objectContaining({ forma: 'Dinheiro' }),
    ));
  });

  it('erro de carregamento oferece tentar de novo', async () => {
    api.mockRejectedValue(new Error('sem conexão'));
    render(<MemoryRouter><FinanceiroAdmin /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
});

describe('MatriculasAdmin — matrícula rápida', () => {
  const alunos = [{ id: 1, nome: 'Maria Clara Santos', cpf: '52998224725', email: 'maria@exemplo.com', telefone: '11987654321', dataNascimento: '2017-05-12' }];
  const turmas = [{ id: 1, nome: 'Turma A — Noite', cursoNome: 'Teologia para Crianças', cursoId: 1, professorNome: 'Pr. Daniel Souza', periodo: '2026.2' }];
  const cursos = [{ id: 1, nome: 'Teologia para Crianças', valorMensalidade: 180, cargaHoraria: 480 }];

  function montar(matriculas = []) {
    mockApi({
      '/api/alunos': { itens: alunos },
      '/api/turmas': turmas,
      '/api/cursos': cursos,
      '/api/matriculas': { itens: matriculas },
    });
    return render(<MemoryRouter><MatriculasAdmin /></MemoryRouter>);
  }

  it('mostra a prévia da primeira mensalidade e matricula gerando as mensalidades', async () => {
    post.mockImplementation((caminho) => {
      if (caminho === '/api/matriculas') return Promise.resolve({ id: 50, alunoId: 1, turmaId: 1, status: 'Ativa' });
      if (caminho === '/api/mensalidades/gerar') return Promise.resolve({ criadas: 6, existentes: 0 });
      return Promise.reject(new Error(caminho));
    });
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Maria Clara Santos/ }));
    fireEvent.change(screen.getByLabelText('Turma'), { target: { value: '1' } });
    expect(await screen.findByText(/Mensalidade de/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s?180,00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Matricular' }));
    expect(await screen.findByText(/matriculado\(a\) em/)).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/api/mensalidades/gerar', expect.objectContaining({ matriculaId: 50, quantidade: 6 }));
  });

  it('bloqueia matrícula duplicada ativa na mesma turma', async () => {
    montar([{ id: 9, alunoId: 1, alunoNome: 'Maria Clara Santos', turmaId: 1, turmaNome: 'Turma A — Noite', status: 'Ativa', diaVencimento: 10 }]);
    fireEvent.click(await screen.findByRole('button', { name: /Maria Clara Santos/ }));
    fireEvent.change(screen.getByLabelText('Turma'), { target: { value: '1' } });
    expect(await screen.findByText(/já tem matrícula ativa nesta turma/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Matricular' })).toBeDisabled();
  });

  it('aluno novo: valida campos antes de enviar', async () => {
    montar();
    fireEvent.click(await screen.findByRole('button', { name: /Aluno novo/ }));
    fireEvent.change(screen.getByLabelText('Nome completo da criança'), { target: { value: 'Só Nome' } });
    fireEvent.change(screen.getByLabelText('Turma'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar e matricular' }));
    expect(await screen.findByText(/Confira o CPF/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});

describe('TurmasProfessor — chamada e notas rápidas', () => {
  const alunos = [{ id: 1, nome: 'Maria Clara Santos' }, { id: 2, nome: 'João Pedro Almeida' }];

  function montar() {
    mockApi({
      '/api/turmas/1/alunos': alunos,
      '/api/turmas': [{ id: 1, nome: 'Turma A — Noite', cursoNome: 'Teologia para Crianças', periodo: '2026.2' }],
      '/api/disciplinas': [{ id: 1, nome: 'Histórias do Antigo Testamento', turmaId: 1, turmaNome: 'Turma A — Noite' }],
      '/api/frequencias': [],
      '/api/notas': [],
    });
    return render(<MemoryRouter><TurmasProfessor /></MemoryRouter>);
  }

  it('marcar todos presentes e ajustar a exceção atualiza o contador', async () => {
    montar();
    fireEvent.change(await screen.findByLabelText('Disciplina'), { target: { value: '1' } });
    expect(await screen.findByText(/2 presente\(s\) · 0 falta\(s\)/)).toBeInTheDocument();
    const grupoJoao = screen.getByRole('group', { name: 'Presença de João Pedro Almeida' });
    fireEvent.click(within(grupoJoao).getByRole('button', { name: 'Faltou' }));
    expect(screen.getByText(/1 presente\(s\) · 1 falta\(s\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Marcar todos presentes' }));
    expect(screen.getByText(/2 presente\(s\) · 0 falta\(s\)/)).toBeInTheDocument();
  });

  it('nota com vírgula é aceita e entra na média prévia', async () => {
    post.mockResolvedValue({ lancadas: 1, erros: [] });
    montar();
    fireEvent.change(await screen.findByLabelText('Disciplina'), { target: { value: '1' } });
    fireEvent.change(await screen.findByLabelText('Maria Clara Santos'), { target: { value: '8,5' } });
    expect(await screen.findByText(/média prévia da turma: 8,5/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar todas as notas' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/notas/lote', expect.objectContaining({
      itens: [{ alunoId: 1, valor: 8.5 }],
    })));
  });

  it('nota fora da faixa é marcada no campo', async () => {
    montar();
    fireEvent.change(await screen.findByLabelText('Disciplina'), { target: { value: '1' } });
    fireEvent.change(await screen.findByLabelText('Maria Clara Santos'), { target: { value: '11' } });
    expect(await screen.findByText(/Nota precisa ser de 0 a 10/)).toBeInTheDocument();
  });
});

describe('Família — mensalidades, boletim e perfil', () => {
  it('mensalidades mostram alerta de vencida e vencimento em linguagem clara', async () => {
    mockApi({
      '/api/aluno/mensalidades': [
        { id: 1, competenciaAno: HOJE.getFullYear(), competenciaMes: HOJE.getMonth() + 1, valor: 180, vencimento: diasAtras(3), status: 'Vencida', dataPagamento: null, formaPagamento: null },
        { id: 2, competenciaAno: HOJE.getFullYear(), competenciaMes: HOJE.getMonth() + 1, valor: 180, vencimento: diasFrente(20), status: 'Pendente', dataPagamento: null, formaPagamento: null },
        { id: 3, competenciaAno: HOJE.getFullYear(), competenciaMes: HOJE.getMonth(), valor: 180, vencimento: diasAtras(30), status: 'Paga', dataPagamento: diasAtras(29), formaPagamento: 'Pix' },
      ],
    });
    render(<MemoryRouter><MensalidadesAluno /></MemoryRouter>);
    expect(await screen.findByText(/mensalidade\(s\) vencida\(s\)/)).toBeInTheDocument();
    expect(screen.getByText(/Vencida há 3 dias/)).toBeInTheDocument();
    expect(screen.getByText(/via Pix/)).toBeInTheDocument();
    expect(screen.getByText(/Vence em 20 dias/)).toBeInTheDocument();
  });

  it('boletim mostra média formatada, situação e frequência; erro tem nova tentativa', async () => {
    mockApi({
      '/api/aluno/boletim': [{
        disciplinaId: 1, disciplina: 'Histórias do Antigo Testamento', media: 8.65, presencas: 9, faltas: 1,
        notas: [{ tipo: 'Prova', valor: 8.5, data: diasAtras(5) }, { tipo: 'Trabalho', valor: 9, data: diasAtras(2) }],
      }],
    });
    render(<MemoryRouter><BoletimAluno /></MemoryRouter>);
    expect(await screen.findByText('Histórias do Antigo Testamento')).toBeInTheDocument();
    expect(screen.getAllByText('8,7').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Indo muito bem/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/90%/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/presente em 9 de 10 aulas/).length).toBeGreaterThan(0);
  });

  it('boletim com falha de rede mostra erro com botão de tentar de novo', async () => {
    api.mockRejectedValue(new Error('falha de rede'));
    render(<MemoryRouter><BoletimAluno /></MemoryRouter>);
    expect(await screen.findByText(/Não foi possível carregar o boletim/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('perfil salva novo contato e valida e-mail', async () => {
    mockApi({
      '/api/aluno/perfil': { id: 1, nome: 'Maria Clara Santos', cpf: '52998224725', email: 'maria@exemplo.com', telefone: '11987654321', dataNascimento: '2017-05-12' },
    });
    put.mockResolvedValue({ id: 1, nome: 'Maria Clara Santos', cpf: '52998224725', email: 'novo@exemplo.com', telefone: '11977776666', dataNascimento: '2017-05-12' });
    render(<MemoryRouter><PerfilAluno /></MemoryRouter>);
    const email = await screen.findByLabelText('E-mail do responsável');
    fireEvent.change(email, { target: { value: 'invalido' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar contato' }));
    expect(await screen.findByText(/Confira o e-mail/)).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
    fireEvent.change(email, { target: { value: 'novo@exemplo.com' } });
    fireEvent.change(screen.getByLabelText('Telefone (WhatsApp) do responsável'), { target: { value: '11977776666' } });
    fireEvent.change(screen.getByLabelText(/Sua senha atual/), { target: { value: 'aluno123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar contato' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith('/api/aluno/perfil', { email: 'novo@exemplo.com', telefone: '11977776666', senhaAtual: 'aluno123' }));
    expect(await screen.findByText(/Contato atualizado/)).toBeInTheDocument();
  });
});
