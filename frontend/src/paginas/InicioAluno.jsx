import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { serieEvolucao } from '../util.js';
import { CartaoAviso, CartaoEvento, Medalha } from './compartilhados.jsx';
import cordeirinho from '../assets/cordeirinho-livro.webp';

const CORES_SERIES = ['#7a5ea8', '#3d8fa8', '#e08a3c', '#5da85d', '#c25e8a', '#5e7ac2'];

export function GraficoEvolucao({ evolucao }) {
  const grafico = serieEvolucao(evolucao || []);
  if (!grafico.series.length || !grafico.meses.length) {
    return <p>As médias vão aparecer aqui conforme as notas forem lançadas.</p>;
  }
  const { largura, altura, margem } = grafico;
  return (
    <figure className="grafico">
      <svg viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label="Gráfico de evolução das médias por mês">
        {[0, 5, 10].map((valor) => (
          <g key={valor}>
            <line x1={margem} x2={largura - margem} y1={grafico.yDe(valor)} y2={grafico.yDe(valor)} stroke="#e4d9f2" />
            <text x={margem - 6} y={grafico.yDe(valor) + 4} textAnchor="end" fontSize="11" fill="#6b6285">{valor}</text>
          </g>
        ))}
        {grafico.series.map((serie, i) => (
          <g key={serie.disciplinaId ?? serie.disciplina}>
            {serie.pontos.length > 1 && (
              <polyline points={serie.linha} fill="none" stroke={CORES_SERIES[i % CORES_SERIES.length]} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            )}
            {serie.pontos.map((p, j) => (
              <circle key={j} cx={p.x} cy={p.y} r="4.5" fill={CORES_SERIES[i % CORES_SERIES.length]}>
                <title>{`${serie.disciplina} — ${p.rotulo}: média ${p.media}`}</title>
              </circle>
            ))}
          </g>
        ))}
        {grafico.meses.map((m) => (
          <text key={m.rotulo} x={m.x} y={altura - 8} textAnchor="middle" fontSize="11" fill="#6b6285">{m.rotulo}</text>
        ))}
      </svg>
      <figcaption>
        <ul className="legenda-grafico">
          {grafico.series.map((serie, i) => (
            <li key={serie.disciplinaId ?? serie.disciplina}>
              <span className="cor-legenda" style={{ background: CORES_SERIES[i % CORES_SERIES.length] }} aria-hidden="true" />
              {serie.disciplina}
            </li>
          ))}
        </ul>
      </figcaption>
      <table className="tabela-grafico">
        <caption>Médias por mês (mesmos dados do gráfico)</caption>
        <thead>
          <tr><th scope="col">Disciplina</th>{grafico.meses.map((m) => <th key={m.rotulo} scope="col">{m.rotulo}</th>)}</tr>
        </thead>
        <tbody>
          {grafico.series.map((serie) => (
            <tr key={serie.disciplinaId ?? serie.disciplina}>
              <th scope="row">{serie.disciplina}</th>
              {grafico.meses.map((m) => {
                const ponto = serie.pontos.find((p) => p.ano === m.ano && p.mes === m.mes);
                return <td key={m.rotulo}>{ponto ? ponto.media : '—'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export default function InicioAluno() {
  const { usuario } = useAuth();
  const [inicio, setInicio] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    api('/api/aluno/inicio').then(setInicio).catch((e) => setErro(e.message));
  }, []);

  const primeiroNome = (usuario?.nome || '').split(' ')[0];

  return (
    <section className="pagina-suave">
      <div className="boas-vindas">
        <img className="ilustracao" src={cordeirinho} alt="Cordeirinho fofo ao lado de um livro aberto com luz" />
        <div>
          <h2>{primeiroNome ? `Olá, família de ${primeiroNome}!` : 'Olá, família!'}</h2>
          <p>Que alegria acompanhar o crescimento da criança na Palavra. Aqui estão o versículo da semana, as medalhas e os próximos passos da turma.</p>
        </div>
      </div>

      {erro && <p role="alert" className="erro">{erro}</p>}
      {!inicio && !erro && <p>Carregando…</p>}

      {inicio && (
        <>
          {inicio.versiculoSemana && (
            <div className="cartao cartao-versiculo">
              <h3>Versículo da semana</h3>
              <blockquote>
                {inicio.versiculoSemana.texto}
                <footer>{inicio.versiculoSemana.referencia}</footer>
              </blockquote>
              {inicio.versiculoSemana.devocional && (
                <>
                  <h4>Para conversar em família</h4>
                  <p>{inicio.versiculoSemana.devocional}</p>
                </>
              )}
            </div>
          )}

          <h3 className="titulo-secao">Medalhas da criança</h3>
          {(inicio.conquistas || []).length === 0
            ? <p>As medalhas vão aparecer conforme a criança participar das aulas e atividades.</p>
            : (
              <div className="grade medalhas">
                {[...inicio.conquistas]
                  .sort((a, b) => Number(b.conquistada) - Number(a.conquistada))
                  .map((c) => <Medalha key={c.codigo} conquista={c} />)}
              </div>
            )}

          <h3 className="titulo-secao">Como as médias estão evoluindo</h3>
          <div className="cartao cartao-grafico">
            <GraficoEvolucao evolucao={inicio.evolucao} />
          </div>

          <h3 className="titulo-secao">Próximos eventos</h3>
          {(inicio.proximosEventos || []).length === 0
            ? <p>Nenhum evento marcado por enquanto. Fique de olho no calendário!</p>
            : (
              <div className="lista-cartoes">
                {inicio.proximosEventos.slice(0, 3).map((ev) => <CartaoEvento key={ev.id} evento={ev} />)}
              </div>
            )}
          <p><Link to="/aluno/calendario">Ver o calendário completo</Link></p>

          <h3 className="titulo-secao">Avisos recentes</h3>
          {(inicio.avisosRecentes || []).length === 0
            ? <p>Nenhum aviso novo por aqui.</p>
            : (
              <div className="lista-cartoes">
                {inicio.avisosRecentes.slice(0, 3).map((av) => <CartaoAviso key={av.id} aviso={av} />)}
              </div>
            )}
          <p><Link to="/aluno/mural">Ver todos os avisos no mural</Link></p>
        </>
      )}
    </section>
  );
}
