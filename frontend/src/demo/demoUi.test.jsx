import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App.jsx';
import { reiniciarDemo } from './demoApi.js';
import { definirDesafio } from '../paginas/Login.jsx';

vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn().mockResolvedValue(undefined) } }));

const HOJE = new Date(2026, 11, 8);

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <App />
    </MemoryRouter>,
  );
}

async function entrarComo(rotuloBotao) {
  fireEvent.click(await screen.findByRole('button', { name: rotuloBotao }));
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('modo demo — telas', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_DEMO_MODE', '1');
    reiniciarDemo(HOJE);
    localStorage.clear();
    definirDesafio(null);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('login mostra banner de demonstração e as contas demo', async () => {
    renderApp();
    expect(await screen.findByText(/Versão de demonstração — dados fictícios/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Família \(Maria Clara\)/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Professor \(Pr\. Daniel\)/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Secretaria \(Admin, com 2FA demo\)/ })).toBeInTheDocument();
    expect(screen.getByText(/maria@teologia\.local · senha aluno123/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Família \(Maria Clara\)/ }));
    expect(screen.getByLabelText('E-mail')).toHaveValue('maria@teologia.local');
    expect(screen.getByLabelText('Senha')).toHaveValue('aluno123');
  });

  it('família navega por início, mural, calendário, materiais, boletim e mensalidades', async () => {
    const escrever = vi.fn();
    window.open = vi.fn(() => ({ document: { write: escrever, close: vi.fn() } }));
    renderApp();
    await entrarComo(/Família \(Maria Clara\)/);

    // Início: versículo, medalhas, evolução, banner
    expect(await screen.findByText('Versículo da semana')).toBeInTheDocument();
    expect(screen.getByText('Presença fiel')).toBeInTheDocument();
    expect(screen.getByText('Estrela nas notas')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Gráfico de evolução das médias por mês' })).toBeInTheDocument();
    expect(screen.getByText(/Versão de demonstração — dados fictícios/)).toBeInTheDocument();

    // Mural
    fireEvent.click(screen.getByRole('link', { name: 'Mural' }));
    expect(await screen.findByText('Mural de avisos')).toBeInTheDocument();
    expect(screen.getByText('Versículo para memorizar em família')).toBeInTheDocument();
    expect(screen.queryByText('Traga a Bíblia e o caderno')).not.toBeInTheDocument(); // aviso da Turma B

    // Calendário
    fireEvent.click(screen.getByRole('link', { name: 'Calendário' }));
    expect(await screen.findByText('Calendário da turma')).toBeInTheDocument();
    expect(screen.getAllByText('Cultinho das crianças').length).toBeGreaterThan(0);

    // Materiais com os 3 PDFs
    fireEvent.click(screen.getByRole('link', { name: 'Materiais' }));
    expect(await screen.findByText('Materiais para a família')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'Baixar / abrir' });
    const hrefs = links.map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/materiais/colorir-arca-de-noe.pdf');
    expect(hrefs).toContain('/materiais/ligue-os-animais.pdf');
    expect(hrefs).toContain('/materiais/versiculo-para-memorizar.pdf');

    // Boletim
    fireEvent.click(screen.getByRole('link', { name: 'Boletim' }));
    expect(await screen.findByText('Boletim da criança')).toBeInTheDocument();
    expect(screen.getAllByText(/Média:/).length).toBeGreaterThan(0);

    // Mensalidades + documento de cobrança gerado no navegador
    fireEvent.click(screen.getByRole('link', { name: 'Mensalidades' }));
    expect(await screen.findByRole('heading', { name: 'Mensalidades' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver documento de cobrança' }));
    await waitFor(() => expect(escrever).toHaveBeenCalled());
    expect(escrever.mock.calls[0][0]).toContain('Maria Clara Santos');
  });

  it('professor faz chamada, lança notas, publica aviso e vê o resumo', async () => {
    renderApp();
    await entrarComo(/Professor \(Pr\. Daniel\)/);

    expect(await screen.findByRole('heading', { name: 'Minhas turmas' })).toBeInTheDocument();
    expect(screen.getAllByText(/Turma A — Noite/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Turma C — Manhã/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Disciplina'), { target: { value: '1' } });
    expect(await screen.findByText('Chamada rápida')).toBeInTheDocument();
    expect(screen.getAllByText('Maria Clara Santos').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Salvar chamada' }));
    expect(await screen.findByText(/Chamada salva:/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Maria Clara Santos'), { target: { value: '9.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar todas as notas' }));
    expect(await screen.findByText(/1 nota\(s\) lançada\(s\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Avisos' }));
    expect(await screen.findByText('Avisos para as famílias')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Turma'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Título do aviso'), { target: { value: 'Recado da aula' } });
    fireEvent.change(screen.getByLabelText('Texto do aviso'), { target: { value: 'Tragam o caderno na próxima aula!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar aviso' }));
    expect(await screen.findByText('Aviso publicado para as famílias da turma.')).toBeInTheDocument();
    expect(await screen.findByText('Recado da aula')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Resumo' }));
    expect(await screen.findByText('Resumo da turma')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Turma'), { target: { value: '1' } });
    expect(await screen.findByText('Crianças que precisam de atenção')).toBeInTheDocument();
    expect(screen.getByText('João Pedro Almeida')).toBeInTheDocument();
    expect(screen.getByText(/Média 5,5 abaixo de 6/)).toBeInTheDocument();
  });

  it('secretaria configura o 2FA demo, vê o painel, exporta CSV e gerencia telas', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:demo');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    window.confirm = vi.fn(() => true);

    renderApp();
    await entrarComo(/Secretaria \(Admin, com 2FA demo\)/);

    // Tela de configuração do 2FA com aviso honesto de demonstração
    expect(await screen.findByText(/Demonstração — código aceito para fins de teste/)).toBeInTheDocument();
    expect(screen.getByLabelText(/QR code de demonstração/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Chave manual de demonstração')).toHaveValue('DEMOTESTEDEMO2FA'));

    fireEvent.change(screen.getByLabelText('Código de 6 dígitos do aplicativo'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ativar e entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/qualquer código de 6 dígitos/);

    fireEvent.change(screen.getByLabelText('Código de 6 dígitos do aplicativo'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ativar e entrar' }));

    // Painel com gráficos e exportações
    expect(await screen.findByText('Alunos ativos')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Gráfico de barras: recebido e a receber/ })).toBeInTheDocument();
    expect(screen.getByText(/Versão de demonstração — dados fictícios/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Exportar alunos (CSV)' }));
    expect(await screen.findByText('Arquivo alunos.csv baixado.')).toBeInTheDocument();
    expect(URL.createObjectURL).toHaveBeenCalled();

    // Alunos
    fireEvent.click(screen.getByRole('link', { name: 'Alunos' }));
    expect(await screen.findByRole('heading', { name: 'Alunos' })).toBeInTheDocument();
    expect(screen.getByText('Maria Clara Santos')).toBeInTheDocument();

    // Financeiro com inadimplentes
    fireEvent.click(screen.getByRole('link', { name: 'Financeiro' }));
    expect(await screen.findByRole('heading', { name: 'Financeiro' })).toBeInTheDocument();
    expect((await screen.findAllByText(/[Vv]encida há/)).length).toBeGreaterThan(0);

    // Eventos: criar e excluir
    fireEvent.click(screen.getByRole('link', { name: 'Eventos' }));
    expect(await screen.findByRole('heading', { name: 'Eventos' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Festa da colheita' } });
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar evento' }));
    expect(await screen.findByText('Evento criado.')).toBeInTheDocument();
    expect(screen.getByText('Festa da colheita')).toBeInTheDocument();

    // Materiais e avisos
    fireEvent.click(screen.getByRole('link', { name: 'Materiais' }));
    expect(await screen.findByText('Materiais cadastrados')).toBeInTheDocument();
    expect(screen.getByText('Colorir: a arca de Noé')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Avisos' }));
    expect(await screen.findByText('Avisos publicados')).toBeInTheDocument();

    // Sair e entrar de novo: agora cai na verificação do 2FA demo
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    await entrarComo(/Secretaria \(Admin, com 2FA demo\)/);
    expect(await screen.findByText('Quase lá!')).toBeInTheDocument();
    expect(screen.getByText(/Demonstração — código aceito para fins de teste/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: '999999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Alunos ativos')).toBeInTheDocument();
  });
});

describe('sem modo demo', () => {
  beforeEach(() => {
    reiniciarDemo(HOJE);
    localStorage.clear();
    definirDesafio(null);
  });

  it('login não mostra banner nem contas de demonstração', async () => {
    renderApp();
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.queryByText(/Versão de demonstração/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Família \(Maria Clara\)/ })).not.toBeInTheDocument();
  });
});
