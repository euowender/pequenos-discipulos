import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, post, salvarToken } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { destinoPorPapel } from '../util.js';
import { MARCA, SUBTITULO } from '../marca.js';
import { CONTAS_DEMO, modoDemoAtivo } from '../demo/modoDemo.js';
import { BannerDemo } from './compartilhados.jsx';
import arcaNoe from '../assets/arca-noe.webp';

// O token de desafio 2FA fica só em memória (nunca em localStorage).
export let desafioEmMemoria = null;
export function definirDesafio(token) { desafioEmMemoria = token; }

export default function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const navigate = useNavigate();
  const { setUsuario } = useAuth();

  async function entrar(e) {
    e.preventDefault();
    setErro('');
    try {
      const r = await post('/api/auth/login', { email, senha });
      // Professor e família entram direto; só a secretaria (Admin) passa pelo 2FA.
      if (r.token) {
        salvarToken(r.token);
        const usuario = await api('/api/auth/eu').catch(() => ({ nome: r.nome, papel: r.papel }));
        setUsuario(usuario);
        navigate(destinoPorPapel(usuario.papel || r.papel));
        return;
      }
      definirDesafio(r.desafioToken);
      navigate(r.requerConfigurar2fa ? '/configurar-2fa' : '/verificar-2fa');
    } catch (err) { setErro(err.message); }
  }

  const demo = modoDemoAtivo();

  return (
    <main className="centro pagina-suave">
      <div className="cartao cartao-login">
        <img className="ilustracao" src={arcaNoe} alt="Arca de Noé com animaizinhos sorridentes sob um arco-íris" />
        <h1>{MARCA}</h1>
        <p className="subtitulo">{SUBTITULO}</p>
        <BannerDemo />
        <p>Que bom ter você aqui! Entre com o e-mail e a senha da família para acompanhar as notas e as mensalidades da criança.</p>
        {demo && (
          <section className="contas-demo" aria-label="Contas de demonstração">
            <h2>Explore a demonstração</h2>
            <p>Toque em um perfil para preencher o acesso de exemplo e depois em Entrar:</p>
            <div className="contas-demo-botoes">
              {CONTAS_DEMO.map((conta) => (
                <button
                  key={conta.email}
                  type="button"
                  onClick={() => { setEmail(conta.email); setSenha(conta.senha); setErro(''); }}
                >
                  {conta.rotulo}
                </button>
              ))}
            </div>
            <ul className="contas-demo-lista">
              {CONTAS_DEMO.map((conta) => (
                <li key={conta.email}>{conta.email} · senha {conta.senha}</li>
              ))}
            </ul>
          </section>
        )}
        <form onSubmit={entrar}>
          {erro && <p role="alert" className="erro">{erro}</p>}
          <label htmlFor="email">E-mail</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          <label htmlFor="senha">Senha</label>
          <input id="senha" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="current-password" />
          <button type="submit" className="primario grande">Entrar</button>
        </form>
        <p>Primeira vez por aqui? <Link to="/cadastro">Criar conta da família</Link></p>
      </div>
    </main>
  );
}
