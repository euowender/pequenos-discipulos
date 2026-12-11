import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { post, salvarToken } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { destinoPorPapel } from '../util.js';
import { desafioEmMemoria } from './Login.jsx';
import { modoDemoAtivo, TEXTO_2FA_DEMO } from '../demo/modoDemo.js';
import { BannerDemo } from './compartilhados.jsx';
import pomba400 from '../assets/otimizadas/pomba-oliveira-400.webp.b64';
import pomba640 from '../assets/otimizadas/pomba-oliveira-640.webp.b64';

// O 2FA protege apenas o acesso da secretaria (Admin).
// No modo demo, o 2FA é simulado de forma honesta: QR/chave de demonstração
// e qualquer código de 6 dígitos é aceito (com aviso visível na tela).

function Aviso2faDemo() {
  if (!modoDemoAtivo()) return null;
  return (
    <p className="aviso aviso-demo" role="note">
      <strong>{TEXTO_2FA_DEMO}:</strong> digite qualquer código de 6 dígitos (por exemplo, 123456).
      O QR code e a chave abaixo são de demonstração — nenhuma segurança real está ativa nesta versão.
    </p>
  );
}


export function Configurar2fa() {
  const [segredo, setSegredo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const canvasRef = useRef(null);
  const navigate = useNavigate();
  const { setUsuario } = useAuth();

  useEffect(() => {
    if (!desafioEmMemoria) { navigate('/login'); return; }
    post('/api/auth/2fa/configurar', { desafioToken: desafioEmMemoria, codigo: '000000' })
      .then(async (r) => {
        setSegredo(r.segredoManual);
        await QRCode.toCanvas(canvasRef.current, r.otpauthUrl, { width: 220 });
      })
      .catch((e) => setErro(e.message));
  }, [navigate]);

  async function ativar(e) {
    e.preventDefault();
    setErro('');
    if (codigo.length !== 6) { setErro(modoDemoAtivo() ? 'Digite o código completo de 6 dígitos do aplicativo (na demonstração, qualquer código de 6 dígitos serve).' : 'Digite o código completo de 6 dígitos do aplicativo.'); return; }
    setEnviando(true);
    try {
      const r = await post('/api/auth/2fa/ativar', { desafioToken: desafioEmMemoria, codigo });
      salvarToken(r.token);
      setUsuario({ nome: r.nome, papel: r.papel });
      navigate(destinoPorPapel(r.papel));
    } catch (err) { setErro(err.message); } finally { setEnviando(false); }
  }

  return (
    <main className="centro pagina-suave">
      <form className="cartao" onSubmit={ativar}>
        <img className="ilustracao" src={pomba400} srcSet={`${pomba400} 400w, ${pomba640} 640w`} sizes="(max-width: 520px) 92vw, 420px" alt="Pombinha branca com ramo de oliveira e arco-íris" />
        <h1>Um passo de segurança</h1>
        <BannerDemo />
        <Aviso2faDemo />
        <p>{modoDemoAtivo()
          ? 'Na versão real, a secretaria escaneia este QR code com o Google Authenticator ou Authy e confirma com o código do aplicativo. Aqui, o QR code e a chave são apenas de demonstração.'
          : 'Para proteger o acesso da secretaria, escaneie o QR code com o Google Authenticator ou Authy. Se não puder escanear, digite a chave manual no aplicativo.'}</p>
        {erro && <p role="alert" className="erro">{erro}</p>}
        <canvas ref={canvasRef} aria-label={modoDemoAtivo() ? 'QR code de demonstração para configurar o autenticador' : 'QR code para configurar o autenticador'} />
        <label htmlFor="chave">{modoDemoAtivo() ? 'Chave manual de demonstração' : 'Chave manual'}</label>
        <input id="chave" readOnly value={segredo} onFocus={(e) => e.target.select()} />
        <label htmlFor="codigo">Código de 6 dígitos do aplicativo</label>
        <input id="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} required inputMode="numeric" autoComplete="one-time-code" />
        <button type="submit" className="primario" disabled={enviando}>{enviando ? 'Ativando…' : 'Ativar e entrar'}</button>
        {!modoDemoAtivo() && <p className="aviso">Guarde bem o aplicativo autenticador: sem ele, o acesso exige reset pela secretaria.</p>}
      </form>
    </main>
  );
}

export function Verificar2fa() {
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const navigate = useNavigate();
  const { setUsuario } = useAuth();

  useEffect(() => { if (!desafioEmMemoria) navigate('/login'); }, [navigate]);

  async function verificar(e) {
    e.preventDefault();
    setErro('');
    if (codigo.length !== 6) { setErro(modoDemoAtivo() ? 'Digite o código completo de 6 dígitos do aplicativo (na demonstração, qualquer código de 6 dígitos serve).' : 'Digite o código completo de 6 dígitos do aplicativo.'); return; }
    setEnviando(true);
    try {
      const r = await post('/api/auth/2fa/verificar', { desafioToken: desafioEmMemoria, codigo });
      salvarToken(r.token);
      setUsuario({ nome: r.nome, papel: r.papel });
      navigate(destinoPorPapel(r.papel));
    } catch (err) { setErro(err.message); } finally { setEnviando(false); }
  }

  return (
    <main className="centro pagina-suave">
      <form className="cartao" onSubmit={verificar}>
        <img className="ilustracao" src={pomba400} srcSet={`${pomba400} 400w, ${pomba640} 640w`} sizes="(max-width: 520px) 92vw, 420px" alt="Pombinha branca com ramo de oliveira e arco-íris" />
        <h1>Quase lá!</h1>
        <BannerDemo />
        <Aviso2faDemo />
        <p>Digite o código de 6 dígitos do aplicativo autenticador para entrar.</p>
        {erro && <p role="alert" className="erro">{erro}</p>}
        <label htmlFor="codigo">Código</label>
        <input id="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} required inputMode="numeric" autoComplete="one-time-code" />
        <button type="submit" className="primario" disabled={enviando}>{enviando ? 'Verificando…' : 'Entrar'}</button>
      </form>
    </main>
  );
}
