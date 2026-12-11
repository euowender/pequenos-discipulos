import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, del, post } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { dataLocalIso, formatarData, formatarNota, formatarPercentual, parseNota } from '../util.js';
import { CartaoAviso, EstadoCarregando, EstadoErro, EstadoVazio, FormularioTrocarSenha } from './compartilhados.jsx';

function hojeIso() { return dataLocalIso(); }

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
  const [historicoNotas, setHistoricoNotas] = useState([]);
  const [buscaAluno, setBuscaAluno] = useState('');
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const [carregandoTurmas, setCarregandoTurmas] = useState(true);
  const [carregandoAlunos, setCarregandoAlunos] = useState(false);
  const [salvandoChamada, setSalvandoChamada] = useState(false);
  const [salvandoNotas, setSalvandoNotas] = useState(false);
  const selecaoRef = useRef(0);
  const inputsNotaRef = useRef({});

  const carregarBase = useCallback(() => {
    setCarregandoTurmas(true); setErro('');
    Promise.all([
      api('/api/turmas').then(setTurmas),
      api('/api/disciplinas').then(setDisciplinas),
    ]).catch((e) => setErro(e.message)).finally(() => setCarregandoTurmas(false));
  }, []);
  useEffect(carregarBase, [carregarBase]);

  const carregarHistorico = useCallback((id) => {
    if (!id) { setHistoricoNotas([]); return; }
    api(`/api/notas?disciplinaId=${id}`)
      .then((lista) => setHistoricoNotas([...lista].sort((a, b) => String(b.data).localeCompare(String(a.data)) || b.id - a.id).slice(0, 10)))
      .catch(() => setHistoricoNotas([]));
  }, []);

  async function prefillChamada(id, data, listaAlunos, selecao) {
    try {
      const registradas = await api(`/api/frequencias?disciplinaId=${id}&data=${data}`);
      if (selecaoRef.current !== selecao) return;
      const mapa = Object.fromEntries((registradas || []).map((f) => [f.alunoId, !!f.presente]));
      setChamadaExistente((registradas || []).length > 0);
      setPresencas(Object.fromEntries(listaAlunos.map((a) => [a.id, mapa[a.id] ?? true])));
    } catch {
      if (selecaoRef.current !== selecao) return;
      setChamadaExistente(false);
      setPresencas(Object.fromEntries(listaAlunos.map((a) => [a.id, true])));
    }
  }

  async function selecionarDisciplina(id) {
    selecaoRef.current += 1;
    const selecao = selecaoRef.current;
    setDisciplinaId(id);
    setMsg(''); setErro('');
    setNotas({}); setErrosNotas({}); setBuscaAluno('');
    if (!id) { setAlunos([]); setHistoricoNotas([]); return; }
    const disciplina = disciplinas.find((x) => x.id === Number(id));
    if (!disciplina) { setAlunos([]); return; }
    setCarregandoAlunos(true);
    try {
      const lista = await api(`/api/turmas/${disciplina.turmaId}/alunos`);
      if (selecaoRef.current !== selecao) return;
      setAlunos(lista);
      await prefillChamada(id, dataChamada, lista, selecao);
      carregarHistorico(id);
    } catch (err) { if (selecaoRef.current === selecao) setErro(err.message); }
    finally { if (selecaoRef.current === selecao) setCarregandoAlunos(false); }
  }

  async function mudarDataChamada(data) {
    setDataChamada(data);
    if (disciplinaId && data) await prefillChamada(disciplinaId, data, alunos, selecaoRef.current);
  }

  function marcarTodos(presente) {
    setPresencas(Object.fromEntries(alunos.map((a) => [a.id, presente])));
  }

  const alunosVisiveis = useMemo(() => {
    const termo = buscaAluno.trim().toLowerCase();
    return alunos.filter((a) => !termo || a.nome.toLowerCase().includes(termo));
  }, [alunos, buscaAluno]);

  const contadores = useMemo(() => {
    const presentes = alunos.filter((a) => presencas[a.id]).length;
    return { presentes, faltas: alunos.length - presentes };
  }, [alunos, presencas]);

  const notasPreenchidas = useMemo(
    () => alunos.filter((a) => String(notas[a.id] ?? '').trim() !== ''),
    [alunos, notas],
  );
  const mediaPrevia = useMemo(() => {
    const valores = notasPreenchidas.map((a) => parseNota(notas[a.id])).filter((v) => v !== null && v >= 0 && v <= 10);
    if (!valores.length) return null;
    return valores.reduce((s, v) => s + v, 0) / valores.length;
  }, [notasPreenchidas, notas]);

  async function salvarChamada(e) {
    e.preventDefault();
    setMsg(''); setErro('');
    if (!dataChamada) { setErro('Escolha a data da aula para salvar a chamada.'); return; }
    if (dataChamada > hojeIso()) { setErro('A chamada é feita no dia da aula: a data escolhida ainda não chegou.'); return; }
    setSalvandoChamada(true);
    try {
      const itens = alunos.map((a) => ({ alunoId: a.id, presente: !!presencas[a.id] }));
      await post('/api/frequencias', { disciplinaId: Number(disciplinaId), data: dataChamada, itens });
      setChamadaExistente(true);
      setMsg(`Chamada salva: ${contadores.presentes} presente(s) e ${contadores.faltas} falta(s) na aula de ${formatarData(dataChamada)}.`);
    } catch (err) { setErro(err.message); } finally { setSalvandoChamada(false); }
  }

  function mudarNota(alunoId, texto) {
    setNotas({ ...notas, [alunoId]: texto });
    const valor = parseNota(texto);
    setErrosNotas((atual) => {
      const copia = { ...atual };
      if (String(texto).trim() === '') delete copia[alunoId];
      else if (valor === null || valor < 0 || valor > 10) copia[alunoId] = 'Nota precisa ser de 0 a 10 (ex.: 8,5).';
      else delete copia[alunoId];
      return copia;
    });
  }

  function avancarNota(e, indice) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const proximo = alunosVisiveis[indice + 1];
    if (proximo) inputsNotaRef.current[proximo.id]?.focus();
  }

  async function salvarNotas(e) {
    e.preventDefault();
    setMsg(''); setErro('');
    if (!notaData) { setErro('Escolha a data da avaliação.'); return; }
    if (notaData > hojeIso()) { setErro('A data da avaliação não pode ser no futuro.'); return; }
    const itens = notasPreenchidas.map((a) => ({ alunoId: a.id, valor: parseNota(notas[a.id]) }));
    if (!itens.length) { setErro('Preencha pelo menos uma nota para salvar.'); return; }
    const invalidas = itens.filter((i) => i.valor === null || i.valor < 0 || i.valor > 10);
    if (invalidas.length) {
      setErrosNotas(Object.fromEntries(invalidas.map((i) => [i.alunoId, 'Nota precisa ser de 0 a 10 (ex.: 8,5).'])));
      setErro('Confira as notas marcadas: o valor precisa ser de 0 a 10.');
      return;
    }
    setSalvandoNotas(true);
    try {
      const r = await post('/api/notas/lote', { disciplinaId: Number(disciplinaId), tipo: notaTipo, data: notaData, itens });
      const erros = Object.fromEntries((r.erros || []).map((x) => [x.alunoId, x.erro]));
      setErrosNotas(erros);
      setMsg(`${r.lancadas} nota(s) lançada(s) (${notaTipo} de ${formatarData(notaData)})${(r.erros || []).length ? `; ${(r.erros || []).length} com problema (veja abaixo de cada nome)` : ''}.`);
      if (!(r.erros || []).length) setNotas({});
      else setNotas(Object.fromEntries(Object.entries(notas).filter(([id]) => erros[id])));
      carregarHistorico(disciplinaId);
    } catch (err) { setErro(err.message); } finally { setSalvandoNotas(false); }
  }

  return (
    <section className="pagina-suave">
      <h2>Minhas turmas</h2>
      <FormularioTrocarSenha />
      {carregandoTurmas && <EstadoCarregando texto="Carregando suas turmas…" />}
      {!carregandoTurmas && turmas.length > 0 && (
        <ul>{turmas.map((t) => <li key={t.id}>{t.nome} — {t.cursoNome} ({t.periodo})</li>)}</ul>
      )}
      {!carregandoTurmas && disciplinas.length === 0 && !erro && (
        <EstadoVazio titulo="Nenhuma disciplina vinculada a você" texto="Peça à secretaria para vincular uma turma e suas disciplinas ao seu cadastro de professor." />
      )}
      <label>Disciplina
        <select value={disciplinaId} onChange={(e) => selecionarDisciplina(e.target.value)}>
          <option value="">Selecione</option>
          {disciplinas.map((d) => <option key={d.id} value={d.id}>{d.nome} — {d.turmaNome}</option>)}
        </select>
      </label>
      {msg && <p role="status" className="sucesso">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      {carregandoAlunos && <EstadoCarregando texto="Carregando os alunos da turma…" />}

      {disciplinaId && !carregandoAlunos && alunos.length === 0 && (
        <EstadoVazio titulo="Nenhum aluno matriculado nesta turma" texto="Quando a secretaria matricular as crianças, a chamada e as notas aparecem aqui." />
      )}

      {disciplinaId && alunos.length > 0 && (
        <>
          <div className="filtros">
            <label className="busca">Buscar aluno na turma
              <input value={buscaAluno} onChange={(e) => setBuscaAluno(e.target.value)} placeholder="Nome da criança" />
            </label>
          </div>
          {buscaAluno && alunosVisiveis.length === 0 && <p>Nenhum aluno encontrado para “{buscaAluno}”.</p>}

          <form onSubmit={salvarChamada} className="bloco-professor">
            <h3>Chamada rápida</h3>
            <label>Data da aula
              <input type="date" value={dataChamada} max={hojeIso()} onChange={(e) => mudarDataChamada(e.target.value)} required />
            </label>
            {chamadaExistente && <p className="aviso">Já existe chamada registrada para esta data. Salvar de novo atualiza as presenças.</p>}
            <p className="contadores-chamada" role="status">{contadores.presentes} presente(s) · {contadores.faltas} falta(s) · {alunos.length} aluno(s)</p>
            <div className="acoes-chamada">
              <button type="button" onClick={() => marcarTodos(true)}>Marcar todos presentes</button>
              <button type="button" onClick={() => marcarTodos(false)}>Marcar todos faltaram</button>
            </div>
            <p className="detalhe-suave">Comece marcando todos presentes e depois ajuste só quem faltou.</p>
            <ul className="lista-chamada">
              {alunosVisiveis.map((a) => (
                <li key={a.id}>
                  <span className="nome-aluno">{a.nome}</span>
                  <div className="toggle-presenca" role="group" aria-label={`Presença de ${a.nome}`}>
                    <button type="button" className="botao-presenca presente" aria-pressed={!!presencas[a.id]} onClick={() => setPresencas({ ...presencas, [a.id]: true })}><span aria-hidden="true">✓ </span>Presente</button>
                    <button type="button" className="botao-presenca faltou" aria-pressed={!presencas[a.id]} onClick={() => setPresencas({ ...presencas, [a.id]: false })}><span aria-hidden="true">✕ </span>Faltou</button>
                  </div>
                </li>
              ))}
            </ul>
            <button className="primario grande" type="submit" disabled={salvandoChamada}>{salvandoChamada ? 'Salvando…' : 'Salvar chamada'}</button>
          </form>

          <form onSubmit={salvarNotas} className="bloco-professor">
            <h3>Notas em lote</h3>
            <div className="linha-form">
              <label>Tipo
                <select value={notaTipo} onChange={(e) => setNotaTipo(e.target.value)}>
                  <option>Prova</option><option>Trabalho</option>
                </select>
              </label>
              <label>Data da avaliação
                <input type="date" value={notaData} max={hojeIso()} onChange={(e) => setNotaData(e.target.value)} required />
              </label>
            </div>
            <p>Preencha a nota de cada criança (0 a 10, pode usar vírgula: 8,5). Campos vazios não são lançados. Aperte Enter para ir ao próximo aluno.</p>
            <p className="contador-notas" role="status">
              {notasPreenchidas.length} de {alunos.length} nota(s) preenchida(s)
              {mediaPrevia !== null && ` · média prévia da turma: ${formatarNota(mediaPrevia)}`}
            </p>
            <div className="grade-notas">
              {alunosVisiveis.map((a, indice) => (
                <div key={a.id} className="campo-nota">
                  <label htmlFor={`nota-${a.id}`}>{a.nome}</label>
                  <input
                    id={`nota-${a.id}`}
                    ref={(el) => { inputsNotaRef.current[a.id] = el; }}
                    type="text" inputMode="decimal" placeholder="Ex.: 8,5"
                    value={notas[a.id] ?? ''}
                    aria-invalid={!!errosNotas[a.id]}
                    aria-describedby={errosNotas[a.id] ? `erro-nota-${a.id}` : undefined}
                    onChange={(e) => mudarNota(a.id, e.target.value)}
                    onKeyDown={(e) => avancarNota(e, indice)}
                  />
                  {errosNotas[a.id] && <p id={`erro-nota-${a.id}`} className="erro">{errosNotas[a.id]}</p>}
                </div>
              ))}
            </div>
            <button className="primario grande" type="submit" disabled={salvandoNotas}>{salvandoNotas ? 'Salvando…' : 'Salvar todas as notas'}</button>
            {historicoNotas.length > 0 && (
              <>
                <h4>Últimas notas lançadas nesta disciplina</h4>
                <ul className="historico-notas">
                  {historicoNotas.map((n) => (
                    <li key={n.id}>{n.alunoNome} — {n.tipo}: <strong>{formatarNota(n.valor)}</strong> ({formatarData(n.data)})</li>
                  ))}
                </ul>
              </>
            )}
          </form>
        </>
      )}
    </section>
  );
}

export function AvisosProfessor() {
  const { usuario } = useAuth();
  const [turmas, setTurmas] = useState([]);
  const [avisos, setAvisos] = useState(null);
  const [form, setForm] = useState({ turmaId: '', titulo: '', texto: '' });
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    api('/api/turmas').then(setTurmas).catch(() => {});
    api('/api/avisos').then(setAvisos).catch((e) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  async function publicar(e) {
    e.preventDefault();
    setMsg(''); setErro(''); setSalvando(true);
    try {
      await post('/api/avisos', { titulo: form.titulo.trim(), texto: form.texto.trim(), turmaId: Number(form.turmaId) });
      setForm({ turmaId: '', titulo: '', texto: '' });
      setMsg('Aviso publicado para as famílias da turma.');
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function excluir(aviso) {
    if (!window.confirm(`Excluir o aviso “${aviso.titulo}”?`)) return;
    try { await del(`/api/avisos/${aviso.id}`); setMsg('Aviso excluído.'); carregar(); }
    catch (err) { setErro(err.message); }
  }

  const ehMeu = (aviso) => aviso.autorId != null ? aviso.autorId === usuario?.id : (aviso.autorPapel === 'Professor' && aviso.autorNome === usuario?.nome);

  return (
    <section className="pagina-suave">
      <h2>Avisos para as famílias</h2>
      {msg && <p role="status" className="sucesso">{msg}</p>}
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
        <button className="primario grande" type="submit" disabled={salvando}>{salvando ? 'Publicando…' : 'Publicar aviso'}</button>
      </form>

      <h3 className="titulo-secao">Avisos visíveis</h3>
      {!avisos && !erro && <EstadoCarregando texto="Carregando avisos…" />}
      {avisos && avisos.length === 0 && <EstadoVazio titulo="Nenhum aviso publicado" texto="Publique o primeiro recado para as famílias da sua turma no formulário acima." />}
      {avisos && avisos.length > 0 && <div className="lista-cartoes">{avisos.map((av) => <CartaoAviso key={av.id} aviso={av} aoExcluir={ehMeu(av) ? excluir : undefined} />)}</div>}
    </section>
  );
}

export function ResumoProfessor() {
  const [turmas, setTurmas] = useState([]);
  const [turmaId, setTurmaId] = useState('');
  const [resumo, setResumo] = useState(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  useEffect(() => { api('/api/turmas').then(setTurmas).catch((e) => setErro(e.message)); }, []);

  async function selecionar(id) {
    setTurmaId(id);
    setResumo(null); setErro('');
    if (!id) return;
    setCarregando(true);
    try { setResumo(await api(`/api/turmas/${id}/resumo`)); }
    catch (err) { setErro(err.message); } finally { setCarregando(false); }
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
      {!turmaId && <EstadoVazio titulo="Escolha uma turma" texto="Selecione a turma acima para ver a média geral, a frequência e as crianças que precisam de atenção." />}
      {carregando && <EstadoCarregando texto="Calculando o resumo da turma…" />}
      {erro && <EstadoErro mensagem={`Não foi possível carregar o resumo: ${erro}`} aoTentarNovamente={() => selecionar(turmaId)} />}
      {resumo && (
        <>
          <div className="grade">
            <div className="cartao"><strong>{resumo.totalAlunos}</strong><span>Alunos na turma</span></div>
            <div className="cartao"><strong>{formatarNota(resumo.mediaGeral)}</strong><span>Média geral (0 a 10)</span></div>
            <div className="cartao"><strong>{formatarPercentual(resumo.frequenciaMedia)}</strong><span>Frequência média</span></div>
            <div className="cartao"><strong>{(resumo.atencao || []).length}</strong><span>Criança(s) precisando de atenção</span></div>
          </div>
          <p><Link to="/professor">Abrir chamada e notas da turma</Link></p>
          <h3 className="titulo-secao">Crianças que precisam de atenção</h3>
          {(resumo.atencao || []).length === 0
            ? <EstadoVazio titulo="Nenhuma criança sinalizada" texto="Que alegria: médias e frequência estão saudáveis nesta turma no momento." />
            : (
              <div className="lista-cartoes">
                {resumo.atencao.map((a) => (
                  <article key={a.alunoId} className="cartao cartao-atencao">
                    <h3>{a.nome}</h3>
                    <p>Média: <strong>{formatarNota(a.media)}</strong> · Faltas: <strong>{formatarPercentual(a.faltasPercentual)}</strong> das aulas</p>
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
