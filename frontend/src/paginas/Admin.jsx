import React, { useEffect, useState } from 'react';
import { api, baixarCsv, del, post, patch, put } from '../api.js';
import { escalaBarras, formatarMoeda, formatarData, mascaraCpf, cpfValido, rotuloMes, rotuloTipoEvento, rotuloTipoMaterial } from '../util.js';
import { CartaoAviso } from './compartilhados.jsx';

const TIPOS_EVENTO = ['AulaEspecial', 'Apresentacao', 'Cultinho', 'ReuniaoPais', 'Outro'];
const TIPOS_MATERIAL = ['Pdf', 'Link', 'Video', 'Outro'];

export function GraficoRecebidoAReceber({ meses }) {
  const lista = (meses || []).slice(-6);
  if (!lista.length) return <p>Os valores dos últimos meses vão aparecer aqui.</p>;
  const largura = 620; const altura = 240; const margem = 36; const base = altura - 34;
  const alturas = escalaBarras(lista.flatMap((m) => [m.recebido, m.aReceber]), base - margem);
  const passo = (largura - margem * 2) / lista.length;
  const larguraBarra = Math.min(26, passo / 3);
  return (
    <figure className="grafico">
      <svg viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label="Gráfico de barras: recebido e a receber por mês">
        <line x1={margem} x2={largura - margem} y1={base} y2={base} stroke="#c9bfe0" />
        {lista.map((m, i) => {
          const centro = margem + passo * i + passo / 2;
          const hRec = alturas[i * 2]; const hRec2 = alturas[i * 2 + 1];
          return (
            <g key={`${m.ano}-${m.mes}`}>
              <rect x={centro - larguraBarra - 2} y={base - hRec} width={larguraBarra} height={hRec} rx="4" fill="#7a5ea8">
                <title>{`${rotuloMes(m.ano, m.mes)} — recebido: ${formatarMoeda(m.recebido)}`}</title>
              </rect>
              <rect x={centro + 2} y={base - hRec2} width={larguraBarra} height={hRec2} rx="4" fill="#a8d8f0">
                <title>{`${rotuloMes(m.ano, m.mes)} — a receber: ${formatarMoeda(m.aReceber)}`}</title>
              </rect>
              <text x={centro} y={altura - 12} textAnchor="middle" fontSize="11" fill="#6b6285">{rotuloMes(m.ano, m.mes)}</text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        <ul className="legenda-grafico">
          <li><span className="cor-legenda" style={{ background: '#7a5ea8' }} aria-hidden="true" />Recebido</li>
          <li><span className="cor-legenda" style={{ background: '#a8d8f0' }} aria-hidden="true" />A receber</li>
        </ul>
      </figcaption>
      <table className="tabela-grafico">
        <caption>Recebido e a receber por mês (mesmos dados do gráfico)</caption>
        <thead><tr><th scope="col">Mês</th><th scope="col">Recebido</th><th scope="col">A receber</th></tr></thead>
        <tbody>
          {lista.map((m) => (
            <tr key={`${m.ano}-${m.mes}`}>
              <th scope="row">{rotuloMes(m.ano, m.mes)}</th>
              <td>{formatarMoeda(m.recebido)}</td>
              <td>{formatarMoeda(m.aReceber)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function GraficoAlunosPorTurma({ alunosPorTurma }) {
  const lista = alunosPorTurma || [];
  if (!lista.length) return <p>As turmas vão aparecer aqui conforme forem criadas.</p>;
  const max = Math.max(1, ...lista.map((t) => Number(t.alunos || 0)));
  return (
    <div>
      <ul className="barras-horizontais">
        {lista.map((t) => (
          <li key={t.turmaNome}>
            <span className="rotulo-barra">{t.turmaNome}</span>
            <span className="trilha-barra" aria-hidden="true">
              <span className="preenchimento-barra" style={{ width: `${(Number(t.alunos || 0) / max) * 100}%` }} />
            </span>
            <strong>{t.alunos} aluno(s)</strong>
          </li>
        ))}
      </ul>
      <table className="tabela-grafico">
        <caption>Alunos por turma (mesmos dados das barras)</caption>
        <thead><tr><th scope="col">Turma</th><th scope="col">Alunos</th></tr></thead>
        <tbody>
          {lista.map((t) => <tr key={t.turmaNome}><th scope="row">{t.turmaNome}</th><td>{t.alunos}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function DashboardAdmin() {
  const [dados, setDados] = useState(null);
  const [graficos, setGraficos] = useState(null);
  const [msgExport, setMsgExport] = useState('');
  useEffect(() => {
    api('/api/dashboard').then(setDados).catch(() => {});
    api('/api/dashboard/graficos').then(setGraficos).catch(() => {});
  }, []);

  async function exportar(caminho, nome) {
    setMsgExport('');
    try {
      const baixado = await baixarCsv(caminho, nome);
      setMsgExport(`Arquivo ${baixado} baixado.`);
    } catch (err) { setMsgExport(err.message); }
  }

  if (!dados) return <p>Carregando…</p>;
  return (
    <section className="pagina-suave">
      <h2>Resumo</h2>
      <div className="grade">
        <div className="cartao"><strong>{dados.alunosAtivos}</strong><span>Alunos ativos</span></div>
        <div className="cartao"><strong>{dados.mensalidadesVencidas}</strong><span>Mensalidades vencidas</span></div>
        <div className="cartao"><strong>{formatarMoeda(dados.valorVencido)}</strong><span>Valor vencido</span></div>
        <div className="cartao"><strong>{formatarMoeda(dados.recebidoMes)}</strong><span>Recebido no mês</span></div>
        <div className="cartao"><strong>{formatarMoeda(dados.aReceberMes)}</strong><span>A receber no mês</span></div>
        <div className="cartao"><strong>{dados.totalTurmas}</strong><span>Turmas</span></div>
        {graficos?.inadimplencia && (
          <div className="cartao cartao-inadimplencia">
            <strong>{graficos.inadimplencia.quantidade}</strong>
            <span>Mensalidades em atraso ({formatarMoeda(graficos.inadimplencia.valor)})</span>
          </div>
        )}
      </div>

      {graficos && (
        <>
          <h3 className="titulo-secao">Recebido × a receber (últimos 6 meses)</h3>
          <div className="cartao cartao-grafico"><GraficoRecebidoAReceber meses={graficos.meses} /></div>
          <h3 className="titulo-secao">Alunos por turma</h3>
          <div className="cartao cartao-grafico"><GraficoAlunosPorTurma alunosPorTurma={graficos.alunosPorTurma} /></div>
        </>
      )}

      <h3 className="titulo-secao">Exportações</h3>
      <div className="cartao exportacoes">
        <p>Baixe as listas em CSV para abrir na planilha da secretaria.</p>
        {msgExport && <p role="status">{msgExport}</p>}
        <div className="linha-form">
          <button type="button" onClick={() => exportar('/api/exportacoes/alunos.csv', 'alunos.csv')}>Exportar alunos (CSV)</button>
          <button type="button" onClick={() => exportar('/api/exportacoes/mensalidades.csv', 'mensalidades.csv')}>Exportar mensalidades (CSV)</button>
          <button type="button" onClick={() => exportar('/api/exportacoes/notas.csv', 'notas.csv')}>Exportar notas (CSV)</button>
        </div>
      </div>
    </section>
  );
}

export function AlunosAdmin() {
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState({ nome: '', cpf: '', email: '', telefone: '', dataNascimento: '' });
  const [erro, setErro] = useState('');
  const carregar = () => api('/api/alunos?tamanho=100').then((r) => setLista(r.itens)).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);
  async function criar(e) {
    e.preventDefault();
    if (!cpfValido(form.cpf)) { setErro('CPF inválido.'); return; }
    try { await post('/api/alunos', { ...form, cpf: form.cpf.replace(/\D/g, '') }); setForm({ nome: '', cpf: '', email: '', telefone: '', dataNascimento: '' }); carregar(); }
    catch (err) { setErro(err.message); }
  }
  return (
    <section>
      <h2>Alunos</h2>
      {erro && <p role="alert" className="erro">{erro}</p>}
      <form onSubmit={criar} className="linha-form">
        <label>Nome<input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} required /></label>
        <label>CPF<input value={form.cpf} onChange={(e) => setForm({ ...form, cpf: mascaraCpf(e.target.value) })} required /></label>
        <label>E-mail<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
        <label>Nascimento<input type="date" value={form.dataNascimento} onChange={(e) => setForm({ ...form, dataNascimento: e.target.value })} required /></label>
        <button className="primario" type="submit">Cadastrar aluno</button>
      </form>
      <table><thead><tr><th>Nome</th><th>CPF</th><th>E-mail</th></tr></thead>
        <tbody>{lista.map((a) => <tr key={a.id}><td>{a.nome}</td><td>{mascaraCpf(a.cpf)}</td><td>{a.email}</td></tr>)}</tbody></table>
    </section>
  );
}

export function CursosAdmin() {
  const [cursos, setCursos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [professores, setProfessores] = useState([]);
  const [formCurso, setFormCurso] = useState({ nome: '', descricao: '', cargaHoraria: 480, valorMensalidade: 180 });
  const [formTurma, setFormTurma] = useState({ nome: '', periodo: '', cursoId: '', professorId: '' });
  const [formDisc, setFormDisc] = useState({ nome: '', turmaId: '' });
  const [erro, setErro] = useState('');
  const carregar = () => {
    api('/api/cursos').then(setCursos).catch(() => {});
    api('/api/turmas').then(setTurmas).catch(() => {});
    api('/api/professores').then(setProfessores).catch(() => {});
  };
  useEffect(carregar, []);
  async function criarCurso(e) { e.preventDefault(); try { await post('/api/cursos', formCurso); carregar(); } catch (err) { setErro(err.message); } }
  async function criarTurma(e) { e.preventDefault(); try { await post('/api/turmas', { ...formTurma, cursoId: Number(formTurma.cursoId), professorId: Number(formTurma.professorId) }); carregar(); } catch (err) { setErro(err.message); } }
  async function criarDisciplina(e) { e.preventDefault(); try { await post('/api/disciplinas', { nome: formDisc.nome, turmaId: Number(formDisc.turmaId) }); setFormDisc({ nome: '', turmaId: '' }); } catch (err) { setErro(err.message); } }
  return (
    <section>
      <h2>Cursos e turmas</h2>
      {erro && <p role="alert" className="erro">{erro}</p>}
      <form onSubmit={criarCurso} className="linha-form">
        <label>Nome do curso<input value={formCurso.nome} onChange={(e) => setFormCurso({ ...formCurso, nome: e.target.value })} required /></label>
        <label>Carga horária<input type="number" value={formCurso.cargaHoraria} onChange={(e) => setFormCurso({ ...formCurso, cargaHoraria: Number(e.target.value) })} /></label>
        <label>Mensalidade (R$)<input type="number" step="0.01" value={formCurso.valorMensalidade} onChange={(e) => setFormCurso({ ...formCurso, valorMensalidade: Number(e.target.value) })} /></label>
        <button className="primario" type="submit">Criar curso</button>
      </form>
      <form onSubmit={criarTurma} className="linha-form">
        <label>Nome da turma<input value={formTurma.nome} onChange={(e) => setFormTurma({ ...formTurma, nome: e.target.value })} required /></label>
        <label>Período<input value={formTurma.periodo} onChange={(e) => setFormTurma({ ...formTurma, periodo: e.target.value })} placeholder="2026.1" required /></label>
        <label>Curso<select value={formTurma.cursoId} onChange={(e) => setFormTurma({ ...formTurma, cursoId: e.target.value })} required><option value="">Selecione</option>{cursos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label>Professor<select value={formTurma.professorId} onChange={(e) => setFormTurma({ ...formTurma, professorId: e.target.value })} required><option value="">Selecione</option>{professores.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        <button className="primario" type="submit">Criar turma</button>
      </form>
      <form onSubmit={criarDisciplina} className="linha-form">
        <label>Disciplina<input value={formDisc.nome} onChange={(e) => setFormDisc({ ...formDisc, nome: e.target.value })} required /></label>
        <label>Turma<select value={formDisc.turmaId} onChange={(e) => setFormDisc({ ...formDisc, turmaId: e.target.value })} required><option value="">Selecione</option>{turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></label>
        <button className="primario" type="submit">Adicionar disciplina</button>
      </form>
      <ul>{turmas.map((t) => <li key={t.id}>{t.nome} — {t.cursoNome} ({t.periodo}) · Prof. {t.professorNome}</li>)}</ul>
    </section>
  );
}

export function MatriculasAdmin() {
  const [alunos, setAlunos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [matriculas, setMatriculas] = useState([]);
  const [form, setForm] = useState({ alunoId: '', turmaId: '', diaVencimento: 10 });
  const [erro, setErro] = useState('');
  const carregar = () => {
    api('/api/alunos?tamanho=100').then((r) => setAlunos(r.itens)).catch(() => {});
    api('/api/turmas').then(setTurmas).catch(() => {});
    api('/api/matriculas?tamanho=100').then((r) => setMatriculas(r.itens)).catch(() => {});
  };
  useEffect(carregar, []);
  async function criar(e) {
    e.preventDefault();
    try { await post('/api/matriculas', { alunoId: Number(form.alunoId), turmaId: Number(form.turmaId), diaVencimento: Number(form.diaVencimento) }); carregar(); }
    catch (err) { setErro(err.message); }
  }
  async function mudarStatus(id, status) { try { await patch(`/api/matriculas/${id}/status`, { status }); carregar(); } catch (err) { setErro(err.message); } }
  return (
    <section>
      <h2>Matrículas</h2>
      {erro && <p role="alert" className="erro">{erro}</p>}
      <form onSubmit={criar} className="linha-form">
        <label>Aluno<select value={form.alunoId} onChange={(e) => setForm({ ...form, alunoId: e.target.value })} required><option value="">Selecione</option>{alunos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></label>
        <label>Turma<select value={form.turmaId} onChange={(e) => setForm({ ...form, turmaId: e.target.value })} required><option value="">Selecione</option>{turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></label>
        <label>Dia do vencimento<input type="number" min="1" max="28" value={form.diaVencimento} onChange={(e) => setForm({ ...form, diaVencimento: e.target.value })} /></label>
        <button className="primario" type="submit">Matricular</button>
      </form>
      <table><thead><tr><th>Aluno</th><th>Turma</th><th>Status</th><th>Ações</th></tr></thead>
        <tbody>{matriculas.map((m) => <tr key={m.id}><td>{m.alunoNome}</td><td>{m.turmaNome}</td><td>{m.status}</td>
          <td><button onClick={() => mudarStatus(m.id, 'Trancada')}>Trancar</button> <button onClick={() => mudarStatus(m.id, 'Concluida')}>Concluir</button></td></tr>)}</tbody></table>
    </section>
  );
}

export function FinanceiroAdmin() {
  const [lista, setLista] = useState([]);
  const [inadimplentes, setInadimplentes] = useState([]);
  const [matriculas, setMatriculas] = useState([]);
  const [gerar, setGerar] = useState({ matriculaId: '', anoInicio: new Date().getFullYear(), mesInicio: new Date().getMonth() + 1, quantidade: 6 });
  const [msg, setMsg] = useState('');
  const carregar = () => {
    api('/api/mensalidades?tamanho=100').then((r) => setLista(r.itens)).catch(() => {});
    api('/api/mensalidades/inadimplentes').then(setInadimplentes).catch(() => {});
    api('/api/matriculas?tamanho=100').then((r) => setMatriculas(r.itens)).catch(() => {});
  };
  useEffect(carregar, []);
  async function gerarMensalidades(e) {
    e.preventDefault();
    try {
      const r = await post('/api/mensalidades/gerar', { matriculaId: Number(gerar.matriculaId), anoInicio: Number(gerar.anoInicio), mesInicio: Number(gerar.mesInicio), quantidade: Number(gerar.quantidade) });
      setMsg(`${r.criadas} mensalidade(s) gerada(s), ${r.existentes} já existia(m).`);
      carregar();
    } catch (err) { setMsg(err.message); }
  }
  async function baixar(id) {
    try { await post(`/api/mensalidades/${id}/registrar-pagamento`, { forma: 'Pix', dataPagamento: new Date().toISOString().slice(0, 10), observacao: 'Baixa manual pela secretaria' }); carregar(); }
    catch (err) { setMsg(err.message); }
  }
  return (
    <section>
      <h2>Financeiro</h2>
      {msg && <p role="status">{msg}</p>}
      <form onSubmit={gerarMensalidades} className="linha-form">
        <label>Matrícula<select value={gerar.matriculaId} onChange={(e) => setGerar({ ...gerar, matriculaId: e.target.value })} required><option value="">Selecione</option>{matriculas.map((m) => <option key={m.id} value={m.id}>{m.alunoNome} — {m.turmaNome}</option>)}</select></label>
        <label>Mês inicial<input type="number" min="1" max="12" value={gerar.mesInicio} onChange={(e) => setGerar({ ...gerar, mesInicio: e.target.value })} /></label>
        <label>Ano<input type="number" value={gerar.anoInicio} onChange={(e) => setGerar({ ...gerar, anoInicio: e.target.value })} /></label>
        <label>Quantidade<input type="number" min="1" max="24" value={gerar.quantidade} onChange={(e) => setGerar({ ...gerar, quantidade: e.target.value })} /></label>
        <button className="primario" type="submit">Gerar mensalidades</button>
      </form>
      <h3>Mensalidades</h3>
      <table><thead><tr><th>Aluno</th><th>Competência</th><th>Valor</th><th>Vencimento</th><th>Status</th><th>Ação</th></tr></thead>
        <tbody>{lista.map((m) => <tr key={m.id}><td>{m.alunoNome}</td><td>{String(m.competenciaMes).padStart(2, '0')}/{m.competenciaAno}</td><td>{formatarMoeda(m.valor)}</td><td>{formatarData(m.vencimento)}</td><td>{m.status}</td>
          <td>{m.status !== 'Paga' && <button onClick={() => baixar(m.id)}>Registrar pagamento (Pix)</button>}</td></tr>)}</tbody></table>
      <h3>Inadimplentes</h3>
      {inadimplentes.length === 0 ? <p>Nenhuma mensalidade vencida.</p> :
        <ul>{inadimplentes.map((m) => <li key={m.id}>{m.alunoNome} — {formatarMoeda(m.valor)} vencida há {m.diasAtraso} dia(s)</li>)}</ul>}
    </section>
  );
}

function intervaloAmploEventos() {
  const hoje = new Date();
  const de = new Date(hoje); de.setFullYear(de.getFullYear() - 1);
  const ate = new Date(hoje); ate.setFullYear(ate.getFullYear() + 2);
  return { de: de.toISOString().slice(0, 10), ate: ate.toISOString().slice(0, 10) };
}

export function EventosAdmin() {
  const [eventos, setEventos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const vazio = { titulo: '', descricao: '', data: '', hora: '', local: '', tipo: 'AulaEspecial', turmaId: '' };
  const [form, setForm] = useState(vazio);
  const [editandoId, setEditandoId] = useState(null);
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');

  const carregar = () => {
    const { de, ate } = intervaloAmploEventos();
    api(`/api/eventos?de=${de}&ate=${ate}`)
      .then((lista) => setEventos([...lista].sort((a, b) => String(a.data).localeCompare(String(b.data)))))
      .catch((e) => setErro(e.message));
    api('/api/turmas').then(setTurmas).catch(() => {});
  };
  useEffect(carregar, []);

  function corpoDoForm() {
    return {
      titulo: form.titulo, descricao: form.descricao, data: form.data,
      hora: form.hora || null, local: form.local, tipo: form.tipo,
      turmaId: form.turmaId ? Number(form.turmaId) : null,
    };
  }

  async function salvar(e) {
    e.preventDefault();
    setErro(''); setMsg('');
    try {
      if (editandoId) { await put(`/api/eventos/${editandoId}`, corpoDoForm()); setMsg('Evento atualizado.'); }
      else { await post('/api/eventos', corpoDoForm()); setMsg('Evento criado.'); }
      setForm(vazio); setEditandoId(null); carregar();
    } catch (err) { setErro(err.message); }
  }

  function editar(evento) {
    setEditandoId(evento.id);
    setForm({
      titulo: evento.titulo || '', descricao: evento.descricao || '',
      data: String(evento.data || '').slice(0, 10), hora: evento.hora ? String(evento.hora).slice(0, 5) : '',
      local: evento.local || '', tipo: evento.tipo || 'AulaEspecial',
      turmaId: evento.turmaId ? String(evento.turmaId) : '',
    });
  }

  async function excluir(evento) {
    if (!window.confirm(`Excluir o evento “${evento.titulo}”?`)) return;
    try { await del(`/api/eventos/${evento.id}`); carregar(); }
    catch (err) { setErro(err.message); }
  }

  return (
    <section className="pagina-suave">
      <h2>Eventos</h2>
      {msg && <p role="status">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      <form onSubmit={salvar} className="bloco-professor">
        <h3>{editandoId ? 'Editar evento' : 'Novo evento'}</h3>
        <label>Título<input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} required /></label>
        <label>Descrição<textarea rows="3" value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></label>
        <div className="linha-form">
          <label>Data<input type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} required /></label>
          <label>Hora<input type="time" value={form.hora} onChange={(e) => setForm({ ...form, hora: e.target.value })} /></label>
          <label>Local<input value={form.local} onChange={(e) => setForm({ ...form, local: e.target.value })} /></label>
          <label>Tipo
            <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
              {TIPOS_EVENTO.map((t) => <option key={t} value={t}>{rotuloTipoEvento(t)}</option>)}
            </select>
          </label>
          <label>Turma
            <select value={form.turmaId} onChange={(e) => setForm({ ...form, turmaId: e.target.value })}>
              <option value="">Todas as turmas</option>
              {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </label>
        </div>
        <button className="primario" type="submit">{editandoId ? 'Salvar alterações' : 'Criar evento'}</button>
        {editandoId && <button type="button" onClick={() => { setForm(vazio); setEditandoId(null); }}>Cancelar edição</button>}
      </form>

      <h3 className="titulo-secao">Eventos cadastrados</h3>
      {eventos.length === 0
        ? <p>Nenhum evento cadastrado ainda.</p>
        : (
          <table>
            <thead><tr><th>Data</th><th>Título</th><th>Tipo</th><th>Turma</th><th>Ações</th></tr></thead>
            <tbody>
              {eventos.map((ev) => (
                <tr key={ev.id}>
                  <td>{formatarData(ev.data)}{ev.hora ? ` às ${String(ev.hora).slice(0, 5)}` : ''}</td>
                  <td>{ev.titulo}</td>
                  <td>{rotuloTipoEvento(ev.tipo)}</td>
                  <td>{ev.turmaNome || 'Todas'}</td>
                  <td>
                    <button type="button" onClick={() => editar(ev)}>Editar</button>{' '}
                    <button type="button" onClick={() => excluir(ev)}>Excluir</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </section>
  );
}

export function AvisosAdmin() {
  const [avisos, setAvisos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [form, setForm] = useState({ turmaId: '', titulo: '', texto: '' });
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');

  const carregar = () => {
    api('/api/avisos').then(setAvisos).catch((e) => setErro(e.message));
    api('/api/turmas').then(setTurmas).catch(() => {});
  };
  useEffect(carregar, []);

  async function publicar(e) {
    e.preventDefault();
    setErro(''); setMsg('');
    try {
      await post('/api/avisos', { titulo: form.titulo, texto: form.texto, turmaId: form.turmaId ? Number(form.turmaId) : null });
      setForm({ turmaId: '', titulo: '', texto: '' });
      setMsg('Aviso publicado.');
      carregar();
    } catch (err) { setErro(err.message); }
  }

  async function excluir(aviso) {
    if (!window.confirm(`Excluir o aviso “${aviso.titulo}”?`)) return;
    try { await del(`/api/avisos/${aviso.id}`); carregar(); }
    catch (err) { setErro(err.message); }
  }

  return (
    <section className="pagina-suave">
      <h2>Avisos</h2>
      {msg && <p role="status">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      <form onSubmit={publicar} className="bloco-professor">
        <label>Enviar para
          <select value={form.turmaId} onChange={(e) => setForm({ ...form, turmaId: e.target.value })}>
            <option value="">Todas as famílias (aviso geral)</option>
            {turmas.map((t) => <option key={t.id} value={t.id}>Turma {t.nome}</option>)}
          </select>
        </label>
        <label>Título do aviso<input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} required /></label>
        <label>Texto do aviso<textarea rows="4" value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} required /></label>
        <button className="primario grande" type="submit">Publicar aviso</button>
      </form>

      <h3 className="titulo-secao">Avisos publicados</h3>
      {avisos.length === 0
        ? <p>Nenhum aviso publicado ainda.</p>
        : <div className="lista-cartoes">{avisos.map((av) => <CartaoAviso key={av.id} aviso={av} aoExcluir={excluir} />)}</div>}
    </section>
  );
}

export function MateriaisAdmin() {
  const [materiais, setMateriais] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const vazio = { titulo: '', descricao: '', tipo: 'Pdf', url: '', turmaId: '' };
  const [form, setForm] = useState(vazio);
  const [editandoId, setEditandoId] = useState(null);
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');

  const carregar = () => {
    api('/api/materiais').then(setMateriais).catch((e) => setErro(e.message));
    api('/api/turmas').then(setTurmas).catch(() => {});
  };
  useEffect(carregar, []);

  function corpoDoForm() {
    return {
      titulo: form.titulo, descricao: form.descricao, tipo: form.tipo, url: form.url,
      turmaId: form.turmaId ? Number(form.turmaId) : null,
    };
  }

  async function salvar(e) {
    e.preventDefault();
    setErro(''); setMsg('');
    try {
      if (editandoId) { await put(`/api/materiais/${editandoId}`, corpoDoForm()); setMsg('Material atualizado.'); }
      else { await post('/api/materiais', corpoDoForm()); setMsg('Material criado.'); }
      setForm(vazio); setEditandoId(null); carregar();
    } catch (err) { setErro(err.message); }
  }

  function editar(material) {
    setEditandoId(material.id);
    setForm({
      titulo: material.titulo || '', descricao: material.descricao || '',
      tipo: material.tipo || 'Pdf', url: material.url || '',
      turmaId: material.turmaId ? String(material.turmaId) : '',
    });
  }

  async function excluir(material) {
    if (!window.confirm(`Excluir o material “${material.titulo}”?`)) return;
    try { await del(`/api/materiais/${material.id}`); carregar(); }
    catch (err) { setErro(err.message); }
  }

  return (
    <section className="pagina-suave">
      <h2>Materiais</h2>
      {msg && <p role="status">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      <form onSubmit={salvar} className="bloco-professor">
        <h3>{editandoId ? 'Editar material' : 'Novo material'}</h3>
        <label>Título<input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} required /></label>
        <label>Descrição<textarea rows="3" value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></label>
        <div className="linha-form">
          <label>Tipo
            <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
              {TIPOS_MATERIAL.map((t) => <option key={t} value={t}>{rotuloTipoMaterial(t)}</option>)}
            </select>
          </label>
          <label>Endereço (link ou caminho)<input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="/materiais/colorir-arca-de-noe.pdf" required /></label>
          <label>Turma
            <select value={form.turmaId} onChange={(e) => setForm({ ...form, turmaId: e.target.value })}>
              <option value="">Todas as turmas</option>
              {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </label>
        </div>
        <button className="primario" type="submit">{editandoId ? 'Salvar alterações' : 'Criar material'}</button>
        {editandoId && <button type="button" onClick={() => { setForm(vazio); setEditandoId(null); }}>Cancelar edição</button>}
      </form>

      <h3 className="titulo-secao">Materiais cadastrados</h3>
      {materiais.length === 0
        ? <p>Nenhum material cadastrado ainda.</p>
        : (
          <table>
            <thead><tr><th>Título</th><th>Tipo</th><th>Turma</th><th>Endereço</th><th>Ações</th></tr></thead>
            <tbody>
              {materiais.map((m) => (
                <tr key={m.id}>
                  <td>{m.titulo}</td>
                  <td>{rotuloTipoMaterial(m.tipo)}</td>
                  <td>{m.turmaNome || 'Todas'}</td>
                  <td>{m.url}</td>
                  <td>
                    <button type="button" onClick={() => editar(m)}>Editar</button>{' '}
                    <button type="button" onClick={() => excluir(m)}>Excluir</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </section>
  );
}
