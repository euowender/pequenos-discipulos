import React, { useEffect, useState } from 'react';
import { api, post, patch } from '../api.js';
import { formatarMoeda, formatarData, mascaraCpf, cpfValido } from '../util.js';

export function DashboardAdmin() {
  const [dados, setDados] = useState(null);
  useEffect(() => { api('/api/dashboard').then(setDados).catch(() => {}); }, []);
  if (!dados) return <p>Carregando…</p>;
  return (
    <section>
      <h2>Resumo</h2>
      <div className="grade">
        <div className="cartao"><strong>{dados.alunosAtivos}</strong><span>Alunos ativos</span></div>
        <div className="cartao"><strong>{dados.mensalidadesVencidas}</strong><span>Mensalidades vencidas</span></div>
        <div className="cartao"><strong>{formatarMoeda(dados.valorVencido)}</strong><span>Valor vencido</span></div>
        <div className="cartao"><strong>{formatarMoeda(dados.recebidoMes)}</strong><span>Recebido no mês</span></div>
        <div className="cartao"><strong>{formatarMoeda(dados.aReceberMes)}</strong><span>A receber no mês</span></div>
        <div className="cartao"><strong>{dados.totalTurmas}</strong><span>Turmas</span></div>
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
