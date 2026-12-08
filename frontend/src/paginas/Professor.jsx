import React, { useEffect, useState } from 'react';
import { api, post } from '../api.js';

export function TurmasProfessor() {
  const [turmas, setTurmas] = useState([]);
  const [disciplinas, setDisciplinas] = useState([]);
  const [alunos, setAlunos] = useState([]);
  const [disciplinaId, setDisciplinaId] = useState('');
  const [nota, setNota] = useState({ alunoId: '', tipo: 'Prova', valor: '', data: new Date().toISOString().slice(0, 10) });
  const [presencas, setPresencas] = useState({});
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api('/api/turmas').then(setTurmas).catch(() => {});
    api('/api/disciplinas').then(setDisciplinas).catch(() => {});
  }, []);

  async function selecionarDisciplina(id) {
    setDisciplinaId(id);
    const d = disciplinas.find((x) => x.id === Number(id));
    if (d) {
      const lista = await api(`/api/turmas/${d.turmaId}/alunos`);
      setAlunos(lista);
      setPresencas(Object.fromEntries(lista.map((a) => [a.id, true])));
    }
  }

  async function lancarNota(e) {
    e.preventDefault();
    try {
      await post('/api/notas', { disciplinaId: Number(disciplinaId), alunoId: Number(nota.alunoId), tipo: nota.tipo, valor: Number(nota.valor), data: nota.data });
      setMsg('Nota lançada.');
    } catch (err) { setMsg(err.message); }
  }

  async function fazerChamada(e) {
    e.preventDefault();
    try {
      const itens = alunos.map((a) => ({ alunoId: a.id, presente: !!presencas[a.id] }));
      await post('/api/frequencias', { disciplinaId: Number(disciplinaId), data: nota.data, itens });
      setMsg('Chamada registrada.');
    } catch (err) { setMsg(err.message); }
  }

  return (
    <section>
      <h2>Minhas turmas</h2>
      <ul>{turmas.map((t) => <li key={t.id}>{t.nome} — {t.cursoNome} ({t.periodo})</li>)}</ul>
      <label>Disciplina
        <select value={disciplinaId} onChange={(e) => selecionarDisciplina(e.target.value)}>
          <option value="">Selecione</option>
          {disciplinas.map((d) => <option key={d.id} value={d.id}>{d.nome} — {d.turmaNome}</option>)}
        </select>
      </label>
      {msg && <p role="status">{msg}</p>}
      {disciplinaId && (
        <>
          <form onSubmit={lancarNota} className="linha-form">
            <label>Aluno<select value={nota.alunoId} onChange={(e) => setNota({ ...nota, alunoId: e.target.value })} required><option value="">Selecione</option>{alunos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></label>
            <label>Tipo<select value={nota.tipo} onChange={(e) => setNota({ ...nota, tipo: e.target.value })}><option>Prova</option><option>Trabalho</option></select></label>
            <label>Valor (0–10)<input type="number" step="0.1" min="0" max="10" value={nota.valor} onChange={(e) => setNota({ ...nota, valor: e.target.value })} required /></label>
            <label>Data<input type="date" value={nota.data} onChange={(e) => setNota({ ...nota, data: e.target.value })} /></label>
            <button className="primario" type="submit">Lançar nota</button>
          </form>
          <form onSubmit={fazerChamada}>
            <h3>Chamada</h3>
            {alunos.map((a) => (
              <label key={a.id} className="check">
                <input type="checkbox" checked={!!presencas[a.id]} onChange={(e) => setPresencas({ ...presencas, [a.id]: e.target.checked })} /> {a.nome}
              </label>
            ))}
            <button className="primario" type="submit">Registrar chamada</button>
          </form>
        </>
      )}
    </section>
  );
}
