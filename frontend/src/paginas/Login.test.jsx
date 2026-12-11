import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Login from './Login.jsx';
import { api, post, salvarToken } from '../api.js';

const mockSetUsuario = vi.fn();

vi.mock('../api.js', () => ({
  api: vi.fn(),
  post: vi.fn(),
  salvarToken: vi.fn(),
  assinarEsperaServidor: () => () => {},
}));

vi.mock('../AuthContext.jsx', () => ({
  useAuth: () => ({ setUsuario: mockSetUsuario }),
}));

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/aluno" element={<p>Área da família</p>} />
        <Route path="/professor" element={<p>Área do professor</p>} />
        <Route path="/admin" element={<p>Área da secretaria</p>} />
        <Route path="/verificar-2fa" element={<p>Tela de verificação 2FA</p>} />
        <Route path="/configurar-2fa" element={<p>Tela de configuração 2FA</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function preencherEEntrar() {
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'familia@exemplo.com' } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-segura' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('Login', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('mostra campos de e-mail e senha sem dados prontos', () => {
    renderLogin();
    expect(screen.getByLabelText('E-mail')).toHaveValue('');
    expect(screen.getByLabelText('Senha')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('tem link para criar conta', () => {
    renderLogin();
    expect(screen.getByRole('link', { name: 'Crie o acesso da família' })).toBeInTheDocument();
    expect(screen.getByText(/Aprendendo a Palavra com alegria/)).toBeInTheDocument();
    expect(screen.getByText(/Provérbios 22:6/)).toBeInTheDocument();
    expect(screen.getByText(/Boletim e medalhas/)).toBeInTheDocument();
  });

  it('aluno entra direto, sem passar pelo 2FA', async () => {
    post.mockResolvedValue({ token: 'token-aluno', nome: 'Maria Clara', papel: 'Aluno' });
    api.mockResolvedValue({ nome: 'Maria Clara', papel: 'Aluno' });
    renderLogin();
    await preencherEEntrar();
    await waitFor(() => expect(screen.getByText('Área da família')).toBeInTheDocument());
    expect(salvarToken).toHaveBeenCalledWith('token-aluno');
    expect(mockSetUsuario).toHaveBeenCalledWith({ nome: 'Maria Clara', papel: 'Aluno' });
    expect(screen.queryByText('Tela de verificação 2FA')).not.toBeInTheDocument();
  });

  it('professor entra direto para a área dele', async () => {
    post.mockResolvedValue({ token: 'token-prof', nome: 'Prof. Ana', papel: 'Professor' });
    api.mockResolvedValue({ nome: 'Prof. Ana', papel: 'Professor' });
    renderLogin();
    await preencherEEntrar();
    await waitFor(() => expect(screen.getByText('Área do professor')).toBeInTheDocument());
    expect(salvarToken).toHaveBeenCalledWith('token-prof');
  });

  it('admin com 2FA ativo é redirecionado à verificação', async () => {
    post.mockResolvedValue({ requer2fa: true, desafioToken: 'desafio-123' });
    renderLogin();
    await preencherEEntrar();
    await waitFor(() => expect(screen.getByText('Tela de verificação 2FA')).toBeInTheDocument());
    expect(salvarToken).not.toHaveBeenCalled();
  });

  it('admin sem 2FA configurado é redirecionado à configuração', async () => {
    post.mockResolvedValue({ requerConfigurar2fa: true, desafioToken: 'desafio-456' });
    renderLogin();
    await preencherEEntrar();
    await waitFor(() => expect(screen.getByText('Tela de configuração 2FA')).toBeInTheDocument());
    expect(salvarToken).not.toHaveBeenCalled();
  });
});
