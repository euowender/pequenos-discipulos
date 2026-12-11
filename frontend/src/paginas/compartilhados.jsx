import React, { useEffect, useState } from 'react';
import { formatarData, formatarDataHora, percentualProgresso, rotuloStatusMensalidade, rotuloTipoEvento, rotuloTipoMaterial, rotuloPapel, urlPublica } from '../util.js';
import { modoDemoAtivo, TEXTO_BANNER_DEMO } from '../demo/modoDemo.js';
import { assinarEsperaServidor, post, salvarToken } from '../api.js';

// Aviso enquanto o servidor gratuito acorda (primeira entrada do dia): a
// chamada está sendo repetida sozinha, sem a pessoa precisar tocar de novo.
export function AvisoServidorAcordando() {
  const [aguardando, setAguardando] = useState(false);
  useEffect(() => assinarEsperaServidor(setAguardando), []);
  if (!aguardando) return null;
  return (
    <p className="aviso-acordando" role="status">
      <strong>O servidor está acordando.</strong> Na primeira entrada do dia isso pode levar alguns minutos. Aguarde, a gente continua sozinho…
    </p>
  );
}

const ROTULOS_PAPEL = { Admin: 'Secretaria', Professor: 'Professor(a)', Aluno: 'Família' };

// Estados padronizados de carregamento, erro (com nova tentativa) e vazio.
export function EstadoCarregando({ texto = 'Carregando…' }) {
  return <p className="estado-carregando" role="status">{texto}</p>;
}

export function EstadoErro({ mensagem, aoTentarNovamente }) {
  return (
    <div className="estado-erro" role="alert">
      <p>{mensagem || 'Algo não carregou. Confira a conexão e tente de novo.'}</p>
      {aoTentarNovamente && <button type="button" onClick={aoTentarNovamente}>Tentar de novo</button>}
    </div>
  );
}

export function EstadoVazio({ titulo, texto, children }) {
  return (
    <div className="estado-vazio-simples">
      {titulo && <h3>{titulo}</h3>}
      {texto && <p>{texto}</p>}
      {children}
    </div>
  );
}

// Selo do status da mensalidade: cor + ícone de forma distinta + texto (nunca só cor).
// Paga é azul (não verde) para não confundir com o vermelho da vencida no daltonismo.
const ICONES_STATUS = {
  Paga: (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M8 12.5 L11 15.5 L16.5 9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  Pendente: (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M12 7 V12 L15.5 14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  Vencida: (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 L22 20 H2 Z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" /><path d="M12 10 V14.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /><circle cx="12" cy="17.2" r="1.3" fill="currentColor" /></svg>
  ),
  Cancelada: (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M7 12 H17" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
  ),
};

export function SeloStatusMensalidade({ status }) {
  const classe = { Paga: 'selo-paga', Pendente: 'selo-pendente', Vencida: 'selo-vencida', Cancelada: 'selo-cancelada' }[status] || 'selo-pendente';
  return (
    <span className={`selo-status ${classe}`}>
      {ICONES_STATUS[status] || ICONES_STATUS.Pendente}
      {rotuloStatusMensalidade(status)}
    </span>
  );
}

// Tabela com rolagem horizontal no celular, sem espremer as colunas.
export function TabelaRolavel({ children, rotulo }) {
  return (
    <div className="tabela-rolavel" role="region" aria-label={rotulo} tabIndex={0}>
      {children}
    </div>
  );
}

export { rotuloPapel };

// Banner discreto exibido em todas as telas do modo demo (GitHub Pages).
export function BannerDemo() {
  if (!modoDemoAtivo()) return null;
  return (
    <p className="banner-demo" role="note">
      <strong>{TEXTO_BANNER_DEMO}.</strong> Nada é enviado para um servidor: as alterações valem só nesta visita.
    </p>
  );
}

export function CartaoAviso({ aviso, aoExcluir }) {
  return (
    <article className="cartao cartao-aviso">
      <header>
        <h3>{aviso.titulo}</h3>
        <span className="etiqueta">{aviso.turmaNome || 'Para todas as famílias'}</span>
      </header>
      <p>{aviso.texto}</p>
      <footer>
        <span>{aviso.autorNome} · {ROTULOS_PAPEL[aviso.autorPapel] || aviso.autorPapel} · {formatarDataHora(aviso.criadoEm)}</span>
        {aoExcluir && <button type="button" onClick={() => aoExcluir(aviso)}>Excluir aviso</button>}
      </footer>
    </article>
  );
}

export function CartaoEvento({ evento }) {
  const hora = evento.hora ? String(evento.hora).slice(0, 5) : '';
  return (
    <article className="cartao cartao-evento">
      <header>
        <h3>{evento.titulo}</h3>
        <span className="etiqueta">{rotuloTipoEvento(evento.tipo)}</span>
      </header>
      {evento.descricao && <p>{evento.descricao}</p>}
      <p className="detalhe-evento">
        {formatarData(evento.data)}{hora && ` às ${hora}`}
        {evento.local && ` · ${evento.local}`}
        {evento.turmaNome && ` · Turma ${evento.turmaNome}`}
      </p>
    </article>
  );
}

export function CartaoMaterial({ material }) {
  return (
    <article className="cartao cartao-material">
      <header>
        <h3>{material.titulo}</h3>
        <span className="etiqueta">{rotuloTipoMaterial(material.tipo)}</span>
      </header>
      {material.descricao && <p>{material.descricao}</p>}
      {material.turmaNome && <p className="detalhe-evento">Turma {material.turmaNome}</p>}
      {material.url
        ? <a className="botao-link primario" href={urlPublica(material.url)} target="_blank" rel="noreferrer">Baixar / abrir</a>
        : <p className="aviso">Link ainda não disponível. Fale com a secretaria.</p>}
    </article>
  );
}

// Selo de medalha desenhado em SVG (sem emoji como ícone).
export function SeloMedalha({ conquistada }) {
  return (
    <svg className={`selo-medalha ${conquistada ? 'selo-conquistado' : 'selo-pendente'}`} viewBox="0 0 64 72" role="img" aria-label={conquistada ? 'Medalha conquistada' : 'Medalha a conquistar'}>
      <path d="M24 4 L32 22 L40 4 L48 4 L40 26 L24 26 L16 4 Z" fill={conquistada ? '#e88ca0' : '#d9d3e6'} />
      <circle cx="32" cy="46" r="20" fill={conquistada ? '#f2c14e' : '#efe9fa'} stroke={conquistada ? '#7a5200' : '#8574ad'} strokeWidth="3" />
      <path d="M32 34 L35.6 42.4 L44.6 43.2 L37.8 48.8 L40 57.6 L32 52.6 L24 57.6 L26.2 48.8 L19.4 43.2 L28.4 42.4 Z" fill={conquistada ? '#7a5200' : '#8574ad'} />
    </svg>
  );
}

export function Medalha({ conquista }) {
  const pct = percentualProgresso(conquista.progresso, conquista.meta);
  return (
    <article className={`cartao medalha ${conquista.conquistada ? 'medalha-conquistada' : ''}`}>
      <SeloMedalha conquistada={conquista.conquistada} />
      <h3>{conquista.nome}</h3>
      <p>{conquista.descricao}</p>
      {conquista.conquistada
        ? <p className="medalha-status">Conquistada. Parabéns!</p>
        : (
          <>
            <div className="barra-progresso" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100" aria-label={`Progresso de ${conquista.nome}: ${conquista.progresso} de ${conquista.meta}`}>
              <span style={{ width: `${pct}%` }} />
            </div>
            <p className="medalha-status">{conquista.progresso} de {conquista.meta}</p>
          </>
        )}
      {conquista.detalhe && <p className="medalha-detalhe">{conquista.detalhe}</p>}
    </article>
  );
}


/// Trocar a própria senha (secretaria, professor e família). O servidor
/// exige a senha atual e invalida as outras sessões ao trocar.
export function FormularioTrocarSenha() {
  const [form, setForm] = useState({ senhaAtual: '', novaSenha: '', confirmar: '' });
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar(e) {
    e.preventDefault(); setErro(''); setMsg('');
    if (form.novaSenha.length < 8) { setErro('A nova senha deve ter ao menos 8 caracteres.'); return; }
    if (form.novaSenha !== form.confirmar) { setErro('A confirmação não é igual à nova senha. Confira e tente de novo.'); return; }
    setSalvando(true);
    try {
      const r = await post('/api/auth/trocar-senha', { senhaAtual: form.senhaAtual, novaSenha: form.novaSenha });
      if (r.token) salvarToken(r.token);
      setForm({ senhaAtual: '', novaSenha: '', confirmar: '' });
      setMsg('Senha trocada. Outras sessões abertas com a senha antiga foram encerradas.');
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  return (
    <form onSubmit={salvar} className="bloco-professor" noValidate>
      <h3>Minha conta — trocar senha</h3>
      <p>Use uma senha que só você sabe. Ao trocar, outras sessões abertas com a senha antiga param de valer.</p>
      {msg && <p role="status" className="sucesso">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      <label htmlFor="troca-senha-atual">Senha atual
        <input id="troca-senha-atual" type="password" autoComplete="current-password" value={form.senhaAtual}
          onChange={(e) => setForm({ ...form, senhaAtual: e.target.value })} required />
      </label>
      <label htmlFor="troca-senha-nova">Nova senha (ao menos 8 caracteres)
        <input id="troca-senha-nova" type="password" autoComplete="new-password" value={form.novaSenha}
          onChange={(e) => setForm({ ...form, novaSenha: e.target.value })} required />
      </label>
      <label htmlFor="troca-senha-confirmar">Repita a nova senha
        <input id="troca-senha-confirmar" type="password" autoComplete="new-password" value={form.confirmar}
          onChange={(e) => setForm({ ...form, confirmar: e.target.value })} required />
      </label>
      <button className="primario" type="submit" disabled={salvando}>{salvando ? 'Trocando…' : 'Trocar senha'}</button>
    </form>
  );
}
