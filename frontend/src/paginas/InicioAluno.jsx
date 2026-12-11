import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { dataLocalIso, descricaoVencimento, formatarMoeda, resumoMensalidades, serieEvolucao } from '../util.js';
import { CartaoAviso, CartaoEvento, Medalha } from './compartilhados.jsx';
import cordeirinho400 from '../assets/otimizadas/cordeirinho-livro-400.webp.b64';
import cordeirinho640 from '../assets/otimizadas/cordeirinho-livro-640.webp.b64';

// Séries refinadas (Rodada 2): todas ≥ 4,5:1 sobre branco e com forma de marcador própria,
// para o gráfico não depender só de cor.
const CORES_SERIES = ['#5b3f8f', '#2f6e96', '#b45a1b', '#3f7a4a', '#a83a6b', '#4a5aa8'];

function MarcadorSerie({ forma, x, y, cor, titulo }) {
  const comum = { fill: cor };
  const conteudo = <title>{titulo}</title>;
  if (forma === 1) return <rect x={x - 4.5} y={y - 4.5} width="9" height="9" {...comum}>{conteudo}</rect>;
  if (forma === 2) return <path d={`M ${x} ${y - 5.5} L ${x + 5} ${y + 4} L ${x - 5} ${y + 4} Z`} {...comum}>{conteudo}</path>;
  if (forma === 3) return <path d={`M ${x} ${y - 5.5} L ${x + 5} ${y} L ${x} ${y + 5.5} L ${x - 5} ${y} Z`} {...comum}>{conteudo}</path>;
  if (forma === 4) return <path d={`M ${x - 4} ${y - 4} L ${x + 4} ${y + 4} M ${x + 4} ${y - 4} L ${x - 4} ${y + 4}`} stroke={cor} strokeWidth="3" strokeLinecap="round">{conteudo}</path>;
  if (forma === 5) return <path d={`M ${x} ${y - 5.5} L ${x + 1.8} ${y - 1.8} L ${x + 5.5} ${y - 1.5} L ${x + 2.6} ${y + 1.2} L ${x + 3.4} ${y + 5} L ${x} ${y + 3} L ${x - 3.4} ${y + 5} L ${x - 2.6} ${y + 1.2} L ${x - 5.5} ${y - 1.5} L ${x - 1.8} ${y - 1.8} Z`} {...comum}>{conteudo}</path>;
  return <circle cx={x} cy={y} r="4.5" {...comum}>{conteudo}</circle>;
}

// Frase-resumo da evolução a partir dos próprios dados (sem número inventado):
// usa a disciplina com maior variação entre o primeiro e o último mês com média.
export function fraseEvolucao(evolucao) {
  let melhor = null;
  for (const serie of evolucao || []) {
    const ordenados = [...(serie.pontos || [])].sort((a, b) => (Number(a.ano) - Number(b.ano)) || (Number(a.mes) - Number(b.mes)));
    if (ordenados.length < 2) continue;
    const primeiro = Number(ordenados[0].media);
    const ultimo = Number(ordenados[ordenados.length - 1].media);
    if (Number.isNaN(primeiro) || Number.isNaN(ultimo)) continue;
    const variacao = ultimo - primeiro;
    if (!melhor || Math.abs(variacao) > Math.abs(melhor.variacao)) melhor = { disciplina: serie.disciplina, primeiro, ultimo, variacao };
  }
  if (!melhor) return null;
  const fmt = (n) => n.toFixed(1).replace('.', ',');
  if (melhor.variacao > 0.05) return `As médias estão subindo: ${melhor.disciplina} foi de ${fmt(melhor.primeiro)} para ${fmt(melhor.ultimo)}.`;
  if (melhor.variacao < -0.05) return `Para acompanhar de perto: ${melhor.disciplina} foi de ${fmt(melhor.primeiro)} para ${fmt(melhor.ultimo)} nos últimos meses.`;
  return `As médias estão estáveis: ${melhor.disciplina} segue em ${fmt(melhor.ultimo)}.`;
}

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
            <line x1={margem} x2={largura - margem} y1={grafico.yDe(valor)} y2={grafico.yDe(valor)} stroke="#d9cfee" />
            <text x={margem - 6} y={grafico.yDe(valor) + 4} textAnchor="end" fontSize="11" fill="#554a6b">{valor}</text>
          </g>
        ))}
        {grafico.series.map((serie, i) => (
          <g key={serie.disciplinaId ?? serie.disciplina}>
            {serie.pontos.length > 1 && (
              <polyline points={serie.linha} fill="none" stroke={CORES_SERIES[i % CORES_SERIES.length]} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            )}
            {serie.pontos.map((p, j) => (
              <MarcadorSerie key={j} forma={i % CORES_SERIES.length} x={p.x} y={p.y} cor={CORES_SERIES[i % CORES_SERIES.length]} titulo={`${serie.disciplina} — ${p.rotulo}: média ${p.media}`} />
            ))}
          </g>
        ))}
        {grafico.meses.map((m) => (
          <text key={m.rotulo} x={m.x} y={altura - 8} textAnchor="middle" fontSize="11" fill="#554a6b">{m.rotulo}</text>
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
  const [mensalidades, setMensalidades] = useState([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    api('/api/aluno/inicio').then(setInicio).catch((e) => setErro(e.message));
    api('/api/aluno/mensalidades').then(setMensalidades).catch(() => {});
  }, []);

  const resumoFinanceiro = resumoMensalidades(mensalidades, dataLocalIso());

  const primeiroNome = (usuario?.nome || '').split(' ')[0];

  return (
    <section className="pagina-suave">
      <div className="boas-vindas">
        <img className="ilustracao" src={cordeirinho400} srcSet={`${cordeirinho400} 400w, ${cordeirinho640} 640w`} sizes="(max-width: 640px) 92vw, 240px" alt="Cordeirinho fofo ao lado de um livro aberto com luz" />
        <div>
          <h2>{primeiroNome ? `Olá, família de ${primeiroNome}!` : 'Olá, família!'}</h2>
          <p>Que alegria acompanhar o crescimento da criança na Palavra. Aqui estão o versículo da semana, as medalhas e os próximos passos da turma.</p>
        </div>
      </div>

      {erro && <p role="alert" className="erro">{erro}</p>}
      {!inicio && !erro && <p>Carregando…</p>}

      {inicio && (
        <>
          {resumoFinanceiro.vencidas.length > 0 ? (
            <div className="alerta-mensalidade alerta-vencida" role="alert">
              <h3>Mensalidade vencida: {formatarMoeda(resumoFinanceiro.totalVencido)}</h3>
              <p>A mais antiga {descricaoVencimento(resumoFinanceiro.vencidas[0]).toLowerCase()}. Veja os detalhes e o documento de cobrança.</p>
              <p><Link to="/aluno/mensalidades">Ver mensalidades</Link></p>
            </div>
          ) : resumoFinanceiro.vencemEm7Dias.length > 0 ? (
            <div className="alerta-mensalidade alerta-avencer" role="status">
              <h3>Mensalidade vencendo em breve</h3>
              <p>{descricaoVencimento(resumoFinanceiro.vencemEm7Dias[0])}: {formatarMoeda(resumoFinanceiro.vencemEm7Dias[0].valor)}.</p>
              <p><Link to="/aluno/mensalidades">Ver mensalidades</Link></p>
            </div>
          ) : mensalidades.length > 0 && (
            <div className="alerta-mensalidade alerta-emdia" role="status">
              <h3>Mensalidades em dia</h3>
              <p>Nenhuma mensalidade vencida ou vencendo nesta semana. Obrigado pela parceria com o curso.</p>
              <p><Link to="/aluno/mensalidades">Ver mensalidades</Link></p>
            </div>
          )}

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
            {fraseEvolucao(inicio.evolucao) && <p className="frase-evolucao">{fraseEvolucao(inicio.evolucao)}</p>}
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
