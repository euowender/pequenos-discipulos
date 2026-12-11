import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, post, salvarToken } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { destinoPorPapel } from '../util.js';
import { MARCA, SUBTITULO, TAGLINE, VERSICULO, VERSICULO_REF, CONTATO_SECRETARIA } from '../marca.js';
import { modoDemoAtivo } from '../demo/modoDemo.js';
import { BannerDemo, AvisoServidorAcordando } from './compartilhados.jsx';
import arcaFaixa from '../assets/otimizadas/arca-noe-faixa-960.webp.b64';
import arca640 from '../assets/otimizadas/arca-noe-640.webp.b64';
import arca960 from '../assets/otimizadas/arca-noe-960.webp.b64';

// O token de desafio 2FA fica só em memória (nunca em localStorage).
export let desafioEmMemoria = null;
export function definirDesafio(token) { desafioEmMemoria = token; }

export default function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const navigate = useNavigate();
  const { setUsuario } = useAuth();

  async function entrar(e) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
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
    } catch (err) { setErro(err.message); } finally { setEnviando(false); }
  }

  const demo = modoDemoAtivo();
  const [contasDemo, setContasDemo] = useState([]);
  useEffect(() => {
    // As contas públicas da demonstração vivem no módulo demo, que o
    // build de produção nem inclui.
    if (import.meta.env?.VITE_DEMO_MODE === '1' || import.meta.env?.VITE_DEMO_MODE === 'true') {
      import('../demo/demoApi.js').then((m) => setContasDemo(m.CONTAS_DEMO)).catch(() => {});
    }
  }, []);

  return (
    <main className="centro pagina-suave">
      <div className="cartao cartao-login">
        <img className="ilustracao ilustracao-faixa" src={arcaFaixa} srcSet={`${arca640} 640w, ${arca960} 960w`} sizes="(max-width: 520px) 92vw, 480px" alt="Arca de Noé com animaizinhos sorridentes sob um arco-íris" />
        <h1>{MARCA}</h1>
        <p className="subtitulo">{SUBTITULO}</p>
        <p className="tagline">{TAGLINE}</p>
        <BannerDemo />
        <p>Que bom ter você aqui! Entre para acompanhar as notas, as medalhas e as mensalidades da sua criança, tudo em um só lugar.</p>
        {demo && (
          <section className="contas-demo" aria-label="Contas de demonstração">
            <h2>Explore a demonstração</h2>
            <p>Toque em um perfil para preencher o acesso de exemplo e depois em Entrar:</p>
            <div className="contas-demo-botoes">
              {contasDemo.map((conta) => (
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
              {contasDemo.map((conta) => (
                <li key={conta.email}>{conta.email} · senha {conta.senha}</li>
              ))}
            </ul>
          </section>
        )}
        <form onSubmit={entrar}>
          {erro && <p role="alert" className="erro">{erro}</p>}
          <AvisoServidorAcordando />
          <label htmlFor="email">E-mail</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          <label htmlFor="senha">Senha</label>
          <div className="senha-wrap">
            <input id="senha" type={mostrarSenha ? 'text' : 'password'} value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="current-password" />
            <button type="button" aria-pressed={mostrarSenha} onClick={() => setMostrarSenha(!mostrarSenha)}>{mostrarSenha ? 'Ocultar' : 'Mostrar'}</button>
          </div>
          <button type="submit" className="primario grande" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
        </form>
        <div className="ajuda-login">
          <button type="button" className="link-ajuda" aria-expanded={ajudaAberta} onClick={() => setAjudaAberta(!ajudaAberta)}>Esqueci minha senha</button>
          <button type="button" className="link-ajuda" aria-expanded={ajudaAberta} onClick={() => setAjudaAberta(!ajudaAberta)}>Preciso de ajuda para entrar</button>
        </div>
        {ajudaAberta && (
          <div className="painel-ajuda" role="note">
            <p><strong>Sem problemas, a gente ajuda.</strong> A senha é recuperada com a secretaria do curso: fale com a secretaria{CONTATO_SECRETARIA ? ` (${CONTATO_SECRETARIA})` : ''} que ela confirma quem você é e libera um novo acesso.</p>
            <p>Se você é da secretaria e perdeu o aplicativo autenticador, use um dos códigos de recuperação guardados na ativação do 2FA.</p>
          </div>
        )}
        <div className="oque" aria-label="O que você encontra aqui">
          <div>Boletim e medalhas</div>
          <div>Mensalidades claras</div>
          <div>Avisos da turma</div>
        </div>
        <p className="primeira-vez">
          Sua criança já está matriculada? <Link to="/cadastro">Crie o acesso da família</Link>.
          Se ainda não está, fale com a secretaria do curso{CONTATO_SECRETARIA ? `: ${CONTATO_SECRETARIA}` : ''} para saber como matricular.
        </p>
        <p className="versiculo-rodape">{VERSICULO} <strong>{VERSICULO_REF}</strong></p>
      </div>
    </main>
  );
}
