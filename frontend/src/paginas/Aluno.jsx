import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatarMoeda, formatarData, situacaoNota } from '../util.js';
import { VERSICULO, VERSICULO_REF } from '../marca.js';
import pomba from '../assets/pomba-oliveira.webp';
import cordeirinho from '../assets/cordeirinho-livro.webp';

export function BoletimAluno() {
  const [boletim, setBoletim] = useState([]);
  useEffect(() => { api('/api/aluno/boletim').then(setBoletim).catch(() => {}); }, []);
  return (
    <section className="pagina-suave">
      <div className="boas-vindas">
        <img className="ilustracao" src={pomba} alt="Pombinha branca com ramo de oliveira e arco-íris" />
        <div>
          <h2>Boletim da criança</h2>
          <p>Acompanhe as notas e a frequência com carinho. A média considera prova (60%) e trabalho (40%).</p>
          <blockquote>{VERSICULO}<footer>{VERSICULO_REF}</footer></blockquote>
        </div>
      </div>
      {boletim.map((d) => (
        <div key={d.disciplinaId} className="cartao">
          <h3>{d.disciplina}</h3>
          <p>Média: <strong>{d.media ?? '—'}</strong> · {situacaoNota(d.media)} · Presenças: {d.presencas} · Faltas: {d.faltas}</p>
          <ul>{d.notas.map((n, i) => <li key={i}>{n.tipo}: {n.valor} ({formatarData(n.data)})</li>)}</ul>
        </div>
      ))}
      {boletim.length === 0 && (
        <div className="estado-vazio">
          <img className="ilustracao" src={cordeirinho} alt="Cordeirinho fofo ao lado de um livro aberto com luz" />
          <p>As notas ainda vão aparecer por aqui. Se a criança já está matriculada, fale com a secretaria do curso.</p>
        </div>
      )}
    </section>
  );
}

export function MensalidadesAluno() {
  const [lista, setLista] = useState([]);
  const [erro, setErro] = useState('');
  useEffect(() => { api('/api/aluno/mensalidades').then(setLista).catch((e) => setErro(e.message)); }, []);

  async function gerarBoleto(id) {
    try {
      const html = await api(`/api/aluno/mensalidades/${id}/boleto`);
      const janela = window.open('', '_blank');
      janela.document.write(html);
      janela.document.close();
    } catch (err) { setErro(err.message); }
  }

  return (
    <section>
      <h2>Mensalidades</h2>
      {erro && <p role="alert" className="erro">{erro}</p>}
      <table><thead><tr><th>Competência</th><th>Valor</th><th>Vencimento</th><th>Status</th><th>Ação</th></tr></thead>
        <tbody>{lista.map((m) => <tr key={m.id}><td>{String(m.competenciaMes).padStart(2, '0')}/{m.competenciaAno}</td><td>{formatarMoeda(m.valor)}</td><td>{formatarData(m.vencimento)}</td><td>{m.status}</td>
          <td>{m.status !== 'Paga' && <button onClick={() => gerarBoleto(m.id)}>Gerar boleto</button>}</td></tr>)}</tbody></table>
      <p className="aviso">O boleto é um documento interno do curso. Para pagar, fale com a secretaria (Pix, transferência ou dinheiro) e guarde o comprovante.</p>
    </section>
  );
}

export function PerfilAluno() {
  const [perfil, setPerfil] = useState(null);
  useEffect(() => { api('/api/aluno/perfil').then(setPerfil).catch(() => {}); }, []);
  if (!perfil) return <p>Carregando…</p>;
  return (
    <section>
      <h2>Dados da criança</h2>
      <p><strong>Nome:</strong> {perfil.nome}</p>
      <p><strong>E-mail:</strong> {perfil.email}</p>
      <p><strong>Telefone:</strong> {perfil.telefone}</p>
    </section>
  );
}
