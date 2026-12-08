import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { gradeCalendario, intervaloDoMes, nomeDoMes, rotuloTipoEvento } from '../util.js';
import { CartaoAviso, CartaoEvento, CartaoMaterial } from './compartilhados.jsx';
import criancasLendo from '../assets/criancas-lendo.webp';

export function MuralAluno() {
  const [avisos, setAvisos] = useState([]);
  const [erro, setErro] = useState('');
  useEffect(() => { api('/api/avisos').then(setAvisos).catch((e) => setErro(e.message)); }, []);
  return (
    <section className="pagina-suave">
      <h2>Mural de avisos</h2>
      <p>Recados da secretaria e dos professores para a sua família.</p>
      {erro && <p role="alert" className="erro">{erro}</p>}
      {avisos.length === 0 && !erro
        ? <p>Nenhum aviso por enquanto. Quando houver novidades, elas aparecem aqui.</p>
        : <div className="lista-cartoes">{avisos.map((av) => <CartaoAviso key={av.id} aviso={av} />)}</div>}
    </section>
  );
}

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function hojeIso() { return new Date().toISOString().slice(0, 10); }

export function CalendarioAluno() {
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [eventosMes, setEventosMes] = useState([]);
  const [proximos, setProximos] = useState([]);
  const [diaSelecionado, setDiaSelecionado] = useState(hojeIso());
  const [erro, setErro] = useState('');

  useEffect(() => {
    const { de, ate } = intervaloDoMes(ano, mes);
    api(`/api/eventos?de=${de}&ate=${ate}`).then(setEventosMes).catch((e) => setErro(e.message));
  }, [ano, mes]);

  useEffect(() => {
    const de = hojeIso();
    const ateData = new Date();
    ateData.setDate(ateData.getDate() + 90);
    api(`/api/eventos?de=${de}&ate=${ateData.toISOString().slice(0, 10)}`)
      .then((lista) => setProximos([...lista].sort((a, b) => String(a.data).localeCompare(String(b.data)))))
      .catch(() => {});
  }, []);

  const grade = useMemo(() => gradeCalendario(ano, mes, eventosMes), [ano, mes, eventosMes]);
  const eventosDoDia = useMemo(() => {
    const celula = grade.semanas.flat().find((c) => c && c.data === diaSelecionado);
    return celula ? celula.eventos : [];
  }, [grade, diaSelecionado]);

  function mudarMes(delta) {
    const novo = new Date(Date.UTC(ano, mes - 1 + delta, 1));
    setAno(novo.getUTCFullYear());
    setMes(novo.getUTCMonth() + 1);
  }

  return (
    <section className="pagina-suave">
      <h2>Calendário da turma</h2>
      {erro && <p role="alert" className="erro">{erro}</p>}

      <div className="calendario-cabecalho">
        <button type="button" onClick={() => mudarMes(-1)}>Mês anterior</button>
        <h3>{nomeDoMes(ano, mes)}</h3>
        <button type="button" onClick={() => mudarMes(1)}>Próximo mês</button>
      </div>

      <table className="calendario" aria-label={`Calendário de ${nomeDoMes(ano, mes)}`}>
        <thead>
          <tr>{DIAS_SEMANA.map((d) => <th key={d} scope="col">{d}</th>)}</tr>
        </thead>
        <tbody>
          {grade.semanas.map((semana, i) => (
            <tr key={i}>
              {semana.map((celula, j) => (
                <td key={j} className={celula && celula.data === hojeIso() ? 'dia-hoje' : ''}>
                  {celula && (
                    <button
                      type="button"
                      className={`dia-calendario ${celula.eventos.length ? 'dia-marcado' : ''} ${celula.data === diaSelecionado ? 'dia-selecionado' : ''}`}
                      aria-pressed={celula.data === diaSelecionado}
                      aria-label={celula.eventos.length
                        ? `Dia ${celula.dia}: ${celula.eventos.map((e) => `${e.titulo} (${rotuloTipoEvento(e.tipo)})`).join('; ')}`
                        : `Dia ${celula.dia}, sem eventos`}
                      onClick={() => setDiaSelecionado(celula.data)}
                    >
                      <span>{celula.dia}</span>
                      {celula.eventos.length > 0 && <span className="pontos-evento" aria-hidden="true">{celula.eventos.map((e) => <i key={e.id} />)}</span>}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="titulo-secao">Eventos do dia escolhido</h3>
      {eventosDoDia.length === 0
        ? <p>Nenhum evento neste dia. Toque em um dia marcado para ver os detalhes.</p>
        : <div className="lista-cartoes">{eventosDoDia.map((ev) => <CartaoEvento key={ev.id} evento={ev} />)}</div>}

      <h3 className="titulo-secao">Próximos eventos</h3>
      {proximos.length === 0
        ? <p>Nenhum evento marcado nos próximos dias.</p>
        : <div className="lista-cartoes">{proximos.map((ev) => <CartaoEvento key={ev.id} evento={ev} />)}</div>}
    </section>
  );
}

export function MateriaisAluno() {
  const [materiais, setMateriais] = useState([]);
  const [erro, setErro] = useState('');
  useEffect(() => { api('/api/materiais').then(setMateriais).catch((e) => setErro(e.message)); }, []);
  return (
    <section className="pagina-suave">
      <div className="boas-vindas">
        <img className="ilustracao" src={criancasLendo} alt="Crianças lendo um livro grande juntas sob uma árvore" />
        <div>
          <h2>Materiais para a família</h2>
          <p>Atividades para imprimir, vídeos e leituras para continuar aprendendo em casa, juntinhos.</p>
        </div>
      </div>
      {erro && <p role="alert" className="erro">{erro}</p>}
      {materiais.length === 0 && !erro
        ? <p>Os materiais vão aparecer aqui em breve.</p>
        : <div className="grade materiais">{materiais.map((m) => <CartaoMaterial key={m.id} material={m} />)}</div>}
    </section>
  );
}
