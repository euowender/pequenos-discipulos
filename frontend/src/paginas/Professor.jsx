import React, { useEffect, useMemo, useState } from 'react';
import { api, del, post } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { formatarPercentual } from '../util.js';
import { CartaoAviso } from './compartilhados.jsx';

function hojeIso() { return new Date().toISOString().slice(0, 10); }

export function TurmasProfessor() {
  const [turmas, setTurmas] = useState([]);
  const [disciplinas, setDisciplinas] = useState([]);
  const [alunos, setAlunos] = useState([]);
  const [disciplinaId, setDisciplinaId] = useState('');
  const [dataChamada, setDataChamada] = useState(hojeIso());
  const [presencas, setPresencas] = useState({});
  const [chamadaExistente, setChamadaExistente] = useState(false);
  const [notaTipo, setNotaTipo] = useState('Prova');
  const [notaData, setNotaData] = useState(hojeIso());
  const [notas, setNotas] = useState({});
  const [errosNotas, setErrosNotas] = useState({});
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => {
    api('/api/turmas').then(setTurmas).catch(() => {});
    api('/api/disciplinas').then(setDisciplinas).catch(() => {});
  }, []);

  async function carregarAlunos(id) {
    const d = disciplinas.find((x) => x.id === Number(id));
    if (!d) { setAlunos([]); return []; }
    const lista = await api(`/api/turmas/${d.turmaId}/alunos`);
    setAlunos(lista);
    return lista;
  }

  async function prefillChamada(id, data, listaAlunos) {
    try {
      const registradas = await api(`/api/frequencias?disciplinaId=${id}&data=${data}`);
      const mapa = Object.fromEntries((registradas || []).map((f) => [f.alunoId, !!f.presente]));
      setChamadaExistente((registradas || []).length > 0);
      setPresencas(Object.fromEntries(listaAlunos.map((a) => [a.id, mapa[a.id] ?? true])));
    } catch {
      setChamadaExistente(false);
      setPresencas(Object.fromEntries(listaAlunos.map((a) => [a.id, true])));
    }
  }

  async function selecionarDisciplina(id) {
    setDisciplinaId(id);
    setMsg(''); setErro('');
    setNotas({}); setErrosNotas({});
    if (!id) { setAlunos([]); return; }
    try {
      const lista = await carregarAlunos(id);
      await prefillChamada(id, dataChamada, lista);
    } catch (err) { setErro(err.message); }
  }

  async function mudarDataChamada(data) {
    setDataChamada(data);
    if (disciplinaId) await prefillChamada(disciplinaId, data, alunos);
  }

  const contadores = useMemo(() => {
    const presentes = alunos.filter((a) => presencas[a.id]).length;
    return { presentes, faltas: alunos.length - presentes };
  }, [alunos, presencas]);

  async function salvarChamada(e) {
    e.preventDefault();
    setMsg(''); setErro('');
    try {
      const itens = alunos.map((a) => ({ alunoId: a.id, presente: !!presencas[a.id] }));
      await post('/api/frequencias', { disciplinaId: Number(disciplinaId), data: dataChamada, itens });
      setChamadaExistente(true);
      setMsg(`Chamada salva: ${contadores.presentes} presente(s) e ${contadores.faltas} falta(s).`);
    } catch (err) { setErro(err.message); }
  }

  async function salvarNotas(e) {
    e.preventDefault();
    setMsg(''); setErro(''); setErrosNotas({});
    const itens = alunos
      .filter((a) => notas[a.id] !== undefined && notas[a.id] !== '')
      .map((a) => ({ alunoId: a.id, valor: Number(notas[a.id]) }));
    if (!itens.length) { setErro('Preencha pelo menos uma nota para salvar.'); return; }
    const invalidas = itens.filter((i) => Number.isNaN(i.valor) || i.valor < 0 || i.valor > 10);
    if (invalidas.length) {
      setErrosNotas(Object.fromEntries(invalidas.map((i) => [i.alunoId, 'Nota precisa ser de 0 a 10.'])));
      setErro('Confira as notas marcadas: o valor precisa ser de 0 a 10.');
      return;
    }
    try {
      const r = await post('/api/notas/lote', { disciplinaId: Number(disciplinaId), tipo: notaTipo, data: notaData, itens });
      const erros = Object.fromEntries((r.erros || []).map((x) => [x.alunoId, x.erro]));
      setErrosNotas(erros);
      setMsg(`${r.lancadas} nota(s) lançada(s)${(r.erros || []).length ? `; ${(r.erros || []).length} com problema (veja abaixo de cada nome)` : ''}.`);
      if (!(r.erros || []).length) setNotas({});
    } catch (err) { setErro(err.message); }
  }

  return (
    <section className="pagina-suave">
      <h2>Minhas turmas</h2>
      <ul>{turmas.map((t) => <li key={t.id}>{t.nome} — {t.cursoNome} ({t.periodo})</li>)}</ul>
      <label>Disciplina
        <select value={disciplinaId} onChange={(e) => selecionarDisciplina(e.target.value)}>
          <option value="">Selecione</option>
          {disciplinas.map((d) => <option key={d.id} value={d.id}>{d.nome} — {d.turmaNome}</option>)}
        </select>
      </label>
      {msg && <p role="status">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}

      {disciplinaId && alunos.length === 0 && <p>Nenhum aluno matriculado nesta turma ainda.</p>}

      {disciplinaId && alunos.length > 0 && (
        <>
          <form onSubmit={salvarChamada} className="bloco-professor">
            <h3>Chamada rápida</h3>
            <label>Data da aula
              <input type="date" value={dataChamada} onChange={(e) => mudarDataChamada(e.target.value)} required />
            </label>
            {chamadaExistente && <p className="aviso">Já existe chamada registrada para esta data. Salvar de novo atualiza as presenças.</p>}
            <p className="contadores-chamada" role="status">{contadores.presentes} presente(s) · {contadores.faltas} falta(s)</p>
            <ul className="lista-chamada">
              {alunos.map((a) => (
                <li key={a.id}>
                  <span className="nome-aluno">{a.nome}</span>
                  <div className="toggle-presenca" role="group" aria-label={`Presença de ${a.nome}`}>
                    <button type="button" className="botao-presenca presente" aria-pressed={!!presencas[a.id]} onClick={() => setPresencas({ ...presencas, [a.id]: true })}>Presente</button>
                    <button type="button" className="botao-presenca faltou" aria-pressed={!presencas[a.id]} onClick={() => setPresencas({ ...presencas, [a.id]: false })}>Faltou</button>
                  </div>
                </li>
              ))}
            </ul>
            <button className="primario grande" type="submit">Salvar chamada</button>
          </form>

          <form onSubmit={salvarNotas} className="bloco-professor">
            <h3>Notas em lote</h3>
            <div className="linha-form">
              <label>Tipo
                <select value={notaTipo} onChange={(e) => setNotaTipo(e.target.value)}>
                  <option>Prova</option><option>Trabalho</option>
                </select>
              </label>
              <label>Data
                <input type="date" value={notaData} onChange={(e) => setNotaData(e.target.value)} required />
              </label>
            </div>
            <p>Preencha a nota de cada criança (0 a 10). Campos vazios não são lançados.</p>
            <div className="grade-notas">
              {alunos.map((a) => (
                <div key={a.id} className="campo-nota">
                  <label htmlFor={`nota-${a.id}`}>{a.nome}</label>
                  <input
                    id={`nota-${a.id}`}
                    type="number" step="0.1" min="0" max="10" inputMode="decimal"
                    value={notas[a.id] ?? ''}
                    aria-invalid={!!errosNotas[a.id]}
                    aria-describedby={errosNotas[a.id] ? `erro-nota-${a.id}` : undefined}
                    onChange={(e) => setNotas({ ...notas, [a.id]: e.target.value })}
                  />
                  {errosNotas[a.id] && <p id={`erro-nota-${a.id}`} className="erro">{errosNotas[a.id]}</p>}
                </div>
              ))}
            </div>
            <button className="primario grande" type="submit">Salvar todas as notas</button>
          </form>
        </>
      )}
    </section>
  );
}

export function AvisosProfessor() {
  const { usuario } = useAuth();
  const [turmas, setTurmas] = useState([]);
  const [avisos, setAvisos] = useState([]);
  const [form, setForm] = useState({ turmaId: '', titulo: '', texto: '' });
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');

  const carregar = () => {
    api('/api/turmas').then(setTurmas).catch(() => {});
    api('/api/avisos').then(setAvisos).catch((e) => setErro(e.message));
  };
  useEffect(carregar, []);

  async function publicar(e) {
    e.preventDefault();
    setMsg(''); setErro('');
    try {
      await post('/api/avisos', { titulo: form.titulo, texto: form.texto, turmaId: Number(form.turmaId) });
      setForm({ turmaId: '', titulo: '', texto: '' });
      setMsg('Aviso publicado para as famílias da turma.');
      carregar();
    } catch (err) { setErro(err.message); }
  }

  async function excluir(aviso) {
    if (!window.confirm(`Excluir o aviso “${aviso.titulo}”?`)) return;
    try { await del(`/api/avisos/${aviso.id}`); carregar(); }
    catch (err) { setErro(err.message); }
  }

  const ehMeu = (aviso) => aviso.autorId != null ? aviso.autorId === usuario?.id : (aviso.autorPapel === 'Professor' && aviso.autorNome === usuario?.nome);

  return (
    <section className="pagina-suave">
      <h2>Avisos para as famílias</h2>
      {msg && <p role="status">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      <form onSubmit={publicar} className="bloco-professor">
        <label>Turma
          <select value={form.turmaId} onChange={(e) => setForm({ ...form, turmaId: e.target.value })} required>
            <option value="">Selecione a sua turma</option>
            {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
        </label>
        <label>Título do aviso
          <input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} required />
        </label>
        <label>Texto do aviso
          <textarea rows="4" value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} required />
        </label>
        <button className="primario grande" type="submit">Publicar aviso</button>
      </form>

      <h3 className="titulo-secao">Avisos visíveis</h3>
      {avisos.length === 0
        ? <p>Nenhum aviso publicado ainda.</p>
        : <div className="lista-cartoes">{avisos.map((av) => <CartaoAviso key={av.id} aviso={av} aoExcluir={ehMeu(av) ? excluir : undefined} />)}</div>}
    </section>
  );
}

export function ResumoProfessor() {
  const [turmas, setTurmas] = useState([]);
  const [turmaId, setTurmaId] = useState('');
  const [resumo, setResumo] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => { api('/api/turmas').then(setTurmas).catch(() => {}); }, []);

  async function selecionar(id) {
    setTurmaId(id);
    setResumo(null); setErro('');
    if (!id) return;
    try { setResumo(await api(`/api/turmas/${id}/resumo`)); }
    catch (err) { setErro(err.message); }
  }

  return (
    <section className="pagina-suave">
      <h2>Resumo da turma</h2>
      <label>Turma
        <select value={turmaId} onChange={(e) => selecionar(e.target.value)}>
          <option value="">Selecione</option>
          {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
      </label>
      {erro && <p role="alert" className="erro">{erro}</p>}
      {resumo && (
        <>
          <div className="grade">
            <div className="cartao"><strong>{resumo.totalAlunos}</strong><span>Alunos na turma</span></div>
            <div className="cartao"><strong>{resumo.mediaGeral ?? '—'}</strong><span>Média geral</span></div>
            <div className="cartao"><strong>{formatarPercentual(resumo.frequenciaMedia)}</strong><span>Frequência média</span></div>
          </div>
          <h3 className="titulo-secao">Crianças que precisam de atenção</h3>
          {(resumo.atencao || []).length === 0
            ? <p>Que alegria: nenhuma criança sinalizada no momento.</p>
            : (
              <div className="lista-cartoes">
                {resumo.atencao.map((a) => (
                  <article key={a.alunoId} className="cartao cartao-atencao">
                    <h3>{a.nome}</h3>
                    <p>Média: <strong>{a.media ?? '—'}</strong> · Faltas: <strong>{formatarPercentual(a.faltasPercentual)}</strong></p>
                    {a.motivo && <p>{a.motivo}</p>}
                  </article>
                ))}
              </div>
            )}
        </>
      )}
    </section>
  );
}
