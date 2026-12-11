import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, post, salvarToken } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { destinoPorPapel, emailValido, mascaraCpf, mascaraTelefone, telefoneValido, validarAlunoForm } from '../util.js';
import { definirDesafio } from './Login.jsx';
import { BannerDemo } from './compartilhados.jsx';
import criancas400 from '../assets/otimizadas/criancas-lendo-400.webp.b64';
import criancas640 from '../assets/otimizadas/criancas-lendo-640.webp.b64';

export default function Cadastro() {
  const [form, setForm] = useState({ nome: '', cpf: '', email: '', telefone: '', dataNascimento: '', senha: '', confirmaSenha: '' });
  const [erro, setErro] = useState('');
  const [erros, setErros] = useState({});
  const [enviando, setEnviando] = useState(false);
  const navigate = useNavigate();
  const { setUsuario } = useAuth();

  function mudar(campo, valor) {
    setForm({ ...form, [campo]: valor });
    if (erros[campo]) setErros({ ...erros, [campo]: undefined });
  }

  async function enviar(e) {
    e.preventDefault();
    setErro('');
    const novosErros = validarAlunoForm(form);
    if (!emailValido(form.email)) novosErros.email = novosErros.email || 'Confira o e-mail do responsável.';
    if (form.telefone.trim() && !telefoneValido(form.telefone)) novosErros.telefone = 'Confira o telefone: DDD + número, com 10 ou 11 dígitos.';
    if (form.senha.length < 8) novosErros.senha = 'A senha precisa ter pelo menos 8 caracteres.';
    else if (form.senha !== form.confirmaSenha) novosErros.confirmaSenha = 'As senhas não são iguais. Digite a mesma senha nos dois campos.';
    setErros(novosErros);
    if (Object.keys(novosErros).length) return;
    setEnviando(true);
    try {
      const { confirmaSenha, ...dados } = form;
      const r = await post('/api/auth/registro-aluno', { ...dados, cpf: form.cpf.replace(/\D/g, ''), telefone: form.telefone.replace(/\D/g, '') });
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
    } catch (err) { setErro(err.message); } finally { setEnviando(false); }
  }

  return (
    <main className="centro pagina-suave">
      <div className="cartao cartao-login">
        <img className="ilustracao ilustracao-faixa" src={criancas640} srcSet={`${criancas400} 400w, ${criancas640} 640w`} sizes="(max-width: 520px) 92vw, 480px" alt="Crianças lendo um livro grande juntas sob uma árvore" />
        <h1>Criar conta da família</h1>
        <BannerDemo />
        <p>Cadastre os dados da criança. Depois, você acompanha as notas, a frequência e as mensalidades por aqui.</p>
        {/* [confirmar com o curso: manter esta redação só se a operação cumprir o que ela diz] */}
        <p className="confianca-dados">Usamos o CPF apenas para identificar a matrícula da criança. Os dados ficam visíveis só para a sua família e para a secretaria do curso.</p>
        <form onSubmit={enviar} noValidate>
          {erro && <p role="alert" className="erro">{erro}</p>}
          <label htmlFor="nome">Nome completo da criança</label>
          <input id="nome" value={form.nome} aria-invalid={!!erros.nome} aria-describedby={erros.nome ? 'erro-nome' : undefined} onChange={(e) => mudar('nome', e.target.value)} required />
          {erros.nome && <p id="erro-nome" className="campo-erro">{erros.nome}</p>}
          <label htmlFor="cpf">CPF da criança</label>
          <input id="cpf" value={form.cpf} aria-invalid={!!erros.cpf} aria-describedby={erros.cpf ? 'erro-cpf' : undefined} onChange={(e) => mudar('cpf', mascaraCpf(e.target.value))} required inputMode="numeric" />
          {erros.cpf && <p id="erro-cpf" className="campo-erro">{erros.cpf}</p>}
          <label htmlFor="email">E-mail do responsável</label>
          <input id="email" type="email" value={form.email} aria-invalid={!!erros.email} aria-describedby={erros.email ? 'erro-email' : undefined} onChange={(e) => mudar('email', e.target.value)} required />
          {erros.email && <p id="erro-email" className="campo-erro">{erros.email}</p>}
          <label htmlFor="telefone">Telefone (WhatsApp) do responsável</label>
          <input id="telefone" value={form.telefone} aria-invalid={!!erros.telefone} aria-describedby={erros.telefone ? 'erro-telefone' : undefined} onChange={(e) => mudar('telefone', mascaraTelefone(e.target.value))} inputMode="tel" />
          {erros.telefone && <p id="erro-telefone" className="campo-erro">{erros.telefone}</p>}
          <label htmlFor="nascimento">Data de nascimento da criança</label>
          <input id="nascimento" type="date" value={form.dataNascimento} aria-invalid={!!erros.dataNascimento} aria-describedby={erros.dataNascimento ? 'erro-nascimento' : undefined} onChange={(e) => mudar('dataNascimento', e.target.value)} required />
          {erros.dataNascimento && <p id="erro-nascimento" className="campo-erro">{erros.dataNascimento}</p>}
          <label htmlFor="senha">Senha (mínimo 8 caracteres)</label>
          <input id="senha" type="password" value={form.senha} aria-invalid={!!erros.senha} aria-describedby={erros.senha ? 'erro-senha' : 'ajuda-senha'} onChange={(e) => mudar('senha', e.target.value)} required autoComplete="new-password" />
          {erros.senha ? <p id="erro-senha" className="campo-erro">{erros.senha}</p> : <p id="ajuda-senha" className="ajuda-campo">Mínimo de 8 caracteres. Guarde em um lugar seguro.</p>}
          <label htmlFor="confirma-senha">Repita a senha</label>
          <input id="confirma-senha" type="password" value={form.confirmaSenha} aria-invalid={!!erros.confirmaSenha} aria-describedby={erros.confirmaSenha ? 'erro-confirma-senha' : undefined} onChange={(e) => mudar('confirmaSenha', e.target.value)} required autoComplete="new-password" />
          {erros.confirmaSenha && <p id="erro-confirma-senha" className="campo-erro">{erros.confirmaSenha}</p>}
          <button type="submit" className="primario grande" disabled={enviando}>{enviando ? 'Criando conta…' : 'Criar conta'}</button>
        </form>
        <p>Já tem conta? <Link to="/login">Entrar</Link></p>
      </div>
    </main>
  );
}
