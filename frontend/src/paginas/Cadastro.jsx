import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, post, salvarToken } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { cpfValido, destinoPorPapel, mascaraCpf, mascaraTelefone } from '../util.js';
import { definirDesafio } from './Login.jsx';
import { BannerDemo } from './compartilhados.jsx';
import criancasLendo from '../assets/criancas-lendo.webp';

export default function Cadastro() {
  const [form, setForm] = useState({ nome: '', cpf: '', email: '', telefone: '', dataNascimento: '', senha: '' });
  const [erro, setErro] = useState('');
  const navigate = useNavigate();
  const { setUsuario } = useAuth();

  function mudar(campo, valor) { setForm({ ...form, [campo]: valor }); }

  async function enviar(e) {
    e.preventDefault();
    setErro('');
    if (!cpfValido(form.cpf)) { setErro('Confira o CPF: parece que algum número ficou errado.'); return; }
    if (form.senha.length < 8) { setErro('A senha precisa ter pelo menos 8 caracteres.'); return; }
    try {
      const r = await post('/api/auth/registro-aluno', { ...form, cpf: form.cpf.replace(/\D/g, '') });
      // A conta da família já entra direto, sem 2FA (2FA é só da secretaria).
      if (r.token) {
        salvarToken(r.token);
        const usuario = await api('/api/auth/eu').catch(() => ({ nome: r.nome, papel: r.papel }));
        setUsuario(usuario);
        navigate(destinoPorPapel(usuario.papel || r.papel));
        return;
      }
      definirDesafio(r.desafioToken);
      navigate('/configurar-2fa');
    } catch (err) { setErro(err.message); }
  }

  return (
    <main className="centro pagina-suave">
      <div className="cartao cartao-login">
        <img className="ilustracao" src={criancasLendo} alt="Crianças lendo um livro grande juntas sob uma árvore" />
        <h1>Criar conta da família</h1>
        <BannerDemo />
        <p>Cadastre os dados da criança. Depois, você acompanha as notas, a frequência e as mensalidades por aqui.</p>
        <form onSubmit={enviar}>
          {erro && <p role="alert" className="erro">{erro}</p>}
          <label htmlFor="nome">Nome completo da criança</label>
          <input id="nome" value={form.nome} onChange={(e) => mudar('nome', e.target.value)} required />
          <label htmlFor="cpf">CPF da criança</label>
          <input id="cpf" value={form.cpf} onChange={(e) => mudar('cpf', mascaraCpf(e.target.value))} required inputMode="numeric" />
          <label htmlFor="email">E-mail do responsável</label>
          <input id="email" type="email" value={form.email} onChange={(e) => mudar('email', e.target.value)} required />
          <label htmlFor="telefone">Telefone (WhatsApp) do responsável</label>
          <input id="telefone" value={form.telefone} onChange={(e) => mudar('telefone', mascaraTelefone(e.target.value))} inputMode="tel" />
          <label htmlFor="nascimento">Data de nascimento da criança</label>
          <input id="nascimento" type="date" value={form.dataNascimento} onChange={(e) => mudar('dataNascimento', e.target.value)} required />
          <label htmlFor="senha">Senha</label>
          <input id="senha" type="password" value={form.senha} onChange={(e) => mudar('senha', e.target.value)} required autoComplete="new-password" />
          <button type="submit" className="primario grande">Criar conta</button>
        </form>
        <p>Já tem conta? <Link to="/login">Entrar</Link></p>
      </div>
    </main>
  );
}
