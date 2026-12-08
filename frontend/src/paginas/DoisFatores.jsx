import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { post, salvarToken } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { desafioEmMemoria } from './Login.jsx';
import pomba from '../assets/pomba-oliveira.webp';

function destinoPorPapel(papel) {
  if (papel === 'Admin') return '/admin';
  if (papel === 'Professor') return '/professor';
  return '/aluno';
}

export function Configurar2fa() {
  const [segredo, setSegredo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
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
    try {
      const r = await post('/api/auth/2fa/ativar', { desafioToken: desafioEmMemoria, codigo });
      salvarToken(r.token);
      setUsuario({ nome: r.nome, papel: r.papel });
      navigate(destinoPorPapel(r.papel));
    } catch (err) { setErro(err.message); }
  }

  return (
    <main className="centro pagina-suave">
      <form className="cartao" onSubmit={ativar}>
        <img className="ilustracao" src={pomba} alt="Pombinha branca com ramo de oliveira e arco-íris" />
        <h1>Um passo de segurança</h1>
        <p>Para proteger a conta da família, escaneie o QR code com o Google Authenticator ou Authy. Se não puder escanear, digite a chave manual no aplicativo.</p>
        {erro && <p role="alert" className="erro">{erro}</p>}
        <canvas ref={canvasRef} aria-label="QR code para configurar o autenticador" />
        <label htmlFor="chave">Chave manual</label>
        <input id="chave" readOnly value={segredo} onFocus={(e) => e.target.select()} />
        <label htmlFor="codigo">Código de 6 dígitos do aplicativo</label>
        <input id="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} required inputMode="numeric" autoComplete="one-time-code" />
        <button type="submit" className="primario">Ativar e entrar</button>
        <p className="aviso">Guarde bem o aplicativo autenticador: sem ele, o acesso exige reset pela secretaria.</p>
      </form>
    </main>
  );
}

export function Verificar2fa() {
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const navigate = useNavigate();
  const { setUsuario } = useAuth();

  useEffect(() => { if (!desafioEmMemoria) navigate('/login'); }, [navigate]);

  async function verificar(e) {
    e.preventDefault();
    setErro('');
    try {
      const r = await post('/api/auth/2fa/verificar', { desafioToken: desafioEmMemoria, codigo });
      salvarToken(r.token);
      setUsuario({ nome: r.nome, papel: r.papel });
      navigate(destinoPorPapel(r.papel));
    } catch (err) { setErro(err.message); }
  }

  return (
    <main className="centro pagina-suave">
      <form className="cartao" onSubmit={verificar}>
        <img className="ilustracao" src={pomba} alt="Pombinha branca com ramo de oliveira e arco-íris" />
        <h1>Quase lá!</h1>
        <p>Digite o código de 6 dígitos do aplicativo autenticador para entrar.</p>
        {erro && <p role="alert" className="erro">{erro}</p>}
        <label htmlFor="codigo">Código</label>
        <input id="codigo" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} required inputMode="numeric" autoComplete="one-time-code" />
        <button type="submit" className="primario">Entrar</button>
      </form>
    </main>
  );
}
