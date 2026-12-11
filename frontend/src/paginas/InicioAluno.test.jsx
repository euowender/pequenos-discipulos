import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import InicioAluno, { fraseEvolucao } from './InicioAluno.jsx';
import { Medalha } from './compartilhados.jsx';
import { api } from '../api.js';

vi.mock('../api.js', () => ({ api: vi.fn(), assinarEsperaServidor: () => () => {} }));

vi.mock('../AuthContext.jsx', () => ({
  useAuth: () => ({ usuario: { nome: 'Maria Clara', papel: 'Aluno' } }),
}));

const INICIO = {
  versiculoSemana: {
    referencia: 'Salmos 119:105',
    texto: 'A tua palavra é lâmpada para os meus pés.',
    devocional: 'Conversem sobre como a Bíblia guia as decisões da família.',
    semana: '2026-W11',
  },
  conquistas: [
    { codigo: 'frequencia-4', nome: 'Presença fiel', descricao: 'Participou de 4 aulas seguidas', conquistada: true, progresso: 4, meta: 4, detalhe: 'Conquistada na aula de domingo.' },
    { codigo: 'versiculo-3', nome: 'Guardou a Palavra', descricao: 'Memorizou 3 versículos', conquistada: false, progresso: 2, meta: 3, detalhe: 'Falta 1 versículo para a medalha.' },
  ],
  evolucao: [
    {
      disciplinaId: 1, disciplina: 'Histórias da Bíblia',
      pontos: [
        { ano: 2026, mes: 1, media: 7 },
        { ano: 2026, mes: 2, media: 8.5 },
      ],
    },
  ],
  proximosEventos: [
    { id: 9, titulo: 'Apresentação de Páscoa', descricao: 'As crianças apresentam uma canção.', data: '2026-04-05', hora: '18:00', local: 'Salão principal', tipo: 'Apresentacao', turmaId: null, turmaNome: null },
  ],
  avisosRecentes: [
    { id: 3, titulo: 'Traga a Bíblia', texto: 'Na próxima aula, traga a Bíblia da criança.', autorNome: 'Prof. Ana', autorPapel: 'Professor', turmaId: 1, turmaNome: 'Cordeirinhos', criadoEm: '2026-03-08T10:00:00' },
  ],
};

describe('InicioAluno', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('mostra versículo, medalhas, evolução, eventos e avisos', async () => {
    api.mockResolvedValue(INICIO);
    render(<MemoryRouter><InicioAluno /></MemoryRouter>);

    expect(await screen.findByText('Salmos 119:105')).toBeInTheDocument();
    expect(screen.getByText(/lâmpada para os meus pés/)).toBeInTheDocument();
    expect(screen.getByText(/Conversem sobre como a Bíblia/)).toBeInTheDocument();

    expect(screen.getByText('Presença fiel')).toBeInTheDocument();
    expect(screen.getByText('Conquistada. Parabéns!')).toBeInTheDocument();
    expect(screen.getByText('Guardou a Palavra')).toBeInTheDocument();
    expect(screen.getByText('Falta 1 versículo para a medalha.')).toBeInTheDocument();

    expect(screen.getByText(/As médias estão subindo: Histórias da Bíblia foi de 7,0 para 8,5/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Gráfico de evolução das médias por mês' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Médias por mês/ })).toBeInTheDocument();
    expect(screen.getAllByText('Histórias da Bíblia').length).toBeGreaterThan(0);

    expect(screen.getByText('Apresentação de Páscoa')).toBeInTheDocument();
    expect(screen.getByText('Traga a Bíblia')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver todos os avisos no mural' })).toBeInTheDocument();
  });

  it('mostra erro acolhedor quando a API falha', async () => {
    api.mockRejectedValue(new Error('Sem conexão no momento.'));
    render(<MemoryRouter><InicioAluno /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão no momento.');
  });
});

describe('Medalha', () => {
  it('medalha em andamento mostra barra de progresso acessível', () => {
    render(<Medalha conquista={INICIO.conquistas[1]} />);
    const barra = screen.getByRole('progressbar', { name: /Progresso de Guardou a Palavra/ });
    expect(barra).toHaveAttribute('aria-valuenow', '66.7');
    expect(screen.getByText('2 de 3')).toBeInTheDocument();
  });

  it('medalha conquistada não mostra barra de progresso', () => {
    render(<Medalha conquista={INICIO.conquistas[0]} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Medalha conquistada' })).toBeInTheDocument();
  });
});


describe('fraseEvolucao', () => {
  it('resume a maior variação com os números dos dados', () => {
    expect(fraseEvolucao(INICIO.evolucao)).toBe('As médias estão subindo: Histórias da Bíblia foi de 7,0 para 8,5.');
  });
  it('retorna null sem dois meses de média', () => {
    expect(fraseEvolucao([{ disciplina: 'X', pontos: [{ ano: 2026, mes: 1, media: 7 }] }])).toBeNull();
    expect(fraseEvolucao([])).toBeNull();
  });
});
