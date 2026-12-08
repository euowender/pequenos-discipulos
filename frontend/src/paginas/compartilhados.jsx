import React from 'react';
import { formatarData, formatarDataHora, percentualProgresso, rotuloTipoEvento, rotuloTipoMaterial, urlPublica } from '../util.js';
import { modoDemoAtivo, TEXTO_BANNER_DEMO } from '../demo/modoDemo.js';

const ROTULOS_PAPEL = { Admin: 'Secretaria', Professor: 'Professor(a)', Aluno: 'Família' };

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
      <circle cx="32" cy="46" r="20" fill={conquistada ? '#ffd98a' : '#efeaf6'} stroke={conquistada ? '#e0a93e' : '#c9bfe0'} strokeWidth="3" />
      <path d="M32 34 L35.6 42.4 L44.6 43.2 L37.8 48.8 L40 57.6 L32 52.6 L24 57.6 L26.2 48.8 L19.4 43.2 L28.4 42.4 Z" fill={conquistada ? '#e0a93e' : '#c9bfe0'} />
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
