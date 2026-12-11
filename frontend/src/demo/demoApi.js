// Camada de dados de demonstração (modo demo do GitHub Pages).
//
// Reproduz, em memória no navegador, o comportamento das rotas /api/* do
// backend C# usadas pelo frontend: mesmos formatos de resposta, mesmas
// regras de negócio (média ponderada 60/40, status "vencida" calculado na
// leitura, visibilidade por turma, conquistas, evolução, CSV pt-BR) e um
// seed realista com datas relativas a hoje, como o Seed.cs do backend.
//
// Nada aqui é segurança real: as senhas são públicas, o "token" é um
// identificador fictício e o 2FA da secretaria aceita qualquer código de
// 6 dígitos (a tela avisa isso). Os dados vivem só na memória da página:
// recarregar restaura o seed inicial.

import { cpfValido, dataLocalIso, formatarData, mascaraCpf, mediaPonderada } from '../util.js';

const SEGREDO_2FA_DEMO = 'DEMOTESTEDEMO2FA';
const TIPOS_EVENTO = ['AulaEspecial', 'Apresentacao', 'Cultinho', 'ReuniaoPais', 'Outro'];
const TIPOS_MATERIAL = ['Pdf', 'Link', 'Video', 'Outro'];
const STATUS_MATRICULA = ['Ativa', 'Trancada', 'Concluida'];

// Mesma lista fixa do DevocionalService do backend (semana ISO % 8).
const VERSICULOS = [
  { referencia: 'Salmo 118:24', texto: 'Este é o dia que o Senhor fez. Vamos ficar alegres e agradecer por ele!', devocional: 'Cada manhã é um presente de Deus. Antes de sair de casa, a família pode dizer junta: "Obrigado, Deus, por este dia!" Depois, cada um conta uma coisa boa que espera viver hoje. Começar o dia agradecendo deixa o coração leve e cheio de alegria.' },
  { referencia: 'Filipenses 4:13', texto: 'Eu consigo fazer tudo com a ajuda de Cristo, que me dá força.', devocional: 'Quando uma tarefa parece difícil, como uma prova ou aprender algo novo, lembre-se: você não está sozinho. Jesus dá força para continuar tentando. Em família, contem um momento em que precisaram de coragem e façam uma oração pedindo força para esta semana.' },
  { referencia: 'Salmo 23:1', texto: 'O Senhor é o meu pastor. Nada me falta.', devocional: 'Um pastor cuida das ovelhas com carinho: leva para comer, protege do perigo e nunca abandona nenhuma. Deus cuida de nós do mesmo jeito. Antes de dormir, agradeçam por três cuidados de Deus na vida da família: comida, casa, saúde, amigos...' },
  { referencia: 'Provérbios 3:5', texto: 'Confie no Senhor de todo o coração e não dependa só do seu próprio entendimento.', devocional: 'Confiar em Deus é como segurar a mão de um pai ao atravessar a rua: nem sempre vemos tudo, mas sabemos que estamos seguros. Quando algo não sair como o esperado, respirem fundo e digam: "Deus, eu confio em você." Conversem sobre uma situação em que confiaram e deu tudo certo.' },
  { referencia: 'Josué 1:9', texto: 'Seja forte e corajoso. Não tenha medo, porque o Senhor, o seu Deus, estará com você por onde você for.', devocional: 'Deus falou isso para Josué antes de uma grande missão. O medo pode aparecer, mas Deus promete estar sempre perto. Desenhem juntos um escudo da coragem e escrevam nele situações em que precisam ser corajosos. Orem pedindo a presença de Deus em cada uma delas.' },
  { referencia: 'Salmo 136:1', texto: 'Agradeçam ao Senhor, porque ele é bom. O amor dele dura para sempre.', devocional: 'O amor de Deus nunca acaba: nem quando erramos, nem quando o dia está difícil. Façam uma lista da gratidão em família: cada pessoa fala três motivos para agradecer. Guardem a lista num lugar visível e leiam de novo quando o coração estiver triste.' },
  { referencia: 'Mateus 5:16', texto: 'Deixem a luz de vocês brilhar diante das pessoas, para que elas vejam as boas coisas que vocês fazem e louvem o Pai de vocês que está no céu.', devocional: 'Ser luz é fazer o bem com alegria: ajudar um colega, dividir o lanche, falar palavras gentis. Nesta semana, cada um escolhe uma boa ação para fazer por alguém. No fim do dia, contem como foi e percebam como a luz se espalha.' },
  { referencia: 'Gênesis 1:31', texto: 'Deus olhou para tudo o que tinha feito e viu que era muito bom.', devocional: 'Deus fez o mundo com capricho: o céu, os animais, as plantas e cada pessoa. Isso inclui você! Saiam para observar a natureza juntos e apontem coisas bonitas que Deus criou. Agradeçam por fazer parte dessa criação tão especial.' },
];

// ---------- datas (tudo em ISO yyyy-mm-dd, como a API) ----------

function partesIso(iso) {
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-').map(Number);
  return { ano, mes, dia };
}

function montarIso(ano, mes, dia) {
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function diasNoMes(ano, mes) { return new Date(Date.UTC(ano, mes, 0)).getUTCDate(); }

function addDiasIso(iso, dias) {
  const { ano, mes, dia } = partesIso(iso);
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return montarIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

function diffDiasIso(aIso, bIso) {
  const a = partesIso(aIso); const b = partesIso(bIso);
  return Math.round((Date.UTC(a.ano, a.mes - 1, a.dia) - Date.UTC(b.ano, b.mes - 1, b.dia)) / 86400000);
}

function competenciaAdd(ano, mes, delta) {
  const total = ano * 12 + (mes - 1) + delta;
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 };
}

function dataCompetencia(ano, mes, dia) {
  return montarIso(ano, mes, Math.min(dia, diasNoMes(ano, mes)));
}

function semanaIso(data) {
  const d = new Date(Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()));
  const diaSemana = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - diaSemana);
  const inicioAno = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - inicioAno) / 86400000) + 1) / 7);
}

function fmt1(valor) { return Number(valor).toFixed(1).replace('.', ','); }
function clonar(valor) { return valor === undefined ? undefined : JSON.parse(JSON.stringify(valor)); }
function erro(mensagem) { return new Error(mensagem); }

// ---------- seed ----------

export function criarEstadoDemo(hoje = new Date()) {
  const hojeIso = dataLocalIso(hoje);
  const { ano: anoHoje, mes: mesHoje, dia: diaHoje } = partesIso(hojeIso);
  const periodo = `${anoHoje}.${mesHoje >= 7 ? 2 : 1}`;

  // Data em um mês relativo a hoje (dia limitado a 28 e nunca no futuro).
  const mesRel = (delta, dia) => {
    const comp = competenciaAdd(anoHoje, mesHoje, delta);
    const diaSeguro = delta === 0 ? Math.min(dia, diaHoje) : Math.min(dia, 28);
    return dataCompetencia(comp.ano, comp.mes, diaSeguro);
  };
  const diasAtras = (n) => addDiasIso(hojeIso, -n);
  const criadoEm = (n) => `${diasAtras(n)}T13:00:00Z`;

  const estado = {
    hojeIso,
    desafio: null,
    seqDesafio: 0,
    usuarios: [
      { id: 1, nome: 'Secretaria', email: 'admin@teologia.local', senha: 'admin123', papel: 'Admin', alunoId: null, professorId: null, totpAtivado: false },
      { id: 2, nome: 'Pr. Daniel Souza', email: 'professor@teologia.local', senha: 'prof123', papel: 'Professor', alunoId: null, professorId: 1, totpAtivado: false },
      { id: 3, nome: 'Maria Clara Santos', email: 'maria@teologia.local', senha: 'aluno123', papel: 'Aluno', alunoId: 1, professorId: null, totpAtivado: false },
      { id: 4, nome: 'João Pedro Almeida', email: 'joao@teologia.local', senha: 'aluno123', papel: 'Aluno', alunoId: 2, professorId: null, totpAtivado: false },
      { id: 5, nome: 'Ana Beatriz Lima', email: 'ana@teologia.local', senha: 'aluno123', papel: 'Aluno', alunoId: 3, professorId: null, totpAtivado: false },
      { id: 6, nome: 'Pedro Henrique Costa', email: 'pedro@teologia.local', senha: 'aluno123', papel: 'Aluno', alunoId: 4, professorId: null, totpAtivado: false },
      { id: 7, nome: 'Sofia Oliveira Ramos', email: 'sofia@teologia.local', senha: 'aluno123', papel: 'Aluno', alunoId: 5, professorId: null, totpAtivado: false },
      { id: 8, nome: 'Lucas Gabriel Mendes', email: 'lucas@teologia.local', senha: 'aluno123', papel: 'Aluno', alunoId: 6, professorId: null, totpAtivado: false },
      { id: 9, nome: 'Miguel Ferreira Dias', email: 'miguel@teologia.local', senha: 'aluno123', papel: 'Aluno', alunoId: 7, professorId: null, totpAtivado: false },
      { id: 10, nome: 'Profa. Rebeca Almeida', email: 'rebeca@teologia.local', senha: 'prof456', papel: 'Professor', alunoId: null, professorId: 2, totpAtivado: false },
      { id: 11, nome: 'Davi Samuel Rocha', email: 'davi@teologia.local', senha: 'aluno123', papel: 'Aluno', alunoId: 8, professorId: null, totpAtivado: false },
      { id: 12, nome: 'Ester Vitória Nunes', email: 'ester@teologia.local', senha: 'aluno123', papel: 'Aluno', alunoId: 9, professorId: null, totpAtivado: false },
    ],
    professores: [
      { id: 1, nome: 'Pr. Daniel Souza', email: 'professor@teologia.local' },
      { id: 2, nome: 'Profa. Rebeca Almeida', email: 'rebeca@teologia.local' },
    ],
    cursos: [
      { id: 1, nome: 'Teologia para Crianças', descricao: 'Histórias da Bíblia e fundamentos da fé para crianças, com acompanhamento das famílias.', cargaHoraria: 480, valorMensalidade: 180 },
      { id: 2, nome: 'Teologia para Juniores', descricao: 'Estudo bíblico para pré-adolescentes: Novo Testamento, oração e vida cristã.', cargaHoraria: 360, valorMensalidade: 200 },
    ],
    turmas: [
      { id: 1, nome: 'Turma A — Noite', periodo, cursoId: 1, professorId: 1 },
      { id: 2, nome: 'Turma B — Sábado', periodo, cursoId: 1, professorId: 1 },
      { id: 3, nome: 'Turma C — Manhã', periodo, cursoId: 2, professorId: 2 },
    ],
    disciplinas: [
      { id: 1, nome: 'Histórias do Antigo Testamento', turmaId: 1 },
      { id: 2, nome: 'Quem é Deus?', turmaId: 1 },
      { id: 3, nome: 'Parábolas de Jesus', turmaId: 2 },
      { id: 4, nome: 'Histórias do Novo Testamento', turmaId: 3 },
      { id: 5, nome: 'Versículos e oração', turmaId: 3 },
    ],
    alunos: [
      { id: 1, nome: 'Maria Clara Santos', cpf: '52998224725', email: 'maria@teologia.local', telefone: '11987654321', dataNascimento: '2017-05-12' },
      { id: 2, nome: 'João Pedro Almeida', cpf: '39053344705', email: 'joao@teologia.local', telefone: '11987654322', dataNascimento: '2016-09-03' },
      { id: 3, nome: 'Ana Beatriz Lima', cpf: '14538206717', email: 'ana@teologia.local', telefone: '11987654323', dataNascimento: '2017-01-27' },
      { id: 4, nome: 'Pedro Henrique Costa', cpf: '12345678909', email: 'pedro@teologia.local', telefone: '11987654324', dataNascimento: '2018-03-15' },
      { id: 5, nome: 'Sofia Oliveira Ramos', cpf: '98765432100', email: 'sofia@teologia.local', telefone: '11987654325', dataNascimento: '2016-11-08' },
      { id: 6, nome: 'Lucas Gabriel Mendes', cpf: '11122233396', email: 'lucas@teologia.local', telefone: '11987654326', dataNascimento: '2017-07-21' },
      { id: 7, nome: 'Miguel Ferreira Dias', cpf: '44455566619', email: 'miguel@teologia.local', telefone: '11987654327', dataNascimento: '2018-02-10' },
      { id: 8, nome: 'Davi Samuel Rocha', cpf: '77788899941', email: 'davi@teologia.local', telefone: '11987654328', dataNascimento: '2015-06-30' },
      { id: 9, nome: 'Ester Vitória Nunes', cpf: '10120230364', email: 'ester@teologia.local', telefone: '11987654329', dataNascimento: '2015-10-05' },
    ],
    matriculas: [
      { id: 1, alunoId: 1, turmaId: 1, dataMatricula: mesRel(-5, 3), diaVencimento: 10, status: 'Ativa' },
      { id: 2, alunoId: 2, turmaId: 1, dataMatricula: mesRel(-5, 3), diaVencimento: 5, status: 'Ativa' },
      { id: 3, alunoId: 3, turmaId: 1, dataMatricula: mesRel(-5, 4), diaVencimento: 15, status: 'Ativa' },
      { id: 4, alunoId: 4, turmaId: 1, dataMatricula: mesRel(-4, 6), diaVencimento: 20, status: 'Ativa' },
      { id: 5, alunoId: 5, turmaId: 2, dataMatricula: mesRel(-5, 5), diaVencimento: 10, status: 'Ativa' },
      { id: 6, alunoId: 6, turmaId: 2, dataMatricula: mesRel(-4, 8), diaVencimento: 25, status: 'Ativa' },
      { id: 7, alunoId: 7, turmaId: 2, dataMatricula: mesRel(-3, 7), diaVencimento: 15, status: 'Ativa' },
      { id: 8, alunoId: 8, turmaId: 3, dataMatricula: mesRel(-5, 2), diaVencimento: 10, status: 'Ativa' },
      { id: 9, alunoId: 9, turmaId: 3, dataMatricula: mesRel(-4, 9), diaVencimento: 20, status: 'Ativa' },
      { id: 10, alunoId: 4, turmaId: 2, dataMatricula: mesRel(-5, 10), diaVencimento: 20, status: 'Trancada' },
    ],
    notas: [],
    frequencias: [],
    mensalidades: [],
    avisos: [
      { id: 1, titulo: 'Bem-vindos ao novo período!', texto: 'Que alegria começar mais um período com vocês! As aulas já começaram e preparamos muitas histórias, músicas e atividades para as crianças. Qualquer dúvida, procurem a secretaria.', autorId: 1, autorNome: 'Secretaria', autorPapel: 'Admin', turmaId: null, criadoEm: criadoEm(2) },
      { id: 2, titulo: 'Versículo para memorizar em família', texto: 'Nesta semana, a Turma A vai memorizar o versículo da semana. Leiam juntos em casa e ajudem as crianças a recitar na próxima aula. O material para colorir já está na área de materiais!', autorId: 2, autorNome: 'Pr. Daniel Souza', autorPapel: 'Professor', turmaId: 1, criadoEm: criadoEm(1) },
      { id: 3, titulo: 'Horário de atendimento da secretaria', texto: 'A secretaria atende as famílias de segunda a sexta, das 8h às 17h. Para falar sobre mensalidades ou documentos, é só passar por aqui ou mandar uma mensagem.', autorId: 1, autorNome: 'Secretaria', autorPapel: 'Admin', turmaId: null, criadoEm: criadoEm(6) },
      { id: 4, titulo: 'Traga a Bíblia e o caderno', texto: 'Turma B, na próxima aula vamos estudar mais uma parábola de Jesus. Tragam a Bíblia, o caderno e muita vontade de participar!', autorId: 2, autorNome: 'Pr. Daniel Souza', autorPapel: 'Professor', turmaId: 2, criadoEm: criadoEm(3) },
      { id: 5, titulo: 'Turma C: leitura da semana', texto: 'Famílias da Turma C, leiam juntos o capítulo indicado no material da semana e tragam uma pergunta para a próxima aula. Vai ser uma conversa muito boa!', autorId: 10, autorNome: 'Profa. Rebeca Almeida', autorPapel: 'Professor', turmaId: 3, criadoEm: criadoEm(4) },
    ],
    eventos: [
      { id: 1, titulo: 'Cultinho das crianças', descricao: 'Um momento de louvor, história bíblica e oração feito para as crianças, com as famílias convidadas.', data: addDiasIso(hojeIso, 3), hora: '09:00', local: 'Salão principal', tipo: 'Cultinho', turmaId: null },
      { id: 2, titulo: 'Aula de revisão e versículo', descricao: 'Revisão das histórias do Antigo Testamento e recitação do versículo memorizado em família.', data: addDiasIso(hojeIso, 1), hora: '19:00', local: 'Sala 1', tipo: 'AulaEspecial', turmaId: 1 },
      { id: 3, titulo: 'Reunião de pais da Turma A', descricao: 'Conversa sobre o andamento da turma, o calendário do período e como acompanhar as crianças em casa.', data: addDiasIso(hojeIso, 12), hora: '19:30', local: 'Sala 2', tipo: 'ReuniaoPais', turmaId: 1 },
      { id: 4, titulo: 'Apresentação das crianças', descricao: 'As crianças vão apresentar músicas e versículos aprendidos nas aulas. Tragam a família para celebrar!', data: addDiasIso(hojeIso, 20), hora: '18:00', local: 'Auditório', tipo: 'Apresentacao', turmaId: null },
      { id: 5, titulo: 'Oficina de histórias da Turma B', descricao: 'Manhã de histórias, desenhos e brincadeiras sobre as parábolas de Jesus.', data: addDiasIso(hojeIso, 9), hora: '10:00', local: 'Sala 3', tipo: 'AulaEspecial', turmaId: 2 },
      { id: 6, titulo: 'Encontro de famílias', descricao: 'Um encontro para as famílias se conhecerem, trocarem experiências e orarem juntas pelas crianças.', data: addDiasIso(hojeIso, 35), hora: '09:30', local: 'Salão principal', tipo: 'Outro', turmaId: null },
      { id: 7, titulo: 'Aula especial: a arca de Noé', descricao: 'Aula com maquete da arca e atividade de colorir para reforçar a história.', data: diasAtras(4), hora: '19:00', local: 'Sala 1', tipo: 'AulaEspecial', turmaId: 1 },
    ],
    materiais: [
      { id: 1, titulo: 'Colorir: a arca de Noé', descricao: 'Desenho da arca de Noé para colorir em família, reforçando a história contada na aula.', tipo: 'Pdf', url: '/materiais/colorir-arca-de-noe.pdf', turmaId: null, criadoEm: criadoEm(3) },
      { id: 2, titulo: 'Ligue os animais', descricao: 'Atividade de ligar cada animal ao seu par, como na história da arca de Noé.', tipo: 'Pdf', url: '/materiais/ligue-os-animais.pdf', turmaId: 1, criadoEm: criadoEm(2) },
      { id: 3, titulo: 'Versículo para memorizar', descricao: 'Cartão com o versículo da semana para imprimir, colorir e guardar na Bíblia da criança.', tipo: 'Pdf', url: '/materiais/versiculo-para-memorizar.pdf', turmaId: null, criadoEm: criadoEm(1) },
      { id: 4, titulo: 'Histórias bíblicas para assistir em família', descricao: 'Vídeos curtos com histórias da Bíblia para assistir juntinhos em casa.', tipo: 'Video', url: 'https://www.youtube.com/results?search_query=historias+biblicas+para+criancas', turmaId: null, criadoEm: criadoEm(5) },
      { id: 5, titulo: 'Cartão do versículo da Turma C', descricao: 'Versículo da semana da Turma C para imprimir e colar no caderno.', tipo: 'Pdf', url: '/materiais/versiculo-para-memorizar.pdf', turmaId: 3, criadoEm: criadoEm(2) },
    ],
    seq: { usuarios: 12, professores: 2, cursos: 2, turmas: 3, disciplinas: 5, alunos: 9, matriculas: 10, notas: 0, frequencias: 0, mensalidades: 0, avisos: 5, eventos: 7, materiais: 5 },
  };

  // Notas: Maria com evolução em 3 meses (medalhas e gráfico aparecem de imediato).
  const nota = (disciplinaId, alunoId, tipo, valor, data) => {
    estado.seq.notas += 1;
    estado.notas.push({ id: estado.seq.notas, disciplinaId, alunoId, tipo, valor, data });
  };
  nota(1, 1, 'Prova', 6.0, mesRel(-2, 5)); nota(1, 1, 'Trabalho', 6.5, mesRel(-2, 12));
  nota(1, 1, 'Prova', 7.5, mesRel(-1, 6)); nota(1, 1, 'Trabalho', 8.0, mesRel(-1, 13));
  nota(1, 1, 'Prova', 9.5, mesRel(0, 4)); nota(1, 1, 'Trabalho', 10, mesRel(0, 11));
  nota(2, 1, 'Prova', 8.0, mesRel(-1, 15));
  // Média 8,5 em "Quem é Deus?": a medalha "Estrela nas notas" fica em andamento.
  nota(2, 1, 'Prova', 8.6, mesRel(0, 7)); nota(2, 1, 'Trabalho', 8.8, mesRel(0, 14));
  nota(1, 2, 'Prova', 5.0, mesRel(-1, 6)); nota(1, 2, 'Trabalho', 5.5, mesRel(-1, 13)); nota(1, 2, 'Prova', 5.5, mesRel(0, 4));
  nota(2, 2, 'Prova', 6.0, mesRel(0, 7));
  nota(1, 3, 'Prova', 8.5, mesRel(-1, 6)); nota(1, 3, 'Trabalho', 9.0, mesRel(-1, 13)); nota(1, 3, 'Prova', 9.0, mesRel(0, 4));
  nota(2, 3, 'Prova', 8.8, mesRel(0, 7)); nota(2, 3, 'Trabalho', 9.2, mesRel(0, 14));
  nota(1, 4, 'Prova', 7.0, mesRel(0, 4)); nota(1, 4, 'Trabalho', 7.5, mesRel(0, 11)); nota(2, 4, 'Prova', 7.2, mesRel(-1, 15));
  nota(3, 5, 'Prova', 9.0, mesRel(-1, 8)); nota(3, 5, 'Trabalho', 9.5, mesRel(-1, 15)); nota(3, 5, 'Prova', 9.6, mesRel(0, 6)); nota(3, 5, 'Trabalho', 9.8, mesRel(0, 13));
  nota(3, 6, 'Prova', 6.8, mesRel(-1, 8)); nota(3, 6, 'Prova', 6.5, mesRel(0, 6)); nota(3, 6, 'Trabalho', 6.0, mesRel(0, 13));
  nota(3, 7, 'Prova', 7.8, mesRel(0, 6)); nota(3, 7, 'Trabalho', 8.2, mesRel(0, 13));
  nota(4, 8, 'Prova', 5.6, mesRel(-1, 9)); nota(4, 8, 'Prova', 5.2, mesRel(0, 5)); nota(4, 8, 'Trabalho', 5.8, mesRel(0, 12)); nota(5, 8, 'Prova', 6.0, mesRel(0, 8));
  nota(4, 9, 'Prova', 8.9, mesRel(0, 5)); nota(4, 9, 'Trabalho', 9.3, mesRel(0, 12)); nota(5, 9, 'Prova', 9.1, mesRel(0, 8));

  // Frequências: aulas semanais no mês passado e no mês atual.
  // Maria tem presença perfeita (medalha "Presença fiel"); João e Davi têm faltas.
  const aulasDe = (diasMesPassado, diasMesAtual) => {
    const atual = diasMesAtual.filter((d) => d <= diaHoje);
    return [...diasMesPassado.map((d) => mesRel(-1, d)), ...(atual.length === 1 ? [] : atual.map((d) => mesRel(0, d)))];
  };
  const frequencia = (disciplinaId, alunoId, datas, faltasNosIndices = []) => {
    datas.forEach((data, i) => {
      estado.seq.frequencias += 1;
      estado.frequencias.push({ id: estado.seq.frequencias, disciplinaId, alunoId, data, presente: !faltasNosIndices.includes(i) });
    });
  };
  const aulasD1 = aulasDe([5, 12, 19, 26], [3, 6, 13, 20, 27]);
  const aulasD2 = aulasDe([6, 13, 20, 27], [4, 7, 14, 21, 28]);
  const aulasD3 = aulasDe([6, 13, 20, 27], [5, 12, 19, 26]);
  const aulasD4 = aulasDe([4, 11, 18, 25], [2, 9, 16, 23]);
  frequencia(1, 1, aulasD1); frequencia(2, 1, aulasD2);
  frequencia(1, 2, aulasD1, [0, aulasD1.length - 1, aulasD1.length - 2]); frequencia(2, 2, aulasD2, [aulasD2.length - 1]);
  frequencia(1, 3, aulasD1, [1]); frequencia(2, 3, aulasD2);
  frequencia(1, 4, aulasD1); frequencia(2, 4, aulasD2);
  frequencia(3, 5, aulasD3); frequencia(3, 6, aulasD3, [2]); frequencia(3, 7, aulasD3);
  frequencia(4, 8, aulasD4, [aulasD4.length - 1, aulasD4.length - 3]); frequencia(5, 8, aulasD4, [0]);
  frequencia(4, 9, aulasD4); frequencia(5, 9, aulasD4);

  // Mensalidades: 6 competências por matrícula ativa (gráficos com dados).
  const formas = ['Pix', 'Pix', 'Transferencia', 'Dinheiro'];
  for (const matricula of estado.matriculas.filter((m) => m.status === 'Ativa')) {
    const turma = estado.turmas.find((t) => t.id === matricula.turmaId);
    const curso = estado.cursos.find((c) => c.id === turma.cursoId);
    for (let delta = -5; delta <= 0; delta += 1) {
      const comp = competenciaAdd(anoHoje, mesHoje, delta);
      const vencimento = dataCompetencia(comp.ano, comp.mes, matricula.diaVencimento);
      let status = 'Pendente';
      let dataPagamento = null;
      let formaPagamento = null;
      const vencidaProposital = (matricula.alunoId === 2 && delta === -1) || (matricula.alunoId === 8 && delta === -2);
      // Mês atual: só a Sofia já pagou; a Maria (família demo) tem a do mês
      // em aberto, para a tela de mensalidades mostrar o documento de cobrança.
      if (!vencidaProposital && (delta <= -1 || matricula.alunoId === 5)) {
        status = 'Paga';
        dataPagamento = delta === 0 && vencimento > hojeIso ? hojeIso : addDiasIso(vencimento, 1 + ((matricula.id + Math.abs(delta)) % 3));
        formaPagamento = formas[(matricula.id + Math.abs(delta)) % formas.length];
      }
      estado.seq.mensalidades += 1;
      estado.mensalidades.push({
        id: estado.seq.mensalidades, matriculaId: matricula.id,
        competenciaAno: comp.ano, competenciaMes: comp.mes,
        valor: curso.valorMensalidade, vencimento, status, dataPagamento, formaPagamento, observacao: null,
      });
    }
  }

  return estado;
}

let estado = criarEstadoDemo();

export function reiniciarDemo(hoje = new Date()) {
  estado = criarEstadoDemo(hoje);
  return estado;
}

export function estadoDemoAtual() { return estado; }

// ---------- regras compartilhadas (espelham o backend) ----------

function statusEfetivo(mensalidade, hojeIso = estado.hojeIso) {
  return mensalidade.status === 'Pendente' && mensalidade.vencimento < hojeIso ? 'Vencida' : mensalidade.status;
}

function usuarioDoToken(token) {
  const id = Number(String(token || '').replace(/^demo-/, ''));
  return estado.usuarios.find((u) => u.id === id) || null;
}

function exigirUsuario(token) {
  const usuario = usuarioDoToken(token);
  if (!usuario) throw erro('Sessão expirada. Faça login novamente.');
  return usuario;
}

function exigirPapel(usuario, ...papeis) {
  if (!papeis.includes(usuario.papel)) throw erro('Você não tem permissão para esta ação.');
}

function turmasVisiveis(usuario) {
  if (usuario.papel === 'Admin') return null; // null = todas
  if (usuario.papel === 'Professor') return estado.turmas.filter((t) => t.professorId === usuario.professorId).map((t) => t.id);
  return estado.matriculas.filter((m) => m.alunoId === usuario.alunoId && m.status === 'Ativa').map((m) => m.turmaId);
}

function visivel(turmaId, visiveis) {
  return turmaId == null || visiveis == null || visiveis.includes(turmaId);
}

function podeAcessarDisciplina(usuario, disciplinaId) {
  if (usuario.papel === 'Admin') return true;
  const disciplina = estado.disciplinas.find((d) => d.id === Number(disciplinaId));
  if (!disciplina) return false;
  const turma = estado.turmas.find((t) => t.id === disciplina.turmaId);
  return turma?.professorId === usuario.professorId;
}

function alunosAtivosDaTurma(turmaId) {
  return estado.matriculas
    .filter((m) => m.turmaId === Number(turmaId) && m.status === 'Ativa')
    .map((m) => estado.alunos.find((a) => a.id === m.alunoId))
    .filter(Boolean)
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

function disciplinasDoAluno(alunoId) {
  const turmaIds = estado.matriculas.filter((m) => m.alunoId === alunoId && m.status === 'Ativa').map((m) => m.turmaId);
  return estado.disciplinas.filter((d) => turmaIds.includes(d.turmaId));
}

function paginar(itens, params) {
  const pagina = Math.max(1, Number(params.get('pagina')) || 1);
  const tamanho = Math.min(100, Math.max(1, Number(params.get('tamanho')) || 20));
  const inicio = (pagina - 1) * tamanho;
  return { itens: itens.slice(inicio, inicio + tamanho), total: itens.length, pagina, tamanho };
}

function proximoId(chave) { estado.seq[chave] += 1; return estado.seq[chave]; }

// ---------- mapeamentos (mesmos campos camelCase da API) ----------

const nomeTurma = (id) => estado.turmas.find((t) => t.id === id)?.nome ?? null;
const nomeAluno = (id) => estado.alunos.find((a) => a.id === id)?.nome ?? null;

function mapearTurma(t) {
  return {
    id: t.id, nome: t.nome, periodo: t.periodo, cursoId: t.cursoId,
    cursoNome: estado.cursos.find((c) => c.id === t.cursoId)?.nome ?? null,
    professorId: t.professorId,
    professorNome: estado.professores.find((p) => p.id === t.professorId)?.nome ?? null,
  };
}

function mapearDisciplina(d) {
  return { id: d.id, nome: d.nome, turmaId: d.turmaId, turmaNome: nomeTurma(d.turmaId) };
}

function mapearAviso(a) {
  return { id: a.id, titulo: a.titulo, texto: a.texto, autorId: a.autorId, autorNome: a.autorNome, autorPapel: a.autorPapel, turmaId: a.turmaId, turmaNome: nomeTurma(a.turmaId), criadoEm: a.criadoEm };
}

function mapearEvento(e) {
  return { id: e.id, titulo: e.titulo, descricao: e.descricao, data: e.data, hora: e.hora, local: e.local, tipo: e.tipo, turmaId: e.turmaId, turmaNome: nomeTurma(e.turmaId) };
}

function mapearMaterial(m) {
  return { id: m.id, titulo: m.titulo, descricao: m.descricao, tipo: m.tipo, url: m.url, turmaId: m.turmaId, turmaNome: nomeTurma(m.turmaId), criadoEm: m.criadoEm };
}

function mapearMatricula(m) {
  return { id: m.id, alunoId: m.alunoId, alunoNome: nomeAluno(m.alunoId), turmaId: m.turmaId, turmaNome: nomeTurma(m.turmaId), status: m.status, dataMatricula: m.dataMatricula, diaVencimento: m.diaVencimento };
}

function mapearMensalidade(m) {
  const matricula = estado.matriculas.find((x) => x.id === m.matriculaId);
  const aluno = estado.alunos.find((a) => a.id === matricula?.alunoId);
  return {
    id: m.id, alunoId: matricula?.alunoId ?? null, alunoNome: nomeAluno(matricula?.alunoId), matriculaId: m.matriculaId,
    telefoneResponsavel: aluno?.telefone || null,
    competenciaAno: m.competenciaAno, competenciaMes: m.competenciaMes, valor: m.valor,
    vencimento: m.vencimento, status: statusEfetivo(m), dataPagamento: m.dataPagamento, formaPagamento: m.formaPagamento,
    ultimoLembreteEm: m.ultimoLembreteEm || null,
  };
}

function mapearUsuario(u) {
  return { id: u.id, nome: u.nome, email: u.email, papel: u.papel, alunoId: u.alunoId, professorId: u.professorId, totpAtivado: u.totpAtivado };
}

// ---------- cálculos (dashboard, resumo, conquistas, evolução) ----------

function calcularDashboard() {
  const hoje = estado.hojeIso;
  const { ano, mes } = partesIso(hoje);
  const vencidas = estado.mensalidades.filter((m) => m.status === 'Pendente' && m.vencimento < hoje);
  const soma = (lista) => Math.round(lista.reduce((s, m) => s + Number(m.valor), 0) * 100) / 100;
  return {
    alunosAtivos: new Set(estado.matriculas.filter((m) => m.status === 'Ativa').map((m) => m.alunoId)).size,
    totalAlunos: estado.alunos.length,
    totalTurmas: estado.turmas.length,
    mensalidadesVencidas: vencidas.length,
    valorVencido: soma(vencidas),
    recebidoMes: soma(estado.mensalidades.filter((m) => m.status === 'Paga' && m.dataPagamento && partesIso(m.dataPagamento).ano === ano && partesIso(m.dataPagamento).mes === mes)),
    aReceberMes: soma(estado.mensalidades.filter((m) => m.status === 'Pendente' && m.competenciaAno === ano && m.competenciaMes === mes)),
  };
}

function calcularGraficos() {
  const hoje = estado.hojeIso;
  const { ano, mes } = partesIso(hoje);
  const soma = (lista) => Math.round(lista.reduce((s, m) => s + Number(m.valor), 0) * 100) / 100;
  const meses = [];
  for (let i = 5; i >= 0; i -= 1) {
    const comp = competenciaAdd(ano, mes, -i);
    meses.push({
      ano: comp.ano, mes: comp.mes,
      recebido: soma(estado.mensalidades.filter((m) => m.status === 'Paga' && m.dataPagamento && partesIso(m.dataPagamento).ano === comp.ano && partesIso(m.dataPagamento).mes === comp.mes)),
      aReceber: soma(estado.mensalidades.filter((m) => m.competenciaAno === comp.ano && m.competenciaMes === comp.mes && ['Pendente', 'Vencida'].includes(statusEfetivo(m, hoje)))),
    });
  }
  const vencidas = estado.mensalidades.filter((m) => m.status === 'Pendente' && m.vencimento < hoje);
  return {
    meses,
    inadimplencia: { quantidade: vencidas.length, valor: soma(vencidas) },
    alunosPorTurma: [...estado.turmas].sort((a, b) => a.nome.localeCompare(b.nome))
      .map((t) => ({ turmaNome: t.nome, alunos: estado.matriculas.filter((m) => m.turmaId === t.id && m.status === 'Ativa').length })),
  };
}

function calcularResumoTurma(turmaId) {
  const turma = estado.turmas.find((t) => t.id === Number(turmaId));
  if (!turma) throw erro('Turma não encontrada.');
  const alunos = alunosAtivosDaTurma(turma.id);
  const disciplinaIds = estado.disciplinas.filter((d) => d.turmaId === turma.id).map((d) => d.id);
  const notas = estado.notas.filter((n) => disciplinaIds.includes(n.disciplinaId));
  const frequencias = estado.frequencias.filter((f) => disciplinaIds.includes(f.disciplinaId));
  const medias = [];
  const atencao = [];
  for (const aluno of alunos) {
    const media = mediaPonderada(notas.filter((n) => n.alunoId === aluno.id));
    if (media !== null) medias.push(media);
    const freqAluno = frequencias.filter((f) => f.alunoId === aluno.id);
    const faltasPercentual = freqAluno.length
      ? Math.round((freqAluno.filter((f) => !f.presente).length / freqAluno.length) * 1000) / 10
      : null;
    const motivos = [];
    if (media !== null && media < 6) motivos.push(`Média ${fmt1(media)} abaixo de 6`);
    if (faltasPercentual !== null && faltasPercentual > 25) motivos.push(`Faltas em ${fmt1(faltasPercentual)}% das aulas`);
    if (motivos.length) atencao.push({ alunoId: aluno.id, nome: aluno.nome, media, faltasPercentual, motivo: motivos.join(' e ') });
  }
  return {
    turmaId: turma.id,
    turmaNome: turma.nome,
    totalAlunos: alunos.length,
    mediaGeral: medias.length ? Math.round((medias.reduce((s, m) => s + m, 0) / medias.length) * 100) / 100 : null,
    frequenciaMedia: frequencias.length ? Math.round((frequencias.filter((f) => f.presente).length / frequencias.length) * 1000) / 10 : null,
    atencao,
  };
}

function mediaDoMes(notas, ano, mes) {
  return mediaPonderada(notas.filter((n) => { const p = partesIso(n.data); return p.ano === ano && p.mes === mes; }));
}

function calcularConquistas(alunoId) {
  const hoje = estado.hojeIso;
  const { ano, mes } = partesIso(hoje);
  const notas = estado.notas.filter((n) => n.alunoId === alunoId);
  const frequencias = estado.frequencias.filter((f) => f.alunoId === alunoId);

  const totalNotas = notas.length;
  const primeirosPassos = {
    codigo: 'primeiros-passos', nome: 'Primeiros passos', descricao: 'Receba a primeira nota lançada.',
    conquistada: totalNotas >= 1, progresso: Math.min(totalNotas, 1), meta: 1,
    detalhe: totalNotas >= 1
      ? `Você já tem ${totalNotas} ${totalNotas === 1 ? 'nota lançada' : 'notas lançadas'}. Muito bem!`
      : 'Quando a primeira nota for lançada, esta conquista é sua.',
  };

  let melhorDisciplina = null;
  let melhorMedia = 0;
  for (const disciplina of estado.disciplinas) {
    const doAluno = notas.filter((n) => n.disciplinaId === disciplina.id);
    const media = mediaPonderada(doAluno);
    if (media !== null && (melhorDisciplina === null || media > melhorMedia)) {
      melhorMedia = media;
      melhorDisciplina = disciplina.nome;
    }
  }
  const estrela = {
    codigo: 'estrela-nas-notas', nome: 'Estrela nas notas', descricao: 'Alcance média 9 ou mais em alguma disciplina.',
    conquistada: melhorDisciplina !== null && melhorMedia >= 9,
    progresso: Math.min(melhorMedia, 9), meta: 9,
    detalhe: melhorDisciplina === null
      ? 'Lance notas para começar a brilhar.'
      : melhorMedia >= 9
        ? `Média ${fmt1(melhorMedia)} em ${melhorDisciplina}. Você brilhou!`
        : `Média ${fmt1(melhorMedia)} em ${melhorDisciplina}. Falta pouco para a estrela!`,
  };

  let presenca;
  if (frequencias.length === 0) {
    presenca = {
      codigo: 'presenca-fiel', nome: 'Presença fiel', descricao: 'Tenha 100% de presença em um mês, com pelo menos 2 aulas registradas.',
      conquistada: false, progresso: 0, meta: 2,
      detalhe: 'Ainda não há registros de presença. Participe das aulas para conquistar esta medalha.',
    };
  } else {
    const doMesCorrente = frequencias.filter((f) => { const p = partesIso(f.data); return p.ano === ano && p.mes === mes; });
    let doMes = doMesCorrente;
    if (doMes.length === 0) {
      const ultimo = [...frequencias].sort((a, b) => b.data.localeCompare(a.data))[0];
      const p = partesIso(ultimo.data);
      doMes = frequencias.filter((f) => { const q = partesIso(f.data); return q.ano === p.ano && q.mes === p.mes; });
    }
    const total = doMes.length;
    const presencas = doMes.filter((f) => f.presente).length;
    const mesNome = new Date(Date.UTC(partesIso(doMes[0].data).ano, partesIso(doMes[0].data).mes - 1, 1))
      .toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' });
    const conquistada = total >= 2 && presencas === total;
    presenca = {
      codigo: 'presenca-fiel', nome: 'Presença fiel', descricao: 'Tenha 100% de presença em um mês, com pelo menos 2 aulas registradas.',
      conquistada, progresso: presencas, meta: total,
      detalhe: conquistada
        ? `${presencas} de ${total} presenças em ${mesNome}. Mês perfeito!`
        : total < 2
          ? `${presencas} de ${total} presença em ${mesNome}. Mais uma aula presente e o mês fica perfeito.`
          : `${presencas} de ${total} presenças em ${mesNome}. Continue participando de todas as aulas!`,
    };
  }

  const anterior = competenciaAdd(ano, mes, -1);
  const mediaAtual = mediaDoMes(notas, ano, mes);
  const mediaAnterior = mediaDoMes(notas, anterior.ano, anterior.mes);
  let crescendo;
  if (mediaAtual !== null && mediaAnterior !== null) {
    crescendo = {
      codigo: 'crescendo', nome: 'Crescendo', descricao: 'Tenha média maior neste mês do que no mês passado.',
      conquistada: mediaAtual > mediaAnterior, progresso: mediaAtual, meta: mediaAnterior,
      detalhe: mediaAtual > mediaAnterior
        ? `Média ${fmt1(mediaAtual)} neste mês, contra ${fmt1(mediaAnterior)} no mês passado. Você está crescendo!`
        : `Média ${fmt1(mediaAtual)} neste mês, contra ${fmt1(mediaAnterior)} no mês passado. Continue se esforçando!`,
    };
  } else if (mediaAtual !== null) {
    crescendo = {
      codigo: 'crescendo', nome: 'Crescendo', descricao: 'Tenha média maior neste mês do que no mês passado.',
      conquistada: false, progresso: mediaAtual, meta: mediaAtual,
      detalhe: `Média ${fmt1(mediaAtual)} neste mês. No mês passado ainda não havia notas para comparar.`,
    };
  } else if (mediaAnterior !== null) {
    crescendo = {
      codigo: 'crescendo', nome: 'Crescendo', descricao: 'Tenha média maior neste mês do que no mês passado.',
      conquistada: false, progresso: 0, meta: mediaAnterior,
      detalhe: `Média ${fmt1(mediaAnterior)} no mês passado. Ainda não há notas neste mês.`,
    };
  } else {
    crescendo = {
      codigo: 'crescendo', nome: 'Crescendo', descricao: 'Tenha média maior neste mês do que no mês passado.',
      conquistada: false, progresso: 0, meta: 0,
      detalhe: 'Ainda não há notas para comparar os meses.',
    };
  }

  return [primeirosPassos, estrela, presenca, crescendo];
}

function agruparEvolucao(notas) {
  const grupos = new Map();
  for (const n of notas) {
    const p = partesIso(n.data);
    const chave = `${p.ano}-${p.mes}`;
    if (!grupos.has(chave)) grupos.set(chave, { ano: p.ano, mes: p.mes, notas: [] });
    grupos.get(chave).notas.push(n);
  }
  return [...grupos.values()]
    .sort((a, b) => (a.ano * 12 + a.mes) - (b.ano * 12 + b.mes))
    .map((g) => ({ ano: g.ano, mes: g.mes, media: mediaPonderada(g.notas) ?? 0 }));
}

function versiculoDaSemana(hoje = new Date()) {
  const semana = semanaIso(hoje);
  const item = VERSICULOS[semana % VERSICULOS.length];
  return { referencia: item.referencia, texto: item.texto, devocional: item.devocional, semana };
}

function calcularInicioAluno(usuario) {
  const alunoId = usuario.alunoId;
  const visiveis = turmasVisiveis(usuario);
  const evolucao = disciplinasDoAluno(alunoId).map((d) => ({
    disciplinaId: d.id,
    disciplina: d.nome,
    pontos: agruparEvolucao(estado.notas.filter((n) => n.disciplinaId === d.id && n.alunoId === alunoId)),
  }));
  const proximosEventos = estado.eventos
    .filter((e) => e.data >= estado.hojeIso && visivel(e.turmaId, visiveis))
    .sort((a, b) => a.data.localeCompare(b.data) || String(a.hora).localeCompare(String(b.hora)) || a.id - b.id)
    .slice(0, 3).map(mapearEvento);
  const avisosRecentes = estado.avisos
    .filter((a) => visivel(a.turmaId, visiveis))
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.id - a.id)
    .slice(0, 3).map(mapearAviso);
  return {
    versiculoSemana: versiculoDaSemana(),
    conquistas: calcularConquistas(alunoId),
    evolucao,
    proximosEventos,
    avisosRecentes,
  };
}

function calcularBoletim(alunoId) {
  return disciplinasDoAluno(alunoId).map((d) => {
    const notas = estado.notas
      .filter((n) => n.disciplinaId === d.id && n.alunoId === alunoId)
      .sort((a, b) => a.data.localeCompare(b.data));
    const freq = estado.frequencias.filter((f) => f.disciplinaId === d.id && f.alunoId === alunoId);
    return {
      disciplinaId: d.id,
      disciplina: d.nome,
      notas: notas.map((n) => ({ tipo: n.tipo, valor: n.valor, data: n.data })),
      media: mediaPonderada(notas),
      presencas: freq.filter((f) => f.presente).length,
      faltas: freq.filter((f) => !f.presente).length,
    };
  });
}

// ---------- CSV (mesmo formato do CsvService/ExportacoesController) ----------

function escaparCsv(campo) {
  const valor = campo ?? '';
  return /[;"\n\r]/.test(valor) ? `"${String(valor).replace(/"/g, '""')}"` : String(valor);
}

function dinheiroCsv(valor) {
  return Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function montarCsv(linhas) {
  return `\uFEFF${linhas.map((linha) => linha.map(escaparCsv).join(';')).join('\r\n')}\r\n`;
}

export function gerarCsvDemo(caminho, token) {
  const usuario = exigirUsuario(token);
  exigirPapel(usuario, 'Admin');
  const rota = String(caminho).split('?')[0];

  if (rota === '/api/exportacoes/alunos.csv') {
    const linhas = [['Nome', 'CPF', 'E-mail', 'Telefone', 'Nascimento']];
    for (const a of [...estado.alunos].sort((x, y) => x.nome.localeCompare(y.nome))) {
      linhas.push([a.nome, a.cpf, a.email, a.telefone, formatarData(a.dataNascimento)]);
    }
    return { nome: 'alunos.csv', conteudo: montarCsv(linhas) };
  }
  if (rota === '/api/exportacoes/mensalidades.csv') {
    const linhas = [['Aluno', 'Turma', 'Mês', 'Valor', 'Vencimento', 'Status', 'DataPagamento', 'FormaPagamento']];
    const ordenadas = [...estado.mensalidades].sort((x, y) => {
      const mx = estado.matriculas.find((m) => m.id === x.matriculaId);
      const my = estado.matriculas.find((m) => m.id === y.matriculaId);
      return (nomeAluno(mx?.alunoId) || '').localeCompare(nomeAluno(my?.alunoId) || '')
        || x.competenciaAno - y.competenciaAno || x.competenciaMes - y.competenciaMes;
    });
    for (const m of ordenadas) {
      const matricula = estado.matriculas.find((x) => x.id === m.matriculaId);
      linhas.push([
        nomeAluno(matricula?.alunoId), nomeTurma(matricula?.turmaId),
        `${String(m.competenciaMes).padStart(2, '0')}/${m.competenciaAno}`,
        dinheiroCsv(m.valor), formatarData(m.vencimento), statusEfetivo(m),
        m.dataPagamento ? formatarData(m.dataPagamento) : '', m.formaPagamento || '',
      ]);
    }
    return { nome: 'mensalidades.csv', conteudo: montarCsv(linhas) };
  }
  if (rota === '/api/exportacoes/notas.csv') {
    const linhas = [['Aluno', 'Disciplina', 'Turma', 'Tipo', 'Valor', 'Data']];
    const ordenadas = [...estado.notas].sort((x, y) => (nomeAluno(x.alunoId) || '').localeCompare(nomeAluno(y.alunoId) || '') || x.data.localeCompare(y.data));
    for (const n of ordenadas) {
      const disciplina = estado.disciplinas.find((d) => d.id === n.disciplinaId);
      linhas.push([nomeAluno(n.alunoId), disciplina?.nome, nomeTurma(disciplina?.turmaId), n.tipo, dinheiroCsv(n.valor), formatarData(n.data)]);
    }
    return { nome: 'notas.csv', conteudo: montarCsv(linhas) };
  }
  throw erro('Exportação não encontrada na demonstração.');
}

// ---------- documento de cobrança (boleto interno) ----------

function escaparHtml(texto) {
  return String(texto ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function gerarBoletoHtml(mensalidade) {
  const matricula = estado.matriculas.find((m) => m.id === mensalidade.matriculaId);
  const aluno = estado.alunos.find((a) => a.id === matricula?.alunoId);
  const turma = estado.turmas.find((t) => t.id === matricula?.turmaId);
  const curso = estado.cursos.find((c) => c.id === turma?.cursoId);
  const competencia = `${String(mensalidade.competenciaMes).padStart(2, '0')}/${mensalidade.competenciaAno}`;
  const valor = Number(mensalidade.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Documento de cobrança — mensalidade ${competencia}</title>
<style>body{font-family:Arial,sans-serif;margin:40px;color:#111}.caixa{border:2px solid #111;padding:24px;max-width:640px;margin:auto}h1{font-size:20px}table{width:100%;border-collapse:collapse}td{padding:8px;border-bottom:1px solid #ccc}.aviso{background:#fff3cd;border:1px solid #e6c200;padding:12px;margin-top:16px;font-size:13px}@media print{button{display:none}}</style></head>
<body><div class="caixa"><h1>Pequenos Discípulos — Documento de cobrança</h1>
<table>
<tr><td><strong>Aluno</strong></td><td>${escaparHtml(aluno?.nome)}</td></tr>
<tr><td><strong>CPF</strong></td><td>${escaparHtml(mascaraCpf(aluno?.cpf))}</td></tr>
<tr><td><strong>Curso</strong></td><td>${escaparHtml(curso?.nome)}</td></tr>
<tr><td><strong>Mês</strong></td><td>${competencia}</td></tr>
<tr><td><strong>Vencimento</strong></td><td>${formatarData(mensalidade.vencimento)}</td></tr>
<tr><td><strong>Valor</strong></td><td>${valor}</td></tr>
<tr><td><strong>Situação</strong></td><td>${statusEfetivo(mensalidade)}</td></tr>
</table>
<div class="aviso"><strong>Aviso:</strong> este é um documento interno de cobrança, sem integração bancária. Para pagar, procure a secretaria do curso (Pix, transferência ou dinheiro). Guarde o comprovante.</div>
<div class="aviso"><strong>Demonstração:</strong> documento gerado no navegador a partir de dados fictícios da versão de demonstração.</div>
<p><button onclick="window.print()">Imprimir</button></p>
</div></body></html>`;
}

// ---------- autenticação demo (2FA só para Admin, como no produto) ----------

function tokenDemo(usuario) { return `demo-${usuario.id}`; }

function loginDemo(corpo) {
  const email = String(corpo.email || '').trim().toLowerCase();
  const usuario = estado.usuarios.find((u) => u.email === email && u.senha === corpo.senha);
  if (!usuario) throw erro('E-mail ou senha inválidos.');
  // Professor e família entram direto; só a secretaria (Admin) passa pelo 2FA.
  if (usuario.papel !== 'Admin') {
    return { token: tokenDemo(usuario), nome: usuario.nome, papel: usuario.papel };
  }
  estado.seqDesafio += 1;
  estado.desafio = { token: `demo-desafio-${estado.seqDesafio}`, usuarioId: usuario.id };
  return usuario.totpAtivado
    ? { requer2fa: true, desafioToken: estado.desafio.token }
    : { requerConfigurar2fa: true, desafioToken: estado.desafio.token };
}

function validarDesafio(corpo) {
  if (!estado.desafio || corpo.desafioToken !== estado.desafio.token) {
    throw erro('Desafio expirado ou inválido. Faça login novamente.');
  }
  const usuario = estado.usuarios.find((u) => u.id === estado.desafio.usuarioId);
  if (!usuario) throw erro('Usuário não encontrado.');
  if (usuario.papel !== 'Admin') throw erro('A verificação em duas etapas é apenas para contas da secretaria.');
  return usuario;
}

function validarCodigoDemo(codigo) {
  if (!/^\d{6}$/.test(String(codigo || ''))) {
    throw erro('Código inválido. Na demonstração, digite qualquer código de 6 dígitos.');
  }
}

function registroAlunoDemo(corpo) {
  if (!cpfValido(corpo.cpf)) throw erro('CPF inválido.');
  const cpf = String(corpo.cpf).replace(/\D/g, '');
  const email = String(corpo.email || '').trim().toLowerCase();
  if (String(corpo.senha || '').length < 8) throw erro('A senha deve ter ao menos 8 caracteres.');
  if (estado.usuarios.some((u) => u.email === email)) throw erro('Já existe uma conta com este e-mail.');
  if (estado.alunos.some((a) => a.cpf === cpf)) throw erro('Já existe um aluno com este CPF.');
  const aluno = {
    id: proximoId('alunos'), nome: corpo.nome, cpf, email,
    telefone: corpo.telefone || '', dataNascimento: corpo.dataNascimento,
  };
  estado.alunos.push(aluno);
  const usuario = {
    id: proximoId('usuarios'), nome: corpo.nome, email, senha: corpo.senha,
    papel: 'Aluno', alunoId: aluno.id, professorId: null, totpAtivado: false,
  };
  estado.usuarios.push(usuario);
  return { alunoId: aluno.id, token: tokenDemo(usuario), nome: usuario.nome, papel: usuario.papel };
}

// ---------- roteador da API demo ----------

// Contas públicas da demonstração (só existem no modo demo; o build de
// produção nem inclui este módulo).
export const CONTAS_DEMO = [
  { rotulo: 'Família (Maria Clara)', email: 'maria@teologia.local', senha: 'aluno123' },
  { rotulo: 'Professor (Pr. Daniel)', email: 'professor@teologia.local', senha: 'prof123' },
  { rotulo: 'Secretaria (Admin, com 2FA demo)', email: 'admin@teologia.local', senha: 'admin123' },
];

export async function apiDemo(caminho, opcoes = {}, token = null) {
  const url = new URL(String(caminho), 'http://demo.local');
  const rota = url.pathname;
  const params = url.searchParams;
  const metodo = String(opcoes.method || 'GET').toUpperCase();
  const corpo = opcoes.body ? JSON.parse(opcoes.body) : {};

  // Autenticação
  if (metodo === 'POST' && rota === '/api/auth/login') return clonar(loginDemo(corpo));
  if (metodo === 'POST' && rota === '/api/auth/registro-aluno') return clonar(registroAlunoDemo(corpo));
  if (metodo === 'POST' && rota === '/api/auth/2fa/configurar') {
    const usuario = validarDesafio(corpo);
    if (usuario.totpAtivado) throw erro('O 2FA já está ativado para esta conta.');
    return {
      segredoManual: SEGREDO_2FA_DEMO,
      otpauthUrl: `otpauth://totp/Pequenos%20Discipulos%20(DEMO):${encodeURIComponent(usuario.email)}?secret=${SEGREDO_2FA_DEMO}&issuer=Pequenos%20Discipulos%20Demo`,
    };
  }
  if (metodo === 'POST' && rota === '/api/auth/2fa/ativar') {
    const usuario = validarDesafio(corpo);
    if (usuario.totpAtivado) throw erro('O 2FA já está ativado.');
    validarCodigoDemo(corpo.codigo);
    usuario.totpAtivado = true;
    estado.desafio = null;
    return { token: tokenDemo(usuario), nome: usuario.nome, papel: usuario.papel };
  }
  if (metodo === 'POST' && rota === '/api/auth/2fa/verificar') {
    const usuario = validarDesafio(corpo);
    if (!usuario.totpAtivado) throw erro('2FA não configurado para esta conta.');
    validarCodigoDemo(corpo.codigo);
    estado.desafio = null;
    return { token: tokenDemo(usuario), nome: usuario.nome, papel: usuario.papel };
  }
  if (metodo === 'GET' && rota === '/api/auth/eu') return clonar(mapearUsuario(exigirUsuario(token)));
  if (metodo === 'POST' && rota === '/api/auth/trocar-senha') {
    const usuario = exigirUsuario(token);
    if (corpo.senhaAtual !== usuario.senha) throw erro('A senha atual não confere.');
    if (String(corpo.novaSenha || '').length < 8) throw erro('A nova senha deve ter ao menos 8 caracteres.');
    if (corpo.novaSenha === usuario.senha) throw erro('A nova senha precisa ser diferente da atual.');
    usuario.senha = corpo.novaSenha;
    return { token: tokenDemo(usuario), nome: usuario.nome, papel: usuario.papel };
  }
  if (metodo === 'POST' && rota === '/api/auth/logout') { exigirUsuario(token); return { ok: true }; }

  const usuario = exigirUsuario(token);
  const visiveis = turmasVisiveis(usuario);
  let m;

  // Dashboard e exportações
  if (metodo === 'GET' && rota === '/api/dashboard') { exigirPapel(usuario, 'Admin'); return clonar(calcularDashboard()); }
  if (metodo === 'GET' && rota === '/api/dashboard/graficos') { exigirPapel(usuario, 'Admin'); return clonar(calcularGraficos()); }

  // Alunos
  if (rota === '/api/alunos' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin');
    const busca = (params.get('busca') || '').toLowerCase();
    const lista = [...estado.alunos]
      .filter((a) => !busca || a.nome.toLowerCase().includes(busca) || a.cpf.includes(busca))
      .sort((a, b) => a.nome.localeCompare(b.nome));
    return clonar(paginar(lista, params));
  }
  if (rota === '/api/alunos' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    if (!cpfValido(corpo.cpf)) throw erro('CPF inválido.');
    const cpf = String(corpo.cpf).replace(/\D/g, '');
    if (estado.alunos.some((a) => a.cpf === cpf)) throw erro('Já existe aluno com este CPF.');
    const aluno = {
      id: proximoId('alunos'), nome: corpo.nome, cpf,
      email: String(corpo.email || '').toLowerCase(), telefone: corpo.telefone || '', dataNascimento: corpo.dataNascimento,
    };
    estado.alunos.push(aluno);
    return clonar(aluno);
  }
  m = rota.match(/^\/api\/alunos\/(\d+)$/);
  if (m && metodo === 'PUT') {
    exigirPapel(usuario, 'Admin');
    const aluno = estado.alunos.find((a) => a.id === Number(m[1]));
    if (!aluno) throw erro('Aluno não encontrado.');
    if (!cpfValido(corpo.cpf)) throw erro('CPF inválido.');
    const cpf = String(corpo.cpf).replace(/\D/g, '');
    if (estado.alunos.some((a) => a.id !== aluno.id && a.cpf === cpf)) throw erro('Já existe aluno com este CPF.');
    aluno.nome = corpo.nome; aluno.cpf = cpf;
    aluno.email = String(corpo.email || '').toLowerCase();
    aluno.telefone = corpo.telefone || ''; aluno.dataNascimento = corpo.dataNascimento;
    return clonar(aluno);
  }

  // Professores, cursos, turmas, disciplinas
  if (rota === '/api/professores' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin');
    return clonar([...estado.professores].sort((a, b) => a.nome.localeCompare(b.nome)));
  }
  if (rota === '/api/professores' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    const email = String(corpo.email || '').toLowerCase();
    if (!String(corpo.nome || '').trim() || !email) throw erro('Nome e e-mail do professor são obrigatórios.');
    if (estado.professores.some((p) => p.email === email)) throw erro('Já existe professor com este e-mail.');
    const professor = { id: proximoId('professores'), nome: corpo.nome, email };
    estado.professores.push(professor);
    // Como no backend: com senha, cria também o acesso do professor.
    if (corpo.senha) {
      if (String(corpo.senha).length < 8) throw erro('A senha deve ter ao menos 8 caracteres.');
      estado.usuarios.push({ id: proximoId('usuarios'), nome: corpo.nome, email, senha: corpo.senha, papel: 'Professor', alunoId: null, professorId: professor.id, totpAtivado: false });
    }
    return clonar(professor);
  }
  if (rota === '/api/cursos' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin', 'Professor');
    return clonar([...estado.cursos].sort((a, b) => a.nome.localeCompare(b.nome)));
  }
  if (rota === '/api/cursos' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    if (!String(corpo.nome || '').trim()) throw erro('Nome do curso é obrigatório.');
    const curso = {
      id: proximoId('cursos'), nome: corpo.nome, descricao: corpo.descricao || '',
      cargaHoraria: Number(corpo.cargaHoraria) || 0, valorMensalidade: Number(corpo.valorMensalidade) || 0,
    };
    estado.cursos.push(curso);
    return clonar(curso);
  }
  m = rota.match(/^\/api\/cursos\/(\d+)$/);
  if (m && metodo === 'PUT') {
    exigirPapel(usuario, 'Admin');
    const curso = estado.cursos.find((c) => c.id === Number(m[1]));
    if (!curso) throw erro('Curso não encontrado.');
    curso.nome = corpo.nome; curso.descricao = corpo.descricao || '';
    curso.cargaHoraria = Number(corpo.cargaHoraria) || 0;
    curso.valorMensalidade = Number(corpo.valorMensalidade) || 0;
    return clonar(curso);
  }
  if (rota === '/api/turmas' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin', 'Professor');
    const lista = estado.turmas.filter((t) => usuario.papel !== 'Professor' || t.professorId === usuario.professorId);
    return clonar([...lista].sort((a, b) => a.nome.localeCompare(b.nome)).map(mapearTurma));
  }
  if (rota === '/api/turmas' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    if (!estado.cursos.some((c) => c.id === Number(corpo.cursoId))) throw erro('Curso não encontrado.');
    if (!estado.professores.some((p) => p.id === Number(corpo.professorId))) throw erro('Professor não encontrado.');
    const turma = { id: proximoId('turmas'), nome: corpo.nome, periodo: corpo.periodo, cursoId: Number(corpo.cursoId), professorId: Number(corpo.professorId) };
    estado.turmas.push(turma);
    return clonar(mapearTurma(turma));
  }
  m = rota.match(/^\/api\/turmas\/(\d+)\/alunos$/);
  if (m && metodo === 'GET') {
    exigirPapel(usuario, 'Admin', 'Professor');
    const turma = estado.turmas.find((t) => t.id === Number(m[1]));
    if (!turma) throw erro('Turma não encontrada.');
    if (usuario.papel === 'Professor' && turma.professorId !== usuario.professorId) throw erro('Você não tem permissão para esta ação.');
    return clonar(alunosAtivosDaTurma(turma.id).map((a) => ({
      id: a.id, nome: a.nome,
      matriculaId: estado.matriculas.find((x) => x.turmaId === turma.id && x.alunoId === a.id && x.status === 'Ativa')?.id ?? null,
    })));
  }
  m = rota.match(/^\/api\/turmas\/(\d+)\/resumo$/);
  if (m && metodo === 'GET') {
    exigirPapel(usuario, 'Admin', 'Professor');
    const turma = estado.turmas.find((t) => t.id === Number(m[1]));
    if (!turma) throw erro('Turma não encontrada.');
    if (usuario.papel === 'Professor' && turma.professorId !== usuario.professorId) throw erro('Você não tem permissão para esta ação.');
    return clonar(calcularResumoTurma(turma.id));
  }
  if (rota === '/api/disciplinas' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin', 'Professor');
    const turmaId = params.get('turmaId') ? Number(params.get('turmaId')) : null;
    const lista = estado.disciplinas.filter((d) => (!turmaId || d.turmaId === turmaId)
      && (usuario.papel !== 'Professor' || estado.turmas.find((t) => t.id === d.turmaId)?.professorId === usuario.professorId));
    return clonar([...lista].sort((a, b) => a.nome.localeCompare(b.nome)).map(mapearDisciplina));
  }
  if (rota === '/api/disciplinas' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    if (!estado.turmas.some((t) => t.id === Number(corpo.turmaId))) throw erro('Turma não encontrada.');
    const disciplina = { id: proximoId('disciplinas'), nome: corpo.nome, turmaId: Number(corpo.turmaId) };
    estado.disciplinas.push(disciplina);
    return clonar(mapearDisciplina(disciplina));
  }

  // Matrículas
  if (rota === '/api/matriculas' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin');
    const turmaId = params.get('turmaId') ? Number(params.get('turmaId')) : null;
    const lista = estado.matriculas
      .filter((x) => !turmaId || x.turmaId === turmaId)
      .sort((a, b) => (nomeAluno(a.alunoId) || '').localeCompare(nomeAluno(b.alunoId) || ''))
      .map(mapearMatricula);
    return clonar(paginar(lista, params));
  }
  if (rota === '/api/matriculas' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    if (!estado.alunos.some((a) => a.id === Number(corpo.alunoId))) throw erro('Aluno não encontrado.');
    if (!estado.turmas.some((t) => t.id === Number(corpo.turmaId))) throw erro('Turma não encontrada.');
    if (estado.matriculas.some((x) => x.alunoId === Number(corpo.alunoId) && x.turmaId === Number(corpo.turmaId) && x.status === 'Ativa')) {
      throw erro('O aluno já possui matrícula ativa nesta turma.');
    }
    const matricula = {
      id: proximoId('matriculas'), alunoId: Number(corpo.alunoId), turmaId: Number(corpo.turmaId),
      dataMatricula: estado.hojeIso, diaVencimento: Number(corpo.diaVencimento) || 10, status: 'Ativa',
    };
    estado.matriculas.push(matricula);
    return clonar(mapearMatricula(matricula));
  }
  m = rota.match(/^\/api\/matriculas\/(\d+)\/status$/);
  if (m && metodo === 'PATCH') {
    exigirPapel(usuario, 'Admin');
    const matricula = estado.matriculas.find((x) => x.id === Number(m[1]));
    if (!matricula) throw erro('Matrícula não encontrada.');
    if (!STATUS_MATRICULA.includes(corpo.status)) throw erro('Status inválido.');
    matricula.status = corpo.status;
    return { id: matricula.id, status: matricula.status };
  }

  // Mensalidades
  if (rota === '/api/mensalidades' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin');
    const status = params.get('status');
    const lista = [...estado.mensalidades]
      .sort((a, b) => b.vencimento.localeCompare(a.vencimento))
      .filter((x) => !status || statusEfetivo(x).toLowerCase() === status.toLowerCase())
      .map(mapearMensalidade);
    return clonar(paginar(lista, params));
  }
  if (rota === '/api/mensalidades/inadimplentes' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin');
    return clonar(estado.mensalidades
      .filter((x) => x.status === 'Pendente' && x.vencimento < estado.hojeIso)
      .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
      .map((x) => {
        const matricula = estado.matriculas.find((y) => y.id === x.matriculaId);
        const aluno = estado.alunos.find((a) => a.id === matricula?.alunoId);
        return {
          id: x.id, alunoId: matricula?.alunoId ?? null, alunoNome: nomeAluno(matricula?.alunoId),
          telefoneResponsavel: aluno?.telefone || null,
          competenciaAno: x.competenciaAno, competenciaMes: x.competenciaMes, valor: x.valor, vencimento: x.vencimento,
          diasAtraso: diffDiasIso(estado.hojeIso, x.vencimento),
          ultimoLembreteEm: x.ultimoLembreteEm || null,
        };
      }));
  }
  if (rota === '/api/mensalidades/gerar' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    const matricula = estado.matriculas.find((x) => x.id === Number(corpo.matriculaId));
    if (!matricula) throw erro('Matrícula não encontrada.');
    if (matricula.status !== 'Ativa') throw erro('A matrícula não está ativa.');
    const turma = estado.turmas.find((t) => t.id === matricula.turmaId);
    const curso = estado.cursos.find((c) => c.id === turma?.cursoId);
    let criadas = 0;
    let existentes = 0;
    for (let i = 0; i < Number(corpo.quantidade); i += 1) {
      const comp = competenciaAdd(Number(corpo.anoInicio), Number(corpo.mesInicio), i);
      if (estado.mensalidades.some((x) => x.matriculaId === matricula.id && x.competenciaAno === comp.ano && x.competenciaMes === comp.mes)) {
        existentes += 1;
        continue;
      }
      estado.mensalidades.push({
        id: proximoId('mensalidades'), matriculaId: matricula.id,
        competenciaAno: comp.ano, competenciaMes: comp.mes,
        valor: curso?.valorMensalidade ?? 0,
        vencimento: dataCompetencia(comp.ano, comp.mes, matricula.diaVencimento),
        status: 'Pendente', dataPagamento: null, formaPagamento: null, observacao: null,
      });
      criadas += 1;
    }
    return { criadas, existentes };
  }
  m = rota.match(/^\/api\/mensalidades\/(\d+)\/registrar-pagamento$/);
  if (m && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    const mensalidade = estado.mensalidades.find((x) => x.id === Number(m[1]));
    if (!mensalidade) throw erro('Mensalidade não encontrada.');
    if (mensalidade.status === 'Paga') throw erro('Esta mensalidade já está paga.');
    if (mensalidade.status === 'Cancelada') throw erro('Mensalidade cancelada não pode ser paga.');
    mensalidade.status = 'Paga';
    mensalidade.formaPagamento = corpo.forma || 'Pix';
    mensalidade.dataPagamento = corpo.dataPagamento || estado.hojeIso;
    mensalidade.observacao = corpo.observacao || null;
    return { id: mensalidade.id, status: mensalidade.status, dataPagamento: mensalidade.dataPagamento };
  }
  m = rota.match(/^\/api\/mensalidades\/(\d+)\/cancelar$/);
  if (m && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    const mensalidade = estado.mensalidades.find((x) => x.id === Number(m[1]));
    if (!mensalidade) throw erro('Mensalidade não encontrada.');
    if (mensalidade.status === 'Paga') throw erro('Mensalidade paga não pode ser cancelada.');
    mensalidade.status = 'Cancelada';
    return { id: mensalidade.id, status: mensalidade.status };
  }
  m = rota.match(/^\/api\/mensalidades\/(\d+)\/lembrete$/);
  if (m && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    const mensalidade = estado.mensalidades.find((x) => x.id === Number(m[1]));
    if (!mensalidade) throw erro('Mensalidade não encontrada.');
    if (mensalidade.status === 'Paga') throw erro('Esta mensalidade já está paga.');
    if (mensalidade.status === 'Cancelada') throw erro('Mensalidade cancelada não recebe lembrete.');
    mensalidade.ultimoLembreteEm = `${estado.hojeIso}T${new Date().toISOString().slice(11, 19)}Z`;
    mensalidade.lembretes = (mensalidade.lembretes || 0) + 1;
    return { id: mensalidade.id, canal: corpo.canal || 'WhatsApp', lembreteEm: mensalidade.ultimoLembreteEm, totalLembretes: mensalidade.lembretes };
  }

  // Notas e frequências
  if (rota === '/api/frequencias' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin', 'Professor');
    const disciplinaId = Number(params.get('disciplinaId'));
    if (!estado.disciplinas.some((d) => d.id === disciplinaId)) throw erro('Disciplina não encontrada.');
    if (!podeAcessarDisciplina(usuario, disciplinaId)) throw erro('Você não tem permissão para esta ação.');
    return clonar(estado.frequencias
      .filter((f) => f.disciplinaId === disciplinaId && f.data === params.get('data'))
      .sort((a, b) => a.alunoId - b.alunoId)
      .map((f) => ({ alunoId: f.alunoId, presente: f.presente })));
  }
  if (rota === '/api/frequencias' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin', 'Professor');
    if (!estado.disciplinas.some((d) => d.id === Number(corpo.disciplinaId))) throw erro('Disciplina não encontrada.');
    if (!podeAcessarDisciplina(usuario, corpo.disciplinaId)) throw erro('Você não tem permissão para esta ação.');
    for (const item of corpo.itens || []) {
      const existente = estado.frequencias.find((f) => f.disciplinaId === Number(corpo.disciplinaId) && f.alunoId === Number(item.alunoId) && f.data === corpo.data);
      if (existente) existente.presente = !!item.presente;
      else estado.frequencias.push({ id: proximoId('frequencias'), disciplinaId: Number(corpo.disciplinaId), alunoId: Number(item.alunoId), data: corpo.data, presente: !!item.presente });
    }
    return { registradas: (corpo.itens || []).length };
  }
  if (rota === '/api/notas/lote' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin', 'Professor');
    if (!['Prova', 'Trabalho'].includes(corpo.tipo)) throw erro('Tipo de nota inválido (Prova ou Trabalho).');
    const disciplina = estado.disciplinas.find((d) => d.id === Number(corpo.disciplinaId));
    if (!disciplina) throw erro('Disciplina não encontrada.');
    if (!podeAcessarDisciplina(usuario, disciplina.id)) throw erro('Você não tem permissão para esta ação.');
    const matriculados = new Set(alunosAtivosDaTurma(disciplina.turmaId).map((a) => a.id));
    let lancadas = 0;
    const erros = [];
    for (const item of corpo.itens || []) {
      if (Number(item.valor) < 0 || Number(item.valor) > 10) { erros.push({ alunoId: item.alunoId, erro: 'A nota deve estar entre 0 e 10.' }); continue; }
      if (!matriculados.has(Number(item.alunoId))) { erros.push({ alunoId: item.alunoId, erro: 'O aluno não está matriculado na turma desta disciplina.' }); continue; }
      estado.notas.push({ id: proximoId('notas'), disciplinaId: disciplina.id, alunoId: Number(item.alunoId), tipo: corpo.tipo, valor: Number(item.valor), data: corpo.data });
      lancadas += 1;
    }
    return { lancadas, erros };
  }
  if (rota === '/api/notas' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin', 'Professor');
    if (!['Prova', 'Trabalho'].includes(corpo.tipo)) throw erro('Tipo de nota inválido (Prova ou Trabalho).');
    if (!podeAcessarDisciplina(usuario, corpo.disciplinaId)) throw erro('Você não tem permissão para esta ação.');
    const disciplina = estado.disciplinas.find((d) => d.id === Number(corpo.disciplinaId));
    if (!disciplina || !alunosAtivosDaTurma(disciplina.turmaId).some((a) => a.id === Number(corpo.alunoId))) {
      throw erro('O aluno não está matriculado na turma desta disciplina.');
    }
    const nota = { id: proximoId('notas'), disciplinaId: disciplina.id, alunoId: Number(corpo.alunoId), tipo: corpo.tipo, valor: Number(corpo.valor), data: corpo.data };
    estado.notas.push(nota);
    return clonar(nota);
  }
  if (rota === '/api/notas' && metodo === 'GET') {
    exigirPapel(usuario, 'Admin', 'Professor');
    const disciplinaId = Number(params.get('disciplinaId'));
    if (!podeAcessarDisciplina(usuario, disciplinaId)) throw erro('Você não tem permissão para esta ação.');
    return clonar(estado.notas
      .filter((n) => n.disciplinaId === disciplinaId)
      .sort((a, b) => (nomeAluno(a.alunoId) || '').localeCompare(nomeAluno(b.alunoId) || '') || a.data.localeCompare(b.data))
      .map((n) => ({ id: n.id, alunoId: n.alunoId, alunoNome: nomeAluno(n.alunoId), tipo: n.tipo, valor: n.valor, data: n.data })));
  }

  // Avisos
  if (rota === '/api/avisos' && metodo === 'GET') {
    return clonar(estado.avisos
      .filter((a) => visivel(a.turmaId, visiveis))
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.id - a.id)
      .map(mapearAviso));
  }
  if (rota === '/api/avisos' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin', 'Professor');
    const turma = corpo.turmaId != null ? estado.turmas.find((t) => t.id === Number(corpo.turmaId)) : null;
    if (corpo.turmaId != null && !turma) throw erro('Turma não encontrada.');
    if (usuario.papel === 'Professor' && (!turma || turma.professorId !== usuario.professorId)) {
      throw erro('O professor só pode publicar avisos nas suas turmas.');
    }
    const aviso = {
      id: proximoId('avisos'), titulo: corpo.titulo, texto: corpo.texto,
      autorId: usuario.id, autorNome: usuario.nome, autorPapel: usuario.papel,
      turmaId: corpo.turmaId != null ? Number(corpo.turmaId) : null,
      criadoEm: `${estado.hojeIso}T${new Date().toISOString().slice(11, 19)}Z`,
    };
    estado.avisos.push(aviso);
    return clonar(mapearAviso(aviso));
  }
  m = rota.match(/^\/api\/avisos\/(\d+)$/);
  if (m && metodo === 'DELETE') {
    exigirPapel(usuario, 'Admin', 'Professor');
    const indice = estado.avisos.findIndex((a) => a.id === Number(m[1]));
    if (indice < 0) throw erro('Aviso não encontrado.');
    if (usuario.papel === 'Professor' && estado.avisos[indice].autorId !== usuario.id) {
      throw erro('O professor só pode apagar os próprios avisos.');
    }
    estado.avisos.splice(indice, 1);
    return {};
  }

  // Eventos
  if (rota === '/api/eventos' && metodo === 'GET') {
    const de = params.get('de') || estado.hojeIso;
    const ate = params.get('ate') || addDiasIso(de, 90);
    return clonar(estado.eventos
      .filter((e) => e.data >= de && e.data <= ate && visivel(e.turmaId, visiveis))
      .sort((a, b) => a.data.localeCompare(b.data) || String(a.hora).localeCompare(String(b.hora)) || a.id - b.id)
      .map(mapearEvento));
  }
  const montarEvento = (existente = null) => {
    if (!TIPOS_EVENTO.includes(corpo.tipo)) throw erro('Tipo de evento inválido (AulaEspecial, Apresentacao, Cultinho, ReuniaoPais ou Outro).');
    if (corpo.turmaId != null && !estado.turmas.some((t) => t.id === Number(corpo.turmaId))) throw erro('Turma não encontrada.');
    const evento = existente || { id: proximoId('eventos') };
    evento.titulo = corpo.titulo;
    evento.descricao = corpo.descricao || '';
    evento.data = corpo.data;
    evento.hora = corpo.hora || '';
    evento.local = corpo.local || '';
    evento.tipo = corpo.tipo;
    evento.turmaId = corpo.turmaId != null ? Number(corpo.turmaId) : null;
    return evento;
  };
  if (rota === '/api/eventos' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    const evento = montarEvento();
    estado.eventos.push(evento);
    return clonar(mapearEvento(evento));
  }
  m = rota.match(/^\/api\/eventos\/(\d+)$/);
  if (m && metodo === 'PUT') {
    exigirPapel(usuario, 'Admin');
    const existente = estado.eventos.find((e) => e.id === Number(m[1]));
    if (!existente) throw erro('Evento não encontrado.');
    return clonar(mapearEvento(montarEvento(existente)));
  }
  if (m && metodo === 'DELETE') {
    exigirPapel(usuario, 'Admin');
    const indice = estado.eventos.findIndex((e) => e.id === Number(m[1]));
    if (indice < 0) throw erro('Evento não encontrado.');
    estado.eventos.splice(indice, 1);
    return {};
  }

  // Materiais
  if (rota === '/api/materiais' && metodo === 'GET') {
    return clonar(estado.materiais
      .filter((x) => visivel(x.turmaId, visiveis))
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.id - a.id)
      .map(mapearMaterial));
  }
  const montarMaterial = (existente = null) => {
    if (!TIPOS_MATERIAL.includes(corpo.tipo)) throw erro('Tipo de material inválido (Pdf, Link, Video ou Outro).');
    if (!String(corpo.url || '').trim()) throw erro('URL é obrigatória.');
    if (corpo.turmaId != null && !estado.turmas.some((t) => t.id === Number(corpo.turmaId))) throw erro('Turma não encontrada.');
    const material = existente || { id: proximoId('materiais'), criadoEm: `${estado.hojeIso}T13:00:00Z` };
    material.titulo = corpo.titulo;
    material.descricao = corpo.descricao || '';
    material.tipo = corpo.tipo;
    material.url = corpo.url;
    material.turmaId = corpo.turmaId != null ? Number(corpo.turmaId) : null;
    return material;
  };
  if (rota === '/api/materiais' && metodo === 'POST') {
    exigirPapel(usuario, 'Admin');
    const material = montarMaterial();
    estado.materiais.push(material);
    return clonar(mapearMaterial(material));
  }
  m = rota.match(/^\/api\/materiais\/(\d+)$/);
  if (m && metodo === 'PUT') {
    exigirPapel(usuario, 'Admin');
    const existente = estado.materiais.find((x) => x.id === Number(m[1]));
    if (!existente) throw erro('Material não encontrado.');
    return clonar(mapearMaterial(montarMaterial(existente)));
  }
  if (m && metodo === 'DELETE') {
    exigirPapel(usuario, 'Admin');
    const indice = estado.materiais.findIndex((x) => x.id === Number(m[1]));
    if (indice < 0) throw erro('Material não encontrado.');
    estado.materiais.splice(indice, 1);
    return {};
  }

  // Área da família
  if (rota === '/api/aluno/inicio' && metodo === 'GET') {
    exigirPapel(usuario, 'Aluno');
    return clonar(calcularInicioAluno(usuario));
  }
  if (rota === '/api/aluno/boletim' && metodo === 'GET') {
    exigirPapel(usuario, 'Aluno');
    return clonar(calcularBoletim(usuario.alunoId));
  }
  if (rota === '/api/aluno/mensalidades' && metodo === 'GET') {
    exigirPapel(usuario, 'Aluno');
    const minhasMatriculas = new Set(estado.matriculas.filter((x) => x.alunoId === usuario.alunoId).map((x) => x.id));
    return clonar(estado.mensalidades
      .filter((x) => minhasMatriculas.has(x.matriculaId))
      .sort((a, b) => b.competenciaAno - a.competenciaAno || b.competenciaMes - a.competenciaMes)
      .map((x) => ({
        id: x.id, competenciaAno: x.competenciaAno, competenciaMes: x.competenciaMes,
        valor: x.valor, vencimento: x.vencimento, status: statusEfetivo(x), dataPagamento: x.dataPagamento,
        formaPagamento: x.formaPagamento || null,
      })));
  }
  m = rota.match(/^\/api\/mensalidades\/(\d+)\/documento$/);
  if (m && metodo === 'GET') {
    exigirPapel(usuario, 'Admin');
    const mensalidade = estado.mensalidades.find((x) => x.id === Number(m[1]));
    if (!mensalidade) throw erro('Mensalidade não encontrada.');
    return gerarBoletoHtml(mensalidade);
  }
  m = rota.match(/^\/api\/aluno\/mensalidades\/(\d+)\/boleto$/);
  if (m && metodo === 'GET') {
    exigirPapel(usuario, 'Aluno');
    const mensalidade = estado.mensalidades.find((x) => x.id === Number(m[1])
      && estado.matriculas.find((y) => y.id === x.matriculaId)?.alunoId === usuario.alunoId);
    if (!mensalidade) throw erro('Mensalidade não encontrada.');
    return gerarBoletoHtml(mensalidade);
  }
  if (rota === '/api/aluno/perfil' && metodo === 'GET') {
    exigirPapel(usuario, 'Aluno');
    const aluno = estado.alunos.find((a) => a.id === usuario.alunoId);
    if (!aluno) throw erro('Aluno não encontrado.');
    return clonar(aluno);
  }
  if (rota === '/api/aluno/perfil' && metodo === 'PUT') {
    exigirPapel(usuario, 'Aluno');
    const aluno = estado.alunos.find((a) => a.id === usuario.alunoId);
    if (!aluno) throw erro('Aluno não encontrado.');
    if (!corpo.senhaAtual) throw erro('Informe sua senha atual para salvar o contato.');
    if (corpo.senhaAtual !== usuario.senha) throw erro('A senha atual não confere. Confira e tente de novo.');
    const email = String(corpo.email || '').trim().toLowerCase();
    const telefone = String(corpo.telefone || '').replace(/\D/g, '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw erro('Confira o e-mail: falta o @ ou o final (ex.: familia@email.com).');
    if (telefone && telefone.length !== 10 && telefone.length !== 11) throw erro('Confira o telefone: DDD + número, com 10 ou 11 dígitos.');
    if (estado.usuarios.some((u) => u.id !== usuario.id && u.email === email)) throw erro('Este e-mail já está em uso por outra conta.');
    aluno.email = email;
    aluno.telefone = telefone;
    usuario.email = email;
    return clonar(aluno);
  }

  throw erro(`Rota não encontrada na demonstração: ${metodo} ${rota}`);
}
