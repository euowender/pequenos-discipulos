import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, baixarCsv, del, post, patch, put } from '../api.js';
import {
  agruparInadimplentes, dataLocalIso, descricaoVencimento, escalaBarras, formatarMoeda, formatarData,
  formatarDataHora, mascaraCpf, mascaraTelefone, nomeDoMes, primeiraMensalidadePreview, resumoMensalidades,
  rotuloFormaPagamento, rotuloMes, rotuloStatusMatricula, rotuloTipoEvento, rotuloTipoMaterial,
  textoLembreteCobranca, validarAlunoForm,
} from '../util.js';
import { CartaoAviso, EstadoCarregando, EstadoErro, EstadoVazio, SeloStatusMensalidade, TabelaRolavel, FormularioTrocarSenha } from './compartilhados.jsx';

const TIPOS_EVENTO = ['AulaEspecial', 'Apresentacao', 'Cultinho', 'ReuniaoPais', 'Outro'];
const TIPOS_MATERIAL = ['Pdf', 'Link', 'Video', 'Outro'];
const FORMAS_PAGAMENTO = ['Pix', 'Transferencia', 'Dinheiro', 'Outro'];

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
        <line x1={margem} x2={largura - margem} y1={base} y2={base} stroke="#d9cfee" />
        {lista.map((m, i) => {
          const centro = margem + passo * i + passo / 2;
          const hRec = alturas[i * 2]; const hRec2 = alturas[i * 2 + 1];
          return (
            <g key={`${m.ano}-${m.mes}`}>
              <rect x={centro - larguraBarra - 2} y={base - hRec} width={larguraBarra} height={hRec} rx="4" fill="#5b3f8f">
                <title>{`${rotuloMes(m.ano, m.mes)} — recebido: ${formatarMoeda(m.recebido)}`}</title>
              </rect>
              <rect x={centro + 2} y={base - hRec2} width={larguraBarra} height={hRec2} rx="4" fill="#2f6e96">
                <title>{`${rotuloMes(m.ano, m.mes)} — a receber: ${formatarMoeda(m.aReceber)}`}</title>
              </rect>
              <text x={centro} y={altura - 12} textAnchor="middle" fontSize="11" fill="#554a6b">{rotuloMes(m.ano, m.mes)}</text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        <ul className="legenda-grafico">
          <li><span className="cor-legenda" style={{ background: '#5b3f8f' }} aria-hidden="true" />Recebido</li>
          <li><span className="cor-legenda" style={{ background: '#2f6e96' }} aria-hidden="true" />A receber</li>
        </ul>
      </figcaption>
      <TabelaRolavel rotulo="Tabela de recebido e a receber por mês">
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
      </TabelaRolavel>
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
      <TabelaRolavel rotulo="Tabela de alunos por turma">
        <table className="tabela-grafico">
          <caption>Alunos por turma (mesmos dados das barras)</caption>
          <thead><tr><th scope="col">Turma</th><th scope="col">Alunos</th></tr></thead>
          <tbody>
            {lista.map((t) => <tr key={t.turmaNome}><th scope="row">{t.turmaNome}</th><td>{t.alunos}</td></tr>)}
          </tbody>
        </table>
      </TabelaRolavel>
    </div>
  );
}

export function DashboardAdmin() {
  const [dados, setDados] = useState(null);
  const [graficos, setGraficos] = useState(null);
  const [mensalidades, setMensalidades] = useState([]);
  const [erro, setErro] = useState('');
  const [erroGraficos, setErroGraficos] = useState('');
  const [msgExport, setMsgExport] = useState('');
  const [exportando, setExportando] = useState(false);
  const [filtroAtencao, setFiltroAtencao] = useState('vencidas');
  const [baixaId, setBaixaId] = useState(null);
  const [cobrancaId, setCobrancaId] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [msgAtencao, setMsgAtencao] = useState('');
  const [abrindoDocId, setAbrindoDocId] = useState(null);

  const carregar = useCallback(() => {
    setErro(''); setErroGraficos('');
    api('/api/dashboard').then(setDados).catch((e) => setErro(e.message));
    api('/api/dashboard/graficos').then(setGraficos).catch((e) => setErroGraficos(e.message));
    api('/api/mensalidades?tamanho=100').then((r) => setMensalidades(r.itens)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  const resumo = useMemo(() => resumoMensalidades(mensalidades), [mensalidades]);
  const hoje = dataLocalIso();
  const listasAtencao = useMemo(() => ({
    vencidas: resumo.vencidas,
    avencer: resumo.abertas.filter((m) => m.status === 'Pendente' && String(m.vencimento) >= hoje),
    pagas: mensalidades.filter((m) => m.status === 'Paga'),
  }), [resumo, mensalidades, hoje]);
  const listaAtencao = listasAtencao[filtroAtencao] || [];

  async function exportar(caminho, nome) {
    setMsgExport(''); setExportando(true);
    try {
      const baixado = await baixarCsv(caminho, nome);
      setMsgExport(`Arquivo ${baixado} baixado.`);
    } catch (err) { setMsgExport(err.message); } finally { setExportando(false); }
  }

  async function registrarLembrete(m) {
    await post(`/api/mensalidades/${m.id}/lembrete`, { canal: 'WhatsApp' });
  }

  async function copiarTexto(texto) {
    try { await navigator.clipboard.writeText(texto); return true; } catch { return false; }
  }

  async function enviarLembrete(m) {
    setMsgAtencao('');
    const texto = textoLembreteCobranca({ alunoNome: m.alunoNome, itens: [m], total: m.valor });
    const copiou = await copiarTexto(texto);
    try {
      await registrarLembrete(m);
      setMsgAtencao(copiou
        ? `Lembrete de ${m.alunoNome} copiado e registrado. Cole no WhatsApp da família.`
        : `Lembrete registrado, mas a cópia automática falhou neste navegador. Texto: ${texto}`);
    } catch (err) {
      setMsgAtencao(copiou
        ? `Lembrete copiado para colar no WhatsApp. O registro do lembrete falhou (${err.message}); o texto já está copiado.`
        : `Não foi possível registrar o lembrete (${err.message}). Texto: ${texto}`);
    }
  }

  async function confirmarBaixa(dadosBaixa) {
    setSalvando(true); setMsgAtencao('');
    try {
      await post(`/api/mensalidades/${baixaId}/registrar-pagamento`, dadosBaixa);
      setBaixaId(null);
      setMsgAtencao('Pagamento registrado. Obrigado!');
      carregar();
    } catch (err) { setMsgAtencao(err.message); } finally { setSalvando(false); }
  }

  async function verDocumento(m) {
    setMsgAtencao('');
    const janela = window.open('', '_blank');
    setAbrindoDocId(m.id);
    try {
      const html = await api(`/api/mensalidades/${m.id}/documento`);
      if (janela) { janela.document.write(html); janela.document.close(); }
      else setMsgAtencao('O navegador bloqueou a janela do documento. Permita janelas para este site e tente de novo.');
    } catch (err) {
      if (janela) janela.close();
      setMsgAtencao(err.message);
    } finally { setAbrindoDocId(null); }
  }

  if (erro) return <EstadoErro mensagem={`Não foi possível carregar o resumo: ${erro}`} aoTentarNovamente={carregar} />;
  if (!dados) return <EstadoCarregando texto="Carregando o resumo da secretaria…" />;
  return (
    <section className="pagina-suave">
      <h2 className="titulo-pagina">Resumo</h2>
      <p className="sub-pagina">O que precisa de atenção aparece primeiro. Depois vêm os números do mês.</p>
      <FormularioTrocarSenha />

      <div className="cartao cartao-atencao-vencidas">
        <div className="atencao-topo">
          <div>
            <h3>Precisa de atenção: mensalidades vencidas</h3>
            <p>{resumo.vencidas.length === 0
              ? 'Nenhuma mensalidade vencida agora. Está tudo em dia.'
              : `São ${resumo.vencidas.length} mensalidade(s) aguardando regularização. Toque em uma família para lembrar, cobrar ou registrar o pagamento.`}</p>
          </div>
          <p className="total-vencido"><strong>{formatarMoeda(resumo.totalVencido)}</strong><span>total vencido</span></p>
        </div>
        <div className="chips-filtro" role="group" aria-label="Filtrar mensalidades do resumo">
          <button type="button" className="chip-filtro" aria-pressed={filtroAtencao === 'vencidas'} onClick={() => setFiltroAtencao('vencidas')}>Vencidas ({listasAtencao.vencidas.length})</button>
          <button type="button" className="chip-filtro" aria-pressed={filtroAtencao === 'avencer'} onClick={() => setFiltroAtencao('avencer')}>A vencer</button>
          <button type="button" className="chip-filtro" aria-pressed={filtroAtencao === 'pagas'} onClick={() => setFiltroAtencao('pagas')}>Pagas</button>
        </div>
        {msgAtencao && <p role="status" className="sucesso">{msgAtencao}</p>}
        {listaAtencao.length === 0 && <p className="detalhe-suave">Nada nesta lista agora.</p>}
        <ul className="lista-atencao">
          {listaAtencao.map((m) => (
            <li key={m.id} className="item-atencao">
              <div className="item-atencao-topo">
                <div>
                  <strong>{m.alunoNome}</strong>
                  <span className="detalhe-suave">{rotuloMes(m.competenciaAno, m.competenciaMes)} · {descricaoVencimento(m, hoje)}</span>
                </div>
                <div className="item-atencao-valor">
                  <strong>{formatarMoeda(m.valor)}</strong>
                  <SeloStatusMensalidade status={m.status} />
                </div>
              </div>
              {m.status !== 'Paga' && (
                <div className="acoes-linha">
                  <button type="button" className="primario" onClick={() => { setCobrancaId(cobrancaId === m.id ? null : m.id); setBaixaId(null); }}>Cobrar</button>
                  <button type="button" onClick={() => enviarLembrete(m)}>Enviar lembrete</button>
                  <button type="button" onClick={() => { setBaixaId(baixaId === m.id ? null : m.id); setCobrancaId(null); }}>Registrar pagamento</button>
                  <button type="button" disabled={abrindoDocId === m.id} onClick={() => verDocumento(m)}>{abrindoDocId === m.id ? 'Abrindo…' : 'Ver documento'}</button>
                </div>
              )}
              {cobrancaId === m.id && (
                <div className="painel-cobranca">
                  <p><strong>Mensagem pronta para a família de {m.alunoNome}:</strong></p>
                  <p className="texto-cobranca">{textoLembreteCobranca({ alunoNome: m.alunoNome, itens: [m], total: m.valor })}</p>
                  <div className="acoes-linha">
                    <button type="button" className="primario" onClick={() => enviarLembrete(m)}>Copiar e registrar lembrete</button>
                    <button type="button" onClick={() => setCobrancaId(null)}>Fechar</button>
                  </div>
                </div>
              )}
              {baixaId === m.id && (
                <FormBaixa mensalidade={m} salvando={salvando} aoCancelar={() => setBaixaId(null)} aoConfirmar={confirmarBaixa} />
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="grade grade-numeros">
        <div className="cartao"><strong>{formatarMoeda(dados.recebidoMes)}</strong><span>Recebido no mês</span></div>
        <div className="cartao"><strong>{formatarMoeda(dados.aReceberMes)}</strong><span>A receber no mês</span></div>
        <Link className="cartao cartao-link" to="/admin/alunos">
          <strong>{dados.alunosAtivos}</strong><span>Alunos ativos</span><span className="dica-cartao">Ver alunos</span>
        </Link>
        <Link className="cartao cartao-link" to="/admin/cursos">
          <strong>{dados.totalTurmas}</strong><span>Turmas</span><span className="dica-cartao">Ver cursos e turmas</span>
        </Link>
      </div>

      {erroGraficos && <EstadoErro mensagem={`Os gráficos não carregaram: ${erroGraficos}`} aoTentarNovamente={carregar} />}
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
          <button type="button" disabled={exportando} onClick={() => exportar('/api/exportacoes/alunos.csv', 'alunos.csv')}>Exportar alunos (CSV)</button>
          <button type="button" disabled={exportando} onClick={() => exportar('/api/exportacoes/mensalidades.csv', 'mensalidades.csv')}>Exportar mensalidades (CSV)</button>
          <button type="button" disabled={exportando} onClick={() => exportar('/api/exportacoes/notas.csv', 'notas.csv')}>Exportar notas (CSV)</button>
        </div>
      </div>
    </section>
  );
}

const ALUNO_VAZIO = { nome: '', cpf: '', email: '', telefone: '', dataNascimento: '' };

function CamposAluno({ form, erros, aoMudar, idPrefixo }) {
  const campo = (nome, rotulo, props = {}) => (
    <label htmlFor={`${idPrefixo}-${nome}`}>{rotulo}
      <input
        id={`${idPrefixo}-${nome}`} value={form[nome]} aria-invalid={!!erros[nome]}
        aria-describedby={erros[nome] ? `${idPrefixo}-erro-${nome}` : undefined}
        onChange={(e) => aoMudar(nome, e.target.value)} {...props}
      />
      {erros[nome] && <span id={`${idPrefixo}-erro-${nome}`} className="campo-erro">{erros[nome]}</span>}
    </label>
  );
  return (
    <>
      {campo('nome', 'Nome completo da criança', { required: true, autoComplete: 'name' })}
      {campo('cpf', 'CPF da criança', { required: true, inputMode: 'numeric' })}
      {campo('email', 'E-mail do responsável', { required: true, type: 'email', autoComplete: 'email' })}
      {campo('telefone', 'Telefone (WhatsApp) do responsável', { inputMode: 'tel', autoComplete: 'tel' })}
      {campo('dataNascimento', 'Data de nascimento', { required: true, type: 'date' })}
    </>
  );
}

function mudarAluno(form, setForm, erros, setErros) {
  return (campo, valor) => {
    const tratado = campo === 'cpf' ? mascaraCpf(valor) : campo === 'telefone' ? mascaraTelefone(valor) : valor;
    setForm({ ...form, [campo]: tratado });
    if (erros[campo]) setErros({ ...erros, [campo]: undefined });
  };
}

export function AlunosAdmin() {
  const [lista, setLista] = useState(null);
  const [matriculas, setMatriculas] = useState([]);
  const [mensalidades, setMensalidades] = useState([]);
  const [form, setForm] = useState(ALUNO_VAZIO);
  const [errosForm, setErrosForm] = useState({});
  const [editando, setEditando] = useState(null);
  const [formEdicao, setFormEdicao] = useState(ALUNO_VAZIO);
  const [errosEdicao, setErrosEdicao] = useState({});
  const [busca, setBusca] = useState('');
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    setErro('');
    api('/api/alunos?tamanho=100').then((r) => setLista(r.itens)).catch((e) => setErro(e.message));
    api('/api/matriculas?tamanho=100').then((r) => setMatriculas(r.itens)).catch(() => {});
    api('/api/mensalidades?tamanho=100').then((r) => setMensalidades(r.itens)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  const turmasDoAluno = (alunoId) => matriculas.filter((m) => m.alunoId === alunoId && m.status === 'Ativa').map((m) => m.turmaNome);
  const vencidasDoAluno = (alunoId) => mensalidades.filter((m) => m.alunoId === alunoId && m.status === 'Vencida').length;

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    return (lista || []).filter((a) => !termo
      || a.nome.toLowerCase().includes(termo)
      || (digitos && a.cpf.includes(digitos))
      || a.email.toLowerCase().includes(termo));
  }, [lista, busca]);

  async function criar(e) {
    e.preventDefault(); setMsg('');
    const erros = validarAlunoForm(form);
    setErrosForm(erros);
    if (Object.keys(erros).length) return;
    setSalvando(true);
    try {
      const aluno = await post('/api/alunos', { ...form, cpf: form.cpf.replace(/\D/g, ''), telefone: form.telefone.replace(/\D/g, '') });
      setForm(ALUNO_VAZIO);
      setMsg(`${aluno.nome} cadastrado(a). Agora é só matricular na tela Matrículas.`);
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  function editar(aluno) {
    setEditando(aluno);
    setFormEdicao({ nome: aluno.nome, cpf: mascaraCpf(aluno.cpf), email: aluno.email, telefone: mascaraTelefone(aluno.telefone || ''), dataNascimento: String(aluno.dataNascimento || '').slice(0, 10) });
    setErrosEdicao({});
  }

  async function salvarEdicao(e) {
    e.preventDefault(); setMsg('');
    const erros = validarAlunoForm(formEdicao);
    setErrosEdicao(erros);
    if (Object.keys(erros).length) return;
    setSalvando(true);
    try {
      await put(`/api/alunos/${editando.id}`, { ...formEdicao, cpf: formEdicao.cpf.replace(/\D/g, ''), telefone: formEdicao.telefone.replace(/\D/g, '') });
      setMsg(`Dados de ${formEdicao.nome} atualizados.`);
      setEditando(null);
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  if (erro && !lista) return <EstadoErro mensagem={`Não foi possível carregar os alunos: ${erro}`} aoTentarNovamente={carregar} />;
  return (
    <section className="pagina-suave">
      <h2>Alunos</h2>
      {msg && <p role="status" className="sucesso">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      <form onSubmit={criar} className="bloco-professor" noValidate>
        <h3>Cadastrar aluno</h3>
        <CamposAluno form={form} erros={errosForm} aoMudar={mudarAluno(form, setForm, errosForm, setErrosForm)} idPrefixo="novo-aluno" />
        <button className="primario" type="submit" disabled={salvando}>{salvando ? 'Cadastrando…' : 'Cadastrar aluno'}</button>
      </form>

      {editando && (
        <form onSubmit={salvarEdicao} className="bloco-professor" noValidate>
          <h3>Editar dados de {editando.nome}</h3>
          <CamposAluno form={formEdicao} erros={errosEdicao} aoMudar={mudarAluno(formEdicao, setFormEdicao, errosEdicao, setErrosEdicao)} idPrefixo="editar-aluno" />
          <div className="acoes-linha">
            <button className="primario" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar alterações'}</button>
            <button type="button" onClick={() => setEditando(null)}>Cancelar edição</button>
          </div>
        </form>
      )}

      <div className="filtros">
        <label className="busca">Buscar aluno
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, CPF ou e-mail" />
        </label>
      </div>
      {!lista && <EstadoCarregando texto="Carregando alunos…" />}
      {lista && filtrados.length === 0 && (
        <EstadoVazio titulo={busca ? 'Nenhum aluno encontrado' : 'Nenhum aluno cadastrado ainda'}
          texto={busca ? `Nada encontrado para “${busca}”. Confira a escrita ou limpe a busca.` : 'Use o formulário acima para cadastrar a primeira criança.'} />
      )}
      {filtrados.length > 0 && (
        <TabelaRolavel rotulo="Tabela de alunos">
          <table>
            <thead><tr><th scope="col">Nome</th><th scope="col">Turma(s)</th><th scope="col">Contato do responsável</th><th scope="col">Situação</th><th scope="col">Ações</th></tr></thead>
            <tbody>
              {filtrados.map((a) => {
                const vencidas = vencidasDoAluno(a.id);
                return (
                  <tr key={a.id}>
                    <td><strong>{a.nome}</strong><br /><span className="detalhe-suave">CPF {mascaraCpf(a.cpf)}</span></td>
                    <td>{turmasDoAluno(a.id).join(', ') || 'Sem matrícula ativa'}</td>
                    <td>{a.email}{a.telefone && <><br />{mascaraTelefone(a.telefone)}</>}</td>
                    <td>{vencidas ? <SeloStatusMensalidade status="Vencida" /> : 'Em dia'}{vencidas > 0 && <><br /><span className="detalhe-suave">{vencidas} vencida(s)</span></>}</td>
                    <td><button type="button" onClick={() => editar(a)}>Editar</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TabelaRolavel>
      )}
    </section>
  );
}

export function CursosAdmin() {
  const [cursos, setCursos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [professores, setProfessores] = useState([]);
  const [disciplinas, setDisciplinas] = useState([]);
  const [formCurso, setFormCurso] = useState({ nome: '', descricao: '', cargaHoraria: 480, valorMensalidade: 180 });
  const [editandoCurso, setEditandoCurso] = useState(null);
  const [formTurma, setFormTurma] = useState({ nome: '', periodo: '', cursoId: '', professorId: '' });
  const [formDisc, setFormDisc] = useState({ nome: '', turmaId: '' });
  const [formProf, setFormProf] = useState({ nome: '', email: '', senha: '' });
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    setErro('');
    Promise.all([
      api('/api/cursos').then(setCursos),
      api('/api/turmas').then(setTurmas),
      api('/api/professores').then(setProfessores),
      api('/api/disciplinas').then(setDisciplinas),
    ]).catch((e) => setErro(e.message)).finally(() => setCarregando(false));
  }, []);
  useEffect(carregar, [carregar]);

  function validarCurso() {
    if (formCurso.nome.trim().length < 3) return 'Dê um nome ao curso (pelo menos 3 letras).';
    const carga = Number(formCurso.cargaHoraria);
    if (!Number.isFinite(carga) || carga < 1 || carga > 5000) return 'Confira a carga horária: um número de horas entre 1 e 5000.';
    const valor = Number(formCurso.valorMensalidade);
    if (!Number.isFinite(valor) || valor < 0) return 'Confira a mensalidade: use um valor de R$ 0,00 para cima (0 = gratuito).';
    return '';
  }

  async function salvarCurso(e) {
    e.preventDefault(); setMsg('');
    const problema = validarCurso();
    if (problema) { setErro(problema); return; }
    setErro(''); setSalvando(true);
    const corpo = { nome: formCurso.nome.trim(), descricao: formCurso.descricao, cargaHoraria: Number(formCurso.cargaHoraria), valorMensalidade: Number(formCurso.valorMensalidade) };
    try {
      if (editandoCurso) { await put(`/api/cursos/${editandoCurso.id}`, corpo); setMsg(`Curso “${corpo.nome}” atualizado.`); setEditandoCurso(null); }
      else { await post('/api/cursos', corpo); setMsg(`Curso “${corpo.nome}” criado.`); }
      setFormCurso({ nome: '', descricao: '', cargaHoraria: 480, valorMensalidade: 180 });
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function criarTurma(e) {
    e.preventDefault(); setMsg(''); setErro(''); setSalvando(true);
    try {
      await post('/api/turmas', { ...formTurma, cursoId: Number(formTurma.cursoId), professorId: Number(formTurma.professorId) });
      setMsg(`Turma “${formTurma.nome}” criada.`);
      setFormTurma({ nome: '', periodo: '', cursoId: '', professorId: '' });
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function criarDisciplina(e) {
    e.preventDefault(); setMsg(''); setErro(''); setSalvando(true);
    try {
      await post('/api/disciplinas', { nome: formDisc.nome.trim(), turmaId: Number(formDisc.turmaId) });
      setMsg(`Disciplina “${formDisc.nome.trim()}” adicionada.`);
      setFormDisc({ nome: '', turmaId: '' });
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function criarProfessor(e) {
    e.preventDefault(); setMsg(''); setErro('');
    if (formProf.senha && formProf.senha.length < 8) { setErro('A senha de acesso do professor precisa ter pelo menos 8 caracteres (ou deixe em branco para cadastrar sem acesso).'); return; }
    setSalvando(true);
    try {
      await post('/api/professores', { nome: formProf.nome.trim(), email: formProf.email.trim(), senha: formProf.senha || undefined });
      setMsg(formProf.senha ? `Professor(a) ${formProf.nome.trim()} cadastrado(a) com acesso ao sistema.` : `Professor(a) ${formProf.nome.trim()} cadastrado(a) (sem acesso ao sistema por enquanto).`);
      setFormProf({ nome: '', email: '', senha: '' });
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  const disciplinasDaTurma = (turmaId) => disciplinas.filter((d) => d.turmaId === turmaId);

  return (
    <section className="pagina-suave">
      <h2>Cursos e turmas</h2>
      {msg && <p role="status" className="sucesso">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      {carregando && <EstadoCarregando texto="Carregando cursos e turmas…" />}

      <form onSubmit={salvarCurso} className="bloco-professor">
        <h3>{editandoCurso ? `Editar curso “${editandoCurso.nome}”` : 'Novo curso'}</h3>
        <div className="linha-form">
          <label>Nome do curso<input value={formCurso.nome} onChange={(e) => setFormCurso({ ...formCurso, nome: e.target.value })} required /></label>
          <label>Carga horária (horas)<input type="number" min="1" max="5000" value={formCurso.cargaHoraria} onChange={(e) => setFormCurso({ ...formCurso, cargaHoraria: e.target.value })} /></label>
          <label>Mensalidade (R$)<input type="number" step="0.01" min="0" value={formCurso.valorMensalidade} onChange={(e) => setFormCurso({ ...formCurso, valorMensalidade: e.target.value })} /></label>
        </div>
        <label>Descrição (opcional)<textarea rows="2" value={formCurso.descricao} onChange={(e) => setFormCurso({ ...formCurso, descricao: e.target.value })} /></label>
        <div className="acoes-linha">
          <button className="primario" type="submit" disabled={salvando}>{editandoCurso ? 'Salvar alterações' : 'Criar curso'}</button>
          {editandoCurso && <button type="button" onClick={() => { setEditandoCurso(null); setFormCurso({ nome: '', descricao: '', cargaHoraria: 480, valorMensalidade: 180 }); }}>Cancelar edição</button>}
        </div>
      </form>

      {cursos.length > 0 && (
        <TabelaRolavel rotulo="Tabela de cursos">
          <table>
            <thead><tr><th scope="col">Curso</th><th scope="col">Carga horária</th><th scope="col">Mensalidade</th><th scope="col">Turmas</th><th scope="col">Ações</th></tr></thead>
            <tbody>
              {cursos.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.nome}</strong>{c.descricao && <><br /><span className="detalhe-suave">{c.descricao}</span></>}</td>
                  <td>{c.cargaHoraria}h</td>
                  <td>{Number(c.valorMensalidade) === 0 ? 'Gratuito' : formatarMoeda(c.valorMensalidade)}</td>
                  <td>{turmas.filter((t) => t.cursoId === c.id).length}</td>
                  <td><button type="button" onClick={() => { setEditandoCurso(c); setFormCurso({ nome: c.nome, descricao: c.descricao || '', cargaHoraria: c.cargaHoraria, valorMensalidade: c.valorMensalidade }); }}>Editar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaRolavel>
      )}

      <form onSubmit={criarTurma} className="bloco-professor">
        <h3>Nova turma</h3>
        <div className="linha-form">
          <label>Nome da turma<input value={formTurma.nome} onChange={(e) => setFormTurma({ ...formTurma, nome: e.target.value })} required /></label>
          <label>Período<input value={formTurma.periodo} onChange={(e) => setFormTurma({ ...formTurma, periodo: e.target.value })} placeholder="2026.1" required /></label>
          <label>Curso<select value={formTurma.cursoId} onChange={(e) => setFormTurma({ ...formTurma, cursoId: e.target.value })} required><option value="">Selecione</option>{cursos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
          <label>Professor<select value={formTurma.professorId} onChange={(e) => setFormTurma({ ...formTurma, professorId: e.target.value })} required><option value="">Selecione</option>{professores.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        </div>
        {professores.length === 0 && !carregando && <p className="aviso">Ainda não há professor cadastrado. Cadastre um no formulário abaixo para criar a turma.</p>}
        <button className="primario" type="submit" disabled={salvando}>Criar turma</button>
      </form>

      <form onSubmit={criarProfessor} className="bloco-professor">
        <h3>Novo professor</h3>
        <div className="linha-form">
          <label>Nome<input value={formProf.nome} onChange={(e) => setFormProf({ ...formProf, nome: e.target.value })} required /></label>
          <label>E-mail<input type="email" value={formProf.email} onChange={(e) => setFormProf({ ...formProf, email: e.target.value })} required /></label>
          <label>Senha de acesso (opcional)<input type="password" value={formProf.senha} onChange={(e) => setFormProf({ ...formProf, senha: e.target.value })} autoComplete="new-password" /></label>
        </div>
        <p className="detalhe-suave">Com senha (8+ caracteres), o professor já entra no sistema para fazer chamada e lançar notas. Sem senha, fica só o cadastro.</p>
        <button className="primario" type="submit" disabled={salvando}>Cadastrar professor</button>
      </form>

      <form onSubmit={criarDisciplina} className="bloco-professor">
        <h3>Nova disciplina</h3>
        <div className="linha-form">
          <label>Disciplina<input value={formDisc.nome} onChange={(e) => setFormDisc({ ...formDisc, nome: e.target.value })} required /></label>
          <label>Turma<select value={formDisc.turmaId} onChange={(e) => setFormDisc({ ...formDisc, turmaId: e.target.value })} required><option value="">Selecione</option>{turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></label>
        </div>
        <button className="primario" type="submit" disabled={salvando}>Adicionar disciplina</button>
      </form>

      <h3 className="titulo-secao">Turmas e suas disciplinas</h3>
      {turmas.length === 0 && !carregando
        ? <EstadoVazio titulo="Nenhuma turma criada ainda" texto="Crie um curso e um professor acima, depois monte a primeira turma." />
        : (
          <div className="lista-cartoes">
            {turmas.map((t) => (
              <article key={t.id} className="cartao cartao-boletim">
                <h3>{t.nome}</h3>
                <p>{t.cursoNome} · período {t.periodo} · Prof. {t.professorNome}</p>
                {disciplinasDaTurma(t.id).length
                  ? <p>Disciplinas: {disciplinasDaTurma(t.id).map((d) => d.nome).join(' · ')}</p>
                  : <p className="detalhe-suave">Sem disciplinas ainda. Adicione acima para o professor poder fazer chamada e lançar notas.</p>}
              </article>
            ))}
          </div>
        )}
    </section>
  );
}

export function MatriculasAdmin() {
  const [alunos, setAlunos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [cursos, setCursos] = useState([]);
  const [matriculas, setMatriculas] = useState(null);
  const [modo, setModo] = useState('existente');
  const [buscaAluno, setBuscaAluno] = useState('');
  const [alunoId, setAlunoId] = useState('');
  const [formNovo, setFormNovo] = useState(ALUNO_VAZIO);
  const [errosNovo, setErrosNovo] = useState({});
  const [turmaId, setTurmaId] = useState('');
  const [diaVencimento, setDiaVencimento] = useState(10);
  const [gerarAgora, setGerarAgora] = useState(true);
  const [quantidade, setQuantidade] = useState(6);
  const [erro, setErro] = useState('');
  const [resultado, setResultado] = useState(null);
  const [matriculaSemMensalidades, setMatriculaSemMensalidades] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState('Ativa');
  const [buscaLista, setBuscaLista] = useState('');

  const carregar = useCallback(() => {
    api('/api/alunos?tamanho=100').then((r) => setAlunos(r.itens)).catch((e) => setErro(e.message));
    api('/api/turmas').then(setTurmas).catch(() => {});
    api('/api/cursos').then(setCursos).catch(() => {});
    api('/api/matriculas?tamanho=100').then((r) => setMatriculas(r.itens)).catch((e) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  const alunosFiltrados = useMemo(() => {
    const termo = buscaAluno.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    return alunos.filter((a) => !termo || a.nome.toLowerCase().includes(termo) || (digitos && a.cpf.includes(digitos)));
  }, [alunos, buscaAluno]);

  const turmaEscolhida = turmas.find((t) => t.id === Number(turmaId));
  const cursoDaTurma = cursos.find((c) => c.id === turmaEscolhida?.cursoId);
  const previa = cursoDaTurma ? primeiraMensalidadePreview({ valorMensalidade: cursoDaTurma.valorMensalidade, diaVencimento }) : null;
  const alunoEscolhido = alunos.find((a) => a.id === Number(alunoId));
  const duplicada = modo === 'existente' && alunoId && turmaId
    ? (matriculas || []).find((m) => m.alunoId === Number(alunoId) && m.turmaId === Number(turmaId) && m.status === 'Ativa')
    : null;

  async function gerarMensalidadesDe(matriculaId) {
    const inicio = primeiraMensalidadePreview({ valorMensalidade: 0, diaVencimento });
    return post('/api/mensalidades/gerar', { matriculaId, anoInicio: inicio.competenciaAno, mesInicio: inicio.competenciaMes, quantidade: Number(quantidade) });
  }

  async function matricular(e) {
    e.preventDefault();
    setErro(''); setResultado(null);
    const dia = Number(diaVencimento);
    if (!turmaId) { setErro('Escolha a turma da matrícula.'); return; }
    if (!Number.isInteger(dia) || dia < 1 || dia > 28) { setErro('O dia do vencimento precisa ser de 1 a 28.'); return; }
    if (duplicada) { setErro(`${alunoEscolhido?.nome} já tem matrícula ativa em ${turmaEscolhida?.nome}. Para mudar de turma, tranque a matrícula atual na lista abaixo.`); return; }
    let idAluno = Number(alunoId);
    let nomeAluno = alunoEscolhido?.nome;
    setSalvando(true);
    try {
      if (modo === 'novo') {
        const erros = validarAlunoForm(formNovo);
        setErrosNovo(erros);
        if (Object.keys(erros).length) { setSalvando(false); return; }
        const cpfDigitos = formNovo.cpf.replace(/\D/g, '');
        if (alunos.some((a) => a.cpf === cpfDigitos)) {
          setErrosNovo({ cpf: 'Já existe aluno com este CPF. Use “Aluno já cadastrado” e busque pelo CPF.' });
          setSalvando(false); return;
        }
        const criado = await post('/api/alunos', { ...formNovo, cpf: cpfDigitos, telefone: formNovo.telefone.replace(/\D/g, '') });
        idAluno = criado.id; nomeAluno = criado.nome;
      } else if (!idAluno) {
        setErro('Busque e escolha o aluno para matricular.'); setSalvando(false); return;
      }
      const matricula = await post('/api/matriculas', { alunoId: idAluno, turmaId: Number(turmaId), diaVencimento: dia });
      let textoMensalidades = 'Mensalidades ainda não geradas: gere na tela Financeiro quando quiser.';
      if (gerarAgora) {
        try {
          const r = await gerarMensalidadesDe(matricula.id);
          textoMensalidades = `${r.criadas} mensalidade(s) gerada(s)${previa ? `, a primeira de ${formatarMoeda(previa.valor)} vencendo em ${formatarData(previa.vencimento)}` : ''}.`;
          setMatriculaSemMensalidades(null);
        } catch (errGerar) {
          textoMensalidades = `A matrícula foi feita, mas as mensalidades não foram geradas (${errGerar.message}). Use o botão abaixo para tentar de novo.`;
          setMatriculaSemMensalidades(matricula.id);
        }
      }
      setResultado({ nomeAluno, turmaNome: turmaEscolhida?.nome, textoMensalidades });
      setFormNovo(ALUNO_VAZIO); setAlunoId(''); setBuscaAluno('');
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function tentarGerarDeNovo() {
    if (!matriculaSemMensalidades) return;
    setSalvando(true);
    try {
      const r = await gerarMensalidadesDe(matriculaSemMensalidades);
      setResultado((atual) => ({ ...atual, textoMensalidades: `${r.criadas} mensalidade(s) gerada(s) agora.` }));
      setMatriculaSemMensalidades(null);
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function mudarStatus(m, status) {
    const acao = { Trancada: 'trancar', Concluida: 'concluir', Ativa: 'reativar' }[status];
    if (!window.confirm(`Deseja ${acao} a matrícula de ${m.alunoNome} em ${m.turmaNome}?`)) return;
    try { await patch(`/api/matriculas/${m.id}/status`, { status }); carregar(); }
    catch (err) { setErro(err.message); }
  }

  const matriculasFiltradas = useMemo(() => (matriculas || []).filter((m) => {
    const termo = buscaLista.trim().toLowerCase();
    return (filtroStatus === 'Todas' || m.status === filtroStatus)
      && (!termo || m.alunoNome.toLowerCase().includes(termo) || m.turmaNome.toLowerCase().includes(termo));
  }), [matriculas, filtroStatus, buscaLista]);

  return (
    <section className="pagina-suave">
      <h2>Matrículas</h2>
      <p>Matrícula rápida: escolha a criança (ou cadastre na hora), a turma e o dia do vencimento. As mensalidades já podem sair geradas.</p>
      {erro && <p role="alert" className="erro">{erro}</p>}
      {resultado && (
        <div className="sucesso" role="status">
          <p><strong>{resultado.nomeAluno}</strong> matriculado(a) em <strong>{resultado.turmaNome}</strong>. {resultado.textoMensalidades}</p>
          {matriculaSemMensalidades && <button type="button" onClick={tentarGerarDeNovo} disabled={salvando}>Gerar as mensalidades agora</button>}
        </div>
      )}

      <form onSubmit={matricular} className="bloco-professor" noValidate>
        <h3>Matrícula rápida</h3>
        <div className="modo-matricula" role="group" aria-label="Tipo de matrícula">
          <button type="button" aria-pressed={modo === 'existente'} className={modo === 'existente' ? 'primario' : ''} onClick={() => setModo('existente')}>Aluno já cadastrado</button>
          <button type="button" aria-pressed={modo === 'novo'} className={modo === 'novo' ? 'primario' : ''} onClick={() => setModo('novo')}>Aluno novo (cadastrar e matricular)</button>
        </div>

        {modo === 'existente' ? (
          <>
            <label>Buscar aluno por nome ou CPF
              <input value={buscaAluno} onChange={(e) => setBuscaAluno(e.target.value)} placeholder="Ex.: Maria ou 529.982" />
            </label>
            {alunosFiltrados.length === 0
              ? <p className="detalhe-suave">Nenhum aluno encontrado. Se a criança ainda não tem cadastro, use “Aluno novo”.</p>
              : (
                <ul className="lista-selecao" aria-label="Alunos encontrados">
                  {alunosFiltrados.slice(0, 8).map((a) => (
                    <li key={a.id}>
                      <button type="button" aria-pressed={Number(alunoId) === a.id} onClick={() => setAlunoId(String(a.id))}>
                        {a.nome} · CPF {mascaraCpf(a.cpf)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            {alunoEscolhido && <p role="status">Aluno escolhido: <strong>{alunoEscolhido.nome}</strong></p>}
          </>
        ) : (
          <CamposAluno form={formNovo} erros={errosNovo} aoMudar={mudarAluno(formNovo, setFormNovo, errosNovo, setErrosNovo)} idPrefixo="matricula-novo" />
        )}

        <div className="linha-form">
          <label>Turma
            <select value={turmaId} onChange={(e) => setTurmaId(e.target.value)} required>
              <option value="">Selecione</option>
              {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome} — {t.cursoNome}</option>)}
            </select>
          </label>
          <label>Dia do vencimento (1 a 28)
            <input type="number" min="1" max="28" value={diaVencimento} onChange={(e) => setDiaVencimento(e.target.value)} required />
          </label>
          <label className="check">
            <input type="checkbox" checked={gerarAgora} onChange={(e) => setGerarAgora(e.target.checked)} />
            Gerar as mensalidades agora
          </label>
          {gerarAgora && (
            <label>Quantidade
              <select value={quantidade} onChange={(e) => setQuantidade(e.target.value)}>
                <option value="1">1 mensalidade</option>
                <option value="3">3 mensalidades</option>
                <option value="6">6 mensalidades</option>
                <option value="12">12 mensalidades</option>
              </select>
            </label>
          )}
        </div>

        {duplicada && <p role="alert" className="erro">{alunoEscolhido?.nome} já tem matrícula ativa nesta turma.</p>}
        {previa && turmaEscolhida && (
          <div className="previa-matricula" role="status">
            <p><strong>Resumo:</strong> {turmaEscolhida.nome} ({turmaEscolhida.cursoNome}) · Prof. {turmaEscolhida.professorNome}</p>
            <p>Mensalidade de <strong>{formatarMoeda(previa.valor)}</strong>, vencendo todo dia {Number(diaVencimento) || 10}. Primeira: <strong>{formatarData(previa.vencimento)}</strong> (competência {nomeDoMes(previa.competenciaAno, previa.competenciaMes)}).</p>
          </div>
        )}
        <button className="primario grande" type="submit" disabled={salvando || !!duplicada}>
          {salvando ? 'Matriculando…' : modo === 'novo' ? 'Cadastrar e matricular' : 'Matricular'}
        </button>
      </form>

      <h3 className="titulo-secao">Matrículas registradas</h3>
      <div className="chips-filtro" role="group" aria-label="Filtrar por situação">
        {['Ativa', 'Trancada', 'Concluida', 'Todas'].map((s) => (
          <button key={s} type="button" className="chip-filtro" aria-pressed={filtroStatus === s} onClick={() => setFiltroStatus(s)}>
            {s === 'Todas' ? 'Todas' : rotuloStatusMatricula(s)}
          </button>
        ))}
      </div>
      <div className="filtros">
        <label className="busca">Buscar na lista
          <input value={buscaLista} onChange={(e) => setBuscaLista(e.target.value)} placeholder="Nome do aluno ou da turma" />
        </label>
      </div>
      {!matriculas && <EstadoCarregando texto="Carregando matrículas…" />}
      {matriculas && matriculasFiltradas.length === 0 && (
        <EstadoVazio titulo="Nenhuma matrícula aqui" texto="Nada encontrado com esse filtro. Troque a situação acima ou faça uma matrícula rápida." />
      )}
      {matriculasFiltradas.length > 0 && (
        <TabelaRolavel rotulo="Tabela de matrículas">
          <table>
            <thead><tr><th scope="col">Aluno</th><th scope="col">Turma</th><th scope="col">Situação</th><th scope="col">Vencimento</th><th scope="col">Ações</th></tr></thead>
            <tbody>
              {matriculasFiltradas.map((m) => (
                <tr key={m.id}>
                  <td>{m.alunoNome}</td>
                  <td>{m.turmaNome}</td>
                  <td>{rotuloStatusMatricula(m.status)}</td>
                  <td>dia {m.diaVencimento}</td>
                  <td>
                    <div className="acoes-linha">
                      {m.status === 'Ativa' && <><button type="button" onClick={() => mudarStatus(m, 'Trancada')}>Trancar</button><button type="button" onClick={() => mudarStatus(m, 'Concluida')}>Concluir</button></>}
                      {m.status === 'Trancada' && <><button type="button" onClick={() => mudarStatus(m, 'Ativa')}>Reativar</button><button type="button" onClick={() => mudarStatus(m, 'Concluida')}>Concluir</button></>}
                      {m.status === 'Concluida' && <span className="detalhe-suave">Curso concluído</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaRolavel>
      )}
    </section>
  );
}

function FormBaixa({ mensalidade, aoConfirmar, aoCancelar, salvando }) {
  const [forma, setForma] = useState('Pix');
  const [dataPagamento, setDataPagamento] = useState(dataLocalIso());
  const [observacao, setObservacao] = useState('');
  return (
    <form
      className="form-baixa"
      onSubmit={(e) => { e.preventDefault(); aoConfirmar(mensalidade, { forma, dataPagamento, observacao }); }}
    >
      <strong>Registrar pagamento de {mensalidade.alunoNome} — {formatarMoeda(mensalidade.valor)}</strong>
      <div className="linha-form">
        <label>Forma de pagamento
          <select value={forma} onChange={(e) => setForma(e.target.value)}>
            {FORMAS_PAGAMENTO.map((f) => <option key={f} value={f}>{rotuloFormaPagamento(f)}</option>)}
          </select>
        </label>
        <label>Data do pagamento
          <input type="date" value={dataPagamento} max={dataLocalIso()} onChange={(e) => setDataPagamento(e.target.value)} required />
        </label>
        <label>Observação (opcional)
          <input value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: comprovante no WhatsApp" />
        </label>
      </div>
      <div className="acoes-linha">
        <button className="primario" type="submit" disabled={salvando}>{salvando ? 'Registrando…' : 'Confirmar pagamento'}</button>
        <button type="button" onClick={aoCancelar}>Voltar</button>
      </div>
    </form>
  );
}

export function FinanceiroAdmin() {
  const [lista, setLista] = useState(null);
  const [inadimplentes, setInadimplentes] = useState([]);
  const [matriculas, setMatriculas] = useState([]);
  const [gerar, setGerar] = useState({ matriculaId: '', anoInicio: new Date().getFullYear(), mesInicio: new Date().getMonth() + 1, quantidade: 6 });
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const [baixaId, setBaixaId] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState('Todas');
  const [busca, setBusca] = useState('');

  const carregar = useCallback(() => {
    setErro('');
    api('/api/mensalidades?tamanho=100').then((r) => setLista(r.itens)).catch((e) => setErro(e.message));
    api('/api/mensalidades/inadimplentes').then(setInadimplentes).catch((e) => setErro(e.message));
    api('/api/matriculas?tamanho=100').then((r) => setMatriculas(r.itens)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  const hoje = dataLocalIso();
  const resumo = useMemo(() => resumoMensalidades(lista || [], hoje), [lista, hoje]);
  const recebidoMes = useMemo(() => (lista || [])
    .filter((m) => m.status === 'Paga' && m.dataPagamento && String(m.dataPagamento).slice(0, 7) === hoje.slice(0, 7))
    .reduce((s, m) => s + Number(m.valor || 0), 0), [lista, hoje]);
  const grupos = useMemo(() => agruparInadimplentes(inadimplentes), [inadimplentes]);

  const filtradas = useMemo(() => (lista || []).filter((m) => {
    const termo = busca.trim().toLowerCase();
    return (filtroStatus === 'Todas' || m.status === filtroStatus)
      && (!termo || m.alunoNome.toLowerCase().includes(termo));
  }), [lista, filtroStatus, busca]);

  async function gerarMensalidades(e) {
    e.preventDefault(); setMsg(''); setErro(''); setSalvando(true);
    try {
      const r = await post('/api/mensalidades/gerar', { matriculaId: Number(gerar.matriculaId), anoInicio: Number(gerar.anoInicio), mesInicio: Number(gerar.mesInicio), quantidade: Number(gerar.quantidade) });
      setMsg(`${r.criadas} mensalidade(s) gerada(s), ${r.existentes} já existia(m).`);
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function confirmarBaixa(mensalidade, dados) {
    setMsg(''); setErro(''); setSalvando(true);
    try {
      await post(`/api/mensalidades/${mensalidade.id}/registrar-pagamento`, dados);
      setMsg(`Pagamento de ${mensalidade.alunoNome} registrado (${rotuloFormaPagamento(dados.forma)}).`);
      setBaixaId(null);
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function cancelar(mensalidade) {
    if (!window.confirm(`Cancelar a mensalidade de ${mensalidade.alunoNome} (${String(mensalidade.competenciaMes).padStart(2, '0')}/${mensalidade.competenciaAno}, ${formatarMoeda(mensalidade.valor)})? Ela deixa de ser cobrada.`)) return;
    setSalvando(true);
    try {
      await post(`/api/mensalidades/${mensalidade.id}/cancelar`, {});
      setMsg('Mensalidade cancelada.');
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function copiarLembrete(grupo) {
    const texto = textoLembreteCobranca({ alunoNome: grupo.alunoNome, itens: grupo.itens, total: grupo.total });
    let copiou = false;
    try {
      await navigator.clipboard.writeText(texto);
      copiou = true;
    } catch { copiou = false; }
    try {
      await Promise.all(grupo.itens.map((m) => post(`/api/mensalidades/${m.id}/lembrete`, { canal: 'WhatsApp' })));
      setMsg(copiou
        ? `Lembrete de ${grupo.alunoNome} copiado e registrado. Cole no WhatsApp da família${grupo.telefoneResponsavel ? ` (${mascaraTelefone(grupo.telefoneResponsavel)})` : ''}.`
        : `Lembrete registrado, mas a cópia automática falhou neste navegador. Texto: ${texto}`);
      carregar();
    } catch (err) {
      setMsg(copiou
        ? `Lembrete copiado para colar no WhatsApp. O registro do lembrete falhou (${err.message}); o texto já está copiado.`
        : `Não foi possível copiar nem registrar (${err.message}).`);
    }
  }

  const matriculaGerar = matriculas.find((m) => m.id === Number(gerar.matriculaId));

  return (
    <section className="pagina-suave">
      <h2>Financeiro</h2>
      {msg && <p role="status" className="sucesso">{msg}</p>}
      {erro && lista && <p role="alert" className="erro">{erro}</p>}
      {!lista && !erro && <EstadoCarregando texto="Carregando o financeiro…" />}
      {erro && !lista && <EstadoErro mensagem={`Não foi possível carregar o financeiro: ${erro}`} aoTentarNovamente={carregar} />}

      {lista && (
        <>
          <div className="grade">
            <div className="cartao cartao-inadimplencia"><strong>{formatarMoeda(resumo.totalVencido)}</strong><span>Em atraso ({resumo.vencidas.length} mensalidade(s))</span></div>
            <div className="cartao"><strong>{formatarMoeda(resumo.totalVencemEm7Dias)}</strong><span>Vencem em até 7 dias ({resumo.vencemEm7Dias.length})</span></div>
            <div className="cartao"><strong>{formatarMoeda(resumo.totalAberto)}</strong><span>Total em aberto</span></div>
            <div className="cartao"><strong>{formatarMoeda(recebidoMes)}</strong><span>Recebido neste mês</span></div>
          </div>

          <h3 className="titulo-secao">Quem está em atraso (cobrar agora)</h3>
          {grupos.length === 0
            ? <EstadoVazio titulo="Nenhuma mensalidade vencida" texto="Que bom: todas as famílias estão em dia no momento." />
            : (
              <div className="lista-cartoes">
                {grupos.map((g) => (
                  <article key={g.alunoId ?? g.alunoNome} className="cartao cartao-inadimplente">
                    <header>
                      <div>
                        <h3>{g.alunoNome}</h3>
                        <p className="detalhe-suave">
                          {g.telefoneResponsavel ? `WhatsApp do responsável: ${mascaraTelefone(g.telefoneResponsavel)}` : 'Sem telefone do responsável no cadastro'}
                          {' · '}em atraso desde {formatarData(g.vencimentoMaisAntigo)} (há {g.maiorAtrasoDias} dia(s))
                          {g.ultimoLembreteEm ? ` · último lembrete em ${formatarDataHora(g.ultimoLembreteEm)}` : ' · nenhum lembrete registrado'}
                        </p>
                      </div>
                      <span className="total-devido">{formatarMoeda(g.total)}</span>
                    </header>
                    <ul className="itens-devidos">
                      {g.itens.map((m) => (
                        <li key={m.id}>
                          <span>Mês {String(m.competenciaMes).padStart(2, '0')}/{m.competenciaAno} · {formatarMoeda(m.valor)} · {descricaoVencimento({ ...m, status: 'Vencida' }, hoje)}</span>
                          <button type="button" onClick={() => setBaixaId(baixaId === `card-${m.id}` ? null : `card-${m.id}`)}>Registrar pagamento</button>
                          {baixaId === `card-${m.id}` && (
                            <FormBaixa mensalidade={{ ...m, alunoNome: g.alunoNome }} salvando={salvando} aoCancelar={() => setBaixaId(null)} aoConfirmar={confirmarBaixa} />
                          )}
                        </li>
                      ))}
                    </ul>
                    <div className="acoes-linha">
                      <button type="button" className="primario" onClick={() => copiarLembrete(g)}>Copiar lembrete para o WhatsApp</button>
                    </div>
                  </article>
                ))}
              </div>
            )}

          <h3 className="titulo-secao">Todas as mensalidades</h3>
          <div className="chips-filtro" role="group" aria-label="Filtrar por situação">
            {['Todas', 'Vencida', 'Pendente', 'Paga', 'Cancelada'].map((s) => (
              <button key={s} type="button" className="chip-filtro" aria-pressed={filtroStatus === s} onClick={() => setFiltroStatus(s)}>
                {s === 'Todas' ? 'Todas' : s === 'Pendente' ? 'A vencer' : s}
              </button>
            ))}
          </div>
          <div className="filtros">
            <label className="busca">Buscar por aluno
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome da criança" />
            </label>
          </div>
          {filtradas.length === 0
            ? <EstadoVazio titulo="Nenhuma mensalidade aqui" texto="Nada encontrado com esse filtro. Gere mensalidades no formulário abaixo ou troque o filtro." />
            : (
              <TabelaRolavel rotulo="Tabela de mensalidades">
                <table>
                  <thead><tr><th scope="col">Aluno</th><th scope="col">Mês</th><th scope="col">Valor</th><th scope="col">Vencimento</th><th scope="col">Situação</th><th scope="col">Ações</th></tr></thead>
                  <tbody>
                    {filtradas.map((m) => (
                      <React.Fragment key={m.id}>
                        <tr>
                          <td>{m.alunoNome}</td>
                          <td>{String(m.competenciaMes).padStart(2, '0')}/{m.competenciaAno}</td>
                          <td>{formatarMoeda(m.valor)}</td>
                          <td>{formatarData(m.vencimento)}</td>
                          <td><SeloStatusMensalidade status={m.status} /><br /><span className="detalhe-suave">{descricaoVencimento(m, hoje)}</span></td>
                          <td>
                            {m.status !== 'Paga' && m.status !== 'Cancelada' && (
                              <div className="acoes-linha">
                                <button type="button" onClick={() => setBaixaId(baixaId === `tab-${m.id}` ? null : `tab-${m.id}`)}>Registrar pagamento</button>
                                <button type="button" onClick={() => cancelar(m)} disabled={salvando}>Cancelar</button>
                              </div>
                            )}
                            {m.status === 'Paga' && <span className="detalhe-suave">{m.formaPagamento ? rotuloFormaPagamento(m.formaPagamento) : 'Pago'}</span>}
                          </td>
                        </tr>
                        {baixaId === `tab-${m.id}` && (
                          <tr><td colSpan="6"><FormBaixa mensalidade={m} salvando={salvando} aoCancelar={() => setBaixaId(null)} aoConfirmar={confirmarBaixa} /></td></tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </TabelaRolavel>
            )}

          <h3 className="titulo-secao">Gerar mensalidades</h3>
          <form onSubmit={gerarMensalidades} className="bloco-professor">
            <div className="linha-form">
              <label>Matrícula ativa
                <select value={gerar.matriculaId} onChange={(e) => setGerar({ ...gerar, matriculaId: e.target.value })} required>
                  <option value="">Selecione</option>
                  {matriculas.filter((m) => m.status === 'Ativa').map((m) => <option key={m.id} value={m.id}>{m.alunoNome} — {m.turmaNome}</option>)}
                </select>
              </label>
              <label>Mês inicial<input type="number" min="1" max="12" value={gerar.mesInicio} onChange={(e) => setGerar({ ...gerar, mesInicio: e.target.value })} required /></label>
              <label>Ano<input type="number" value={gerar.anoInicio} onChange={(e) => setGerar({ ...gerar, anoInicio: e.target.value })} required /></label>
              <label>Quantidade<input type="number" min="1" max="24" value={gerar.quantidade} onChange={(e) => setGerar({ ...gerar, quantidade: e.target.value })} required /></label>
            </div>
            {matriculaGerar && <p className="detalhe-suave">Vencimento todo dia {matriculaGerar.diaVencimento}. Meses que já existem são mantidos, sem duplicar.</p>}
            <button className="primario" type="submit" disabled={salvando}>{salvando ? 'Gerando…' : 'Gerar mensalidades'}</button>
          </form>
        </>
      )}
    </section>
  );
}

function intervaloAmploEventos() {
  const hoje = new Date();
  const de = new Date(hoje); de.setFullYear(de.getFullYear() - 1);
  const ate = new Date(hoje); ate.setFullYear(ate.getFullYear() + 2);
  return { de: dataLocalIso(de), ate: dataLocalIso(ate) };
}

export function EventosAdmin() {
  const [eventos, setEventos] = useState(null);
  const [turmas, setTurmas] = useState([]);
  const vazio = { titulo: '', descricao: '', data: '', hora: '', local: '', tipo: 'AulaEspecial', turmaId: '' };
  const [form, setForm] = useState(vazio);
  const [editandoId, setEditandoId] = useState(null);
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    const { de, ate } = intervaloAmploEventos();
    api(`/api/eventos?de=${de}&ate=${ate}`)
      .then((lista) => setEventos([...lista].sort((a, b) => String(a.data).localeCompare(String(b.data)))))
      .catch((e) => setErro(e.message));
    api('/api/turmas').then(setTurmas).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  function corpoDoForm() {
    return {
      titulo: form.titulo, descricao: form.descricao, data: form.data,
      hora: form.hora || null, local: form.local, tipo: form.tipo,
      turmaId: form.turmaId ? Number(form.turmaId) : null,
    };
  }

  async function salvar(e) {
    e.preventDefault();
    setErro(''); setMsg(''); setSalvando(true);
    try {
      if (editandoId) { await put(`/api/eventos/${editandoId}`, corpoDoForm()); setMsg('Evento atualizado.'); }
      else { await post('/api/eventos', corpoDoForm()); setMsg('Evento criado.'); }
      setForm(vazio); setEditandoId(null); carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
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
    try { await del(`/api/eventos/${evento.id}`); setMsg('Evento excluído.'); carregar(); }
    catch (err) { setErro(err.message); }
  }

  const dataPassada = form.data && form.data < dataLocalIso();

  return (
    <section className="pagina-suave">
      <h2>Eventos</h2>
      {msg && <p role="status" className="sucesso">{msg}</p>}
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
        {dataPassada && <p className="aviso" role="note">Atenção: esta data já passou. Eventos passados ficam no histórico, mas não aparecem como “próximos eventos” para as famílias.</p>}
        <div className="acoes-linha">
          <button className="primario" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : editandoId ? 'Salvar alterações' : 'Criar evento'}</button>
          {editandoId && <button type="button" onClick={() => { setForm(vazio); setEditandoId(null); }}>Cancelar edição</button>}
        </div>
      </form>

      <h3 className="titulo-secao">Eventos cadastrados</h3>
      {!eventos && !erro && <EstadoCarregando texto="Carregando eventos…" />}
      {eventos && eventos.length === 0 && <EstadoVazio titulo="Nenhum evento cadastrado" texto="Crie o primeiro evento no formulário acima: cultinhos, reuniões de pais e apresentações aparecem no calendário das famílias." />}
      {eventos && eventos.length > 0 && (
        <TabelaRolavel rotulo="Tabela de eventos">
          <table>
            <thead><tr><th scope="col">Data</th><th scope="col">Título</th><th scope="col">Tipo</th><th scope="col">Turma</th><th scope="col">Ações</th></tr></thead>
            <tbody>
              {eventos.map((ev) => (
                <tr key={ev.id}>
                  <td>{formatarData(ev.data)}{ev.hora ? ` às ${String(ev.hora).slice(0, 5)}` : ''}</td>
                  <td>{ev.titulo}</td>
                  <td>{rotuloTipoEvento(ev.tipo)}</td>
                  <td>{ev.turmaNome || 'Todas'}</td>
                  <td>
                    <div className="acoes-linha">
                      <button type="button" onClick={() => editar(ev)}>Editar</button>
                      <button type="button" onClick={() => excluir(ev)}>Excluir</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaRolavel>
      )}
    </section>
  );
}

export function AvisosAdmin() {
  const [avisos, setAvisos] = useState(null);
  const [turmas, setTurmas] = useState([]);
  const [form, setForm] = useState({ turmaId: '', titulo: '', texto: '' });
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    api('/api/avisos').then(setAvisos).catch((e) => setErro(e.message));
    api('/api/turmas').then(setTurmas).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  async function publicar(e) {
    e.preventDefault();
    setErro(''); setMsg(''); setSalvando(true);
    try {
      await post('/api/avisos', { titulo: form.titulo.trim(), texto: form.texto.trim(), turmaId: form.turmaId ? Number(form.turmaId) : null });
      setForm({ turmaId: '', titulo: '', texto: '' });
      setMsg('Aviso publicado no mural das famílias.');
      carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  async function excluir(aviso) {
    if (!window.confirm(`Excluir o aviso “${aviso.titulo}”?`)) return;
    try { await del(`/api/avisos/${aviso.id}`); setMsg('Aviso excluído.'); carregar(); }
    catch (err) { setErro(err.message); }
  }

  return (
    <section className="pagina-suave">
      <h2>Avisos</h2>
      {msg && <p role="status" className="sucesso">{msg}</p>}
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
        <button className="primario grande" type="submit" disabled={salvando}>{salvando ? 'Publicando…' : 'Publicar aviso'}</button>
      </form>

      <h3 className="titulo-secao">Avisos publicados</h3>
      {!avisos && !erro && <EstadoCarregando texto="Carregando avisos…" />}
      {avisos && avisos.length === 0 && <EstadoVazio titulo="Nenhum aviso publicado" texto="Publique o primeiro recado acima: ele aparece no mural e na tela inicial das famílias." />}
      {avisos && avisos.length > 0 && <div className="lista-cartoes">{avisos.map((av) => <CartaoAviso key={av.id} aviso={av} aoExcluir={excluir} />)}</div>}
    </section>
  );
}

export function MateriaisAdmin() {
  const [materiais, setMateriais] = useState(null);
  const [turmas, setTurmas] = useState([]);
  const vazio = { titulo: '', descricao: '', tipo: 'Pdf', url: '', turmaId: '' };
  const [form, setForm] = useState(vazio);
  const [editandoId, setEditandoId] = useState(null);
  const [erro, setErro] = useState('');
  const [erroUrl, setErroUrl] = useState('');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    api('/api/materiais').then(setMateriais).catch((e) => setErro(e.message));
    api('/api/turmas').then(setTurmas).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  function validarUrl(url) {
    const u = String(url || '').trim();
    if (!u) return 'Informe o endereço do material (link ou caminho do arquivo).';
    if (u.startsWith('/')) return u.length > 1 ? '' : 'Confira o caminho do arquivo (ex.: /materiais/colorir-arca-de-noe.pdf).';
    if (/^https?:\/\/[^\s]+\.[^\s]+/.test(u)) return '';
    return 'Confira o endereço: use um link completo (https://…) ou o caminho do arquivo (/materiais/arquivo.pdf).';
  }

  function corpoDoForm() {
    return {
      titulo: form.titulo.trim(), descricao: form.descricao, tipo: form.tipo, url: form.url.trim(),
      turmaId: form.turmaId ? Number(form.turmaId) : null,
    };
  }

  async function salvar(e) {
    e.preventDefault();
    setErro(''); setMsg('');
    const problema = validarUrl(form.url);
    setErroUrl(problema);
    if (problema) return;
    setSalvando(true);
    try {
      if (editandoId) { await put(`/api/materiais/${editandoId}`, corpoDoForm()); setMsg('Material atualizado.'); }
      else { await post('/api/materiais', corpoDoForm()); setMsg('Material criado e já visível para as famílias.'); }
      setForm(vazio); setEditandoId(null); carregar();
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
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
    try { await del(`/api/materiais/${material.id}`); setMsg('Material excluído.'); carregar(); }
    catch (err) { setErro(err.message); }
  }

  return (
    <section className="pagina-suave">
      <h2>Materiais</h2>
      {msg && <p role="status" className="sucesso">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      <form onSubmit={salvar} className="bloco-professor" noValidate>
        <h3>{editandoId ? 'Editar material' : 'Novo material'}</h3>
        <label>Título<input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} required /></label>
        <label>Descrição<textarea rows="3" value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></label>
        <div className="linha-form">
          <label>Tipo
            <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
              {TIPOS_MATERIAL.map((t) => <option key={t} value={t}>{rotuloTipoMaterial(t)}</option>)}
            </select>
          </label>
          <label>Endereço (link ou caminho)
            <input value={form.url} aria-invalid={!!erroUrl} aria-describedby={erroUrl ? 'erro-url-material' : undefined}
              onChange={(e) => { setForm({ ...form, url: e.target.value }); setErroUrl(''); }} placeholder="/materiais/colorir-arca-de-noe.pdf" required />
            {erroUrl && <span id="erro-url-material" className="campo-erro">{erroUrl}</span>}
          </label>
          <label>Turma
            <select value={form.turmaId} onChange={(e) => setForm({ ...form, turmaId: e.target.value })}>
              <option value="">Todas as turmas</option>
              {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </label>
        </div>
        <div className="acoes-linha">
          <button className="primario" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : editandoId ? 'Salvar alterações' : 'Criar material'}</button>
          {editandoId && <button type="button" onClick={() => { setForm(vazio); setEditandoId(null); }}>Cancelar edição</button>}
        </div>
      </form>

      <h3 className="titulo-secao">Materiais cadastrados</h3>
      {!materiais && !erro && <EstadoCarregando texto="Carregando materiais…" />}
      {materiais && materiais.length === 0 && <EstadoVazio titulo="Nenhum material cadastrado" texto="Adicione atividades para imprimir, vídeos e leituras: as famílias acessam na tela Materiais." />}
      {materiais && materiais.length > 0 && (
        <TabelaRolavel rotulo="Tabela de materiais">
          <table>
            <thead><tr><th scope="col">Título</th><th scope="col">Tipo</th><th scope="col">Turma</th><th scope="col">Endereço</th><th scope="col">Ações</th></tr></thead>
            <tbody>
              {materiais.map((m) => (
                <tr key={m.id}>
                  <td>{m.titulo}</td>
                  <td>{rotuloTipoMaterial(m.tipo)}</td>
                  <td>{m.turmaNome || 'Todas'}</td>
                  <td>{m.url}</td>
                  <td>
                    <div className="acoes-linha">
                      <button type="button" onClick={() => editar(m)}>Editar</button>
                      <button type="button" onClick={() => excluir(m)}>Excluir</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaRolavel>
      )}
    </section>
  );
}
