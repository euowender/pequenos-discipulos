import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, put } from '../api.js';
import {
  dataLocalIso, descricaoVencimento, emailValido, formatarMoeda, formatarData, formatarNota,
  frequenciaPercentual, formatarPercentual, mascaraCpf, mascaraTelefone, nomeDoMes,
  resumoMensalidades, rotuloSituacaoNota, situacaoNota, telefoneValido,
} from '../util.js';
import { EstadoCarregando, EstadoErro, EstadoVazio, SeloStatusMensalidade, FormularioTrocarSenha } from './compartilhados.jsx';
import { VERSICULO, VERSICULO_REF, CONTATO_SECRETARIA } from '../marca.js';
import pomba400 from '../assets/otimizadas/pomba-oliveira-400.webp.b64';
import pomba640 from '../assets/otimizadas/pomba-oliveira-640.webp.b64';
import cordeirinho400 from '../assets/otimizadas/cordeirinho-livro-400.webp.b64';
import cordeirinho640 from '../assets/otimizadas/cordeirinho-livro-640.webp.b64';

const ICONES_SITUACAO = { Aprovado: '★', Recuperação: '◐', Reprovado: '▲', 'Sem notas': '—' };

function SeloSituacao({ media }) {
  const situacao = situacaoNota(media);
  const classe = { Aprovado: 'selo-aprovado', Recuperação: 'selo-recuperacao', Reprovado: 'selo-reprovado', 'Sem notas': 'selo-semnotas' }[situacao];
  return (
    <span className={`selo-situacao ${classe}`}>
      <span aria-hidden="true">{ICONES_SITUACAO[situacao]}</span>
      {rotuloSituacaoNota(media)}
    </span>
  );
}

export function BoletimAluno() {
  const [boletim, setBoletim] = useState(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    setErro(''); setBoletim(null);
    api('/api/aluno/boletim').then(setBoletim).catch((e) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  const resumo = useMemo(() => {
    if (!boletim) return null;
    const comMedia = boletim.filter((d) => d.media !== null && d.media !== undefined);
    const mediaGeral = comMedia.length ? comMedia.reduce((s, d) => s + Number(d.media), 0) / comMedia.length : null;
    const presencas = boletim.reduce((s, d) => s + Number(d.presencas || 0), 0);
    const faltas = boletim.reduce((s, d) => s + Number(d.faltas || 0), 0);
    return { mediaGeral, frequencia: frequenciaPercentual(presencas, faltas), presencas, faltas };
  }, [boletim]);

  return (
    <section className="pagina-suave">
      <div className="boas-vindas">
        <img className="ilustracao" src={pomba400} srcSet={`${pomba400} 400w, ${pomba640} 640w`} sizes="(max-width: 640px) 92vw, 240px" alt="Pombinha branca com ramo de oliveira e arco-íris" />
        <div>
          <h2>Boletim da criança</h2>
          <p>Acompanhe as notas e a frequência com carinho. A média considera prova (60%) e trabalho (40%).</p>
          <blockquote>{VERSICULO}<footer>{VERSICULO_REF}</footer></blockquote>
        </div>
      </div>

      {erro && <EstadoErro mensagem={`Não foi possível carregar o boletim: ${erro}`} aoTentarNovamente={carregar} />}
      {!boletim && !erro && <EstadoCarregando texto="Carregando o boletim…" />}

      {boletim && boletim.length > 0 && resumo && (
        <>
          <div className="grade">
            <div className="cartao"><strong>{formatarNota(resumo.mediaGeral)}</strong><span>Média geral</span><SeloSituacao media={resumo.mediaGeral} /></div>
            <div className="cartao"><strong>{formatarPercentual(resumo.frequencia)}</strong><span>Frequência ({resumo.presencas} presenças · {resumo.faltas} faltas)</span></div>
            <div className="cartao"><strong>{boletim.length}</strong><span>Disciplina(s)</span></div>
          </div>
          <p className="nao-imprimir"><button type="button" onClick={() => window.print()}>Imprimir boletim</button></p>
        </>
      )}

      {boletim && boletim.map((d) => {
        const provas = (d.notas || []).filter((n) => n.tipo === 'Prova');
        const trabalhos = (d.notas || []).filter((n) => n.tipo === 'Trabalho');
        const freq = frequenciaPercentual(d.presencas, d.faltas);
        return (
          <article key={d.disciplinaId} className="cartao cartao-boletim">
            <header>
              <h3>{d.disciplina}</h3>
              <SeloSituacao media={d.media} />
            </header>
            <p>
              Média: <span className="media-grande">{formatarNota(d.media)}</span>
              {' · '}Frequência: <strong>{formatarPercentual(freq)}</strong> (presente em {d.presencas} de {Number(d.presencas || 0) + Number(d.faltas || 0)} aulas)
            </p>
            {(d.notas || []).length === 0
              ? <p>Nenhuma nota lançada nesta disciplina ainda. Assim que o professor lançar, ela aparece aqui.</p>
              : (
                <div className="notas-agrupadas">
                  <div>
                    <h4>Provas (60% da média)</h4>
                    {provas.length ? <ul>{provas.map((n, i) => <li key={i}><strong>{formatarNota(n.valor)}</strong> — {formatarData(n.data)}</li>)}</ul> : <p>Nenhuma prova ainda.</p>}
                  </div>
                  <div>
                    <h4>Trabalhos (40% da média)</h4>
                    {trabalhos.length ? <ul>{trabalhos.map((n, i) => <li key={i}><strong>{formatarNota(n.valor)}</strong> — {formatarData(n.data)}</li>)}</ul> : <p>Nenhum trabalho ainda.</p>}
                  </div>
                </div>
              )}
          </article>
        );
      })}

      {boletim && boletim.length === 0 && (
        <div className="estado-vazio">
          <img className="ilustracao" src={cordeirinho400} srcSet={`${cordeirinho400} 400w, ${cordeirinho640} 640w`} sizes="320px" alt="Cordeirinho fofo ao lado de um livro aberto com luz" />
          <p>As notas ainda vão aparecer por aqui. Se a criança já está matriculada, fale com a secretaria do curso.</p>
        </div>
      )}
    </section>
  );
}

export function MensalidadesAluno() {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState('');
  const [abrindoId, setAbrindoId] = useState(null);

  const carregar = useCallback(() => {
    setErro(''); setLista(null);
    api('/api/aluno/mensalidades').then(setLista).catch((e) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  const hoje = dataLocalIso();
  const resumo = useMemo(() => resumoMensalidades(lista || [], hoje), [lista, hoje]);
  const ordenadas = useMemo(() => [...(lista || [])].sort((a, b) => {
    const abertaA = a.status === 'Pendente' || a.status === 'Vencida' ? 0 : 1;
    const abertaB = b.status === 'Pendente' || b.status === 'Vencida' ? 0 : 1;
    if (abertaA !== abertaB) return abertaA - abertaB;
    return abertaA === 0
      ? String(a.vencimento).localeCompare(String(b.vencimento))
      : String(b.vencimento).localeCompare(String(a.vencimento));
  }), [lista]);

  async function gerarBoleto(id) {
    setErro('');
    // Abre a janela já no clique: abrir depois da espera faz o navegador bloquear.
    const janela = window.open('', '_blank');
    setAbrindoId(id);
    try {
      const html = await api(`/api/aluno/mensalidades/${id}/boleto`);
      if (janela) {
        janela.document.write(html);
        janela.document.close();
      } else {
        setErro('O navegador bloqueou a janela do documento. Permita janelas para este site e tente de novo, ou fale com a secretaria.');
      }
    } catch (err) {
      if (janela) janela.close();
      setErro(err.message);
    } finally { setAbrindoId(null); }
  }

  return (
    <section className="pagina-suave">
      <h2>Mensalidades</h2>
      <p>Aqui você vê o que já foi pago e o que está para vencer, sem surpresas.</p>
      {erro && !lista && <EstadoErro mensagem={`Não foi possível carregar as mensalidades: ${erro}`} aoTentarNovamente={carregar} />}
      {erro && lista && <p role="alert" className="erro">{erro}</p>}
      {!lista && !erro && <EstadoCarregando texto="Carregando as mensalidades…" />}

      {lista && lista.length === 0 && (
        <EstadoVazio titulo="Nenhuma mensalidade por aqui ainda" texto="Assim que a secretaria gerar as mensalidades da matrícula, elas aparecem nesta tela com valor e vencimento." />
      )}

      {lista && lista.length > 0 && (
        <>
          {resumo.vencidas.length > 0 ? (
            <div className="alerta-mensalidade alerta-vencida" role="alert">
              <h3>Há {resumo.vencidas.length} mensalidade(s) vencida(s): {formatarMoeda(resumo.totalVencido)}</h3>
              <p>A mais antiga {descricaoVencimento(resumo.vencidas[0], hoje).toLowerCase()}. Se precisar de ajuda para regularizar, fale com a secretaria do curso{CONTATO_SECRETARIA ? `: ${CONTATO_SECRETARIA}` : ''}. A gente resolve junto.</p>
            </div>
          ) : resumo.proxima ? (
            <div className="alerta-mensalidade alerta-avencer" role="status">
              <h3>Próxima mensalidade: {formatarMoeda(resumo.proxima.valor)}</h3>
              <p>{descricaoVencimento(resumo.proxima, hoje)}. Total em aberto: {formatarMoeda(resumo.totalAberto)}.</p>
            </div>
          ) : (
            <div className="alerta-mensalidade alerta-emdia" role="status">
              <h3>Tudo em dia!</h3>
              <p>Nenhuma mensalidade em aberto. Obrigado pela parceria com o curso.</p>
            </div>
          )}

          <div className="lista-mensalidades">
            {ordenadas.map((m) => (
              <article key={m.id} className={`cartao cartao-mensalidade${m.status === 'Vencida' ? ' vencida' : m.status === 'Pendente' ? ' pendente' : ''}`}>
                <header>
                  <h3>{nomeDoMes(m.competenciaAno, m.competenciaMes)}</h3>
                  <SeloStatusMensalidade status={m.status} />
                </header>
                <p className="valor-mensalidade">{formatarMoeda(m.valor)}</p>
                <p>{descricaoVencimento(m, hoje)}</p>
                {m.status === 'Paga' && m.dataPagamento && <p className="detalhe-suave">Paga em {formatarData(m.dataPagamento)}</p>}
                {m.status !== 'Paga' && m.status !== 'Cancelada' && (
                  <div className="acoes-linha">
                    <button type="button" disabled={abrindoId === m.id} onClick={() => gerarBoleto(m.id)}>
                      {abrindoId === m.id ? 'Abrindo…' : 'Ver documento de cobrança'}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
          <p className="aviso-documento">
            Este documento é do curso e não é um boleto de banco. Para pagar, combine com a secretaria (Pix, transferência ou dinheiro) e guarde o comprovante.
            Quando o pagamento for confirmado, o status muda para Paga aqui. Dúvida sobre um valor? Fale com a secretaria do curso{CONTATO_SECRETARIA ? `: ${CONTATO_SECRETARIA}` : ''}.
          </p>
        </>
      )}
    </section>
  );
}

export function PerfilAluno() {
  const [perfil, setPerfil] = useState(null);
  const [erro, setErro] = useState('');
  const [form, setForm] = useState({ email: '', telefone: '', senhaAtual: '' });
  const [errosForm, setErrosForm] = useState({});
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    setErro(''); setPerfil(null);
    api('/api/aluno/perfil')
      .then((p) => { setPerfil(p); setForm({ email: p.email || '', telefone: mascaraTelefone(p.telefone || ''), senhaAtual: '' }); })
      .catch((e) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  async function salvar(e) {
    e.preventDefault(); setMsg('');
    const erros = {};
    if (!emailValido(form.email)) erros.email = 'Confira o e-mail: falta o @ ou o final (ex.: familia@email.com).';
    if (form.telefone.trim() && !telefoneValido(form.telefone)) erros.telefone = 'Confira o telefone: DDD + número, com 10 ou 11 dígitos.';
    if (!form.senhaAtual) erros.senhaAtual = 'Informe sua senha atual para salvar o contato.';
    setErrosForm(erros);
    if (Object.keys(erros).length) return;
    setSalvando(true);
    try {
      const atualizado = await put('/api/aluno/perfil', { email: form.email.trim(), telefone: form.telefone.replace(/\D/g, ''), senhaAtual: form.senhaAtual });
      setPerfil(atualizado);
      setForm({ email: atualizado.email || '', telefone: mascaraTelefone(atualizado.telefone || ''), senhaAtual: '' });
      setMsg('Contato atualizado. A secretaria já vê o e-mail e o telefone novos.');
    } catch (err) { setErro(err.message); } finally { setSalvando(false); }
  }

  if (erro && !perfil) return <EstadoErro mensagem={`Não foi possível carregar os dados da criança: ${erro}`} aoTentarNovamente={carregar} />;
  if (!perfil) return <EstadoCarregando texto="Carregando os dados da criança…" />;
  return (
    <section className="pagina-suave">
      <h2>Dados da criança</h2>
      {msg && <p role="status" className="sucesso">{msg}</p>}
      {erro && <p role="alert" className="erro">{erro}</p>}
      <div className="cartao cartao-boletim">
        <p><strong>Nome:</strong> {perfil.nome}</p>
        {perfil.cpf && <p><strong>CPF:</strong> {mascaraCpf(perfil.cpf)}</p>}
        {perfil.dataNascimento && <p><strong>Data de nascimento:</strong> {formatarData(perfil.dataNascimento)}</p>}
        <p className="detalhe-suave">Nome, CPF e nascimento são dados de identidade: para corrigir, fale com a secretaria levando um documento.</p>
      </div>

      <form onSubmit={salvar} className="bloco-professor" noValidate>
        <h3>Contato do responsável</h3>
        <p>Mantenha o e-mail e o WhatsApp atualizados para receber avisos e lembretes de mensalidade.</p>
        <label htmlFor="perfil-email">E-mail do responsável
          <input id="perfil-email" type="email" value={form.email} aria-invalid={!!errosForm.email}
            aria-describedby={errosForm.email ? 'erro-perfil-email' : undefined}
            onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          {errosForm.email && <span id="erro-perfil-email" className="campo-erro">{errosForm.email}</span>}
        </label>
        <label htmlFor="perfil-telefone">Telefone (WhatsApp) do responsável
          <input id="perfil-telefone" inputMode="tel" value={form.telefone} aria-invalid={!!errosForm.telefone}
            aria-describedby={errosForm.telefone ? 'erro-perfil-telefone' : undefined}
            onChange={(e) => setForm({ ...form, telefone: mascaraTelefone(e.target.value) })} />
          {errosForm.telefone && <span id="erro-perfil-telefone" className="campo-erro">{errosForm.telefone}</span>}
        </label>
        <label htmlFor="perfil-senha-atual">Sua senha atual (para confirmar que é você)
          <input id="perfil-senha-atual" type="password" autoComplete="current-password" value={form.senhaAtual} aria-invalid={!!errosForm.senhaAtual}
            aria-describedby={errosForm.senhaAtual ? 'erro-perfil-senha-atual' : undefined}
            onChange={(e) => setForm({ ...form, senhaAtual: e.target.value })} required />
          {errosForm.senhaAtual && <span id="erro-perfil-senha-atual" className="campo-erro">{errosForm.senhaAtual}</span>}
        </label>
        <button className="primario" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar contato'}</button>
      </form>

      <FormularioTrocarSenha />
    </section>
  );
}
