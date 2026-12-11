import React, { useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext.jsx';
import { api } from './api.js';
import Login from './paginas/Login.jsx';
import Cadastro from './paginas/Cadastro.jsx';
import { Configurar2fa, Verificar2fa } from './paginas/DoisFatores.jsx';
import { DashboardAdmin, AlunosAdmin, CursosAdmin, MatriculasAdmin, FinanceiroAdmin, EventosAdmin, AvisosAdmin, MateriaisAdmin } from './paginas/Admin.jsx';
import { TurmasProfessor, AvisosProfessor, ResumoProfessor } from './paginas/Professor.jsx';
import { BoletimAluno, MensalidadesAluno, PerfilAluno } from './paginas/Aluno.jsx';
import InicioAluno from './paginas/InicioAluno.jsx';
import { MuralAluno, CalendarioAluno, MateriaisAluno } from './paginas/Familia.jsx';
import { TurmasProfessor as NotasProfessor } from './paginas/Professor.jsx';
import { MARCA } from './marca.js';
import { destinoPorPapel, rotuloPapel } from './util.js';
import { BannerDemo, AvisoServidorAcordando } from './paginas/compartilhados.jsx';

function Layout({ children, links }) {
  const { usuario, sair } = useAuth();
  const [vencidas, setVencidas] = useState(0);
  useEffect(() => {
    if (usuario?.papel !== 'Admin') return;
    api('/api/dashboard').then((d) => setVencidas(d.mensalidadesVencidas || 0)).catch(() => {});
  }, [usuario]);
  const papel = rotuloPapel(usuario?.papel);
  return (
    <div className="layout">
      <header>
        <div className="marca-topo">
          <strong>{MARCA}</strong>
          <small>Curso de Teologia para Crianças</small>
        </div>
        <div className="quem-topo">
          <span>{usuario?.nome}</span>
          {papel && <span className="papel-chip">{papel}</span>}
          <button onClick={sair}>Sair</button>
        </div>
      </header>
      <nav aria-label="Navegação principal">
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} end={!!l.end}>
            {l.rotulo}
            {l.to === '/admin/financeiro' && vencidas > 0 && <span className="badge-nav" aria-hidden="true">{vencidas}</span>}
          </NavLink>
        ))}
      </nav>
      <main>
        <BannerDemo />
        <AvisoServidorAcordando />
        {children}
      </main>
    </div>
  );
}

function Protegida({ papel, children, links }) {
  const { usuario, carregando } = useAuth();
  if (carregando) return <p>Carregando…</p>;
  if (!usuario) return <Navigate to="/login" replace />;
  if (usuario.papel !== papel) return <Navigate to={destinoPorPapel(usuario.papel)} replace />;
  return <Layout links={links}>{children}</Layout>;
}

const linksAdmin = [
  { to: '/admin', rotulo: 'Resumo', end: true }, { to: '/admin/alunos', rotulo: 'Alunos' },
  { to: '/admin/cursos', rotulo: 'Cursos e turmas' }, { to: '/admin/matriculas', rotulo: 'Matrículas' },
  { to: '/admin/notas', rotulo: 'Notas e chamada' }, { to: '/admin/financeiro', rotulo: 'Financeiro' },
  { to: '/admin/eventos', rotulo: 'Eventos' }, { to: '/admin/avisos', rotulo: 'Avisos' },
  { to: '/admin/materiais', rotulo: 'Materiais' },
];
const linksProfessor = [
  { to: '/professor', rotulo: 'Minhas turmas', end: true },
  { to: '/professor/avisos', rotulo: 'Avisos' },
  { to: '/professor/resumo', rotulo: 'Resumo' },
];
const linksAluno = [
  { to: '/aluno', rotulo: 'Início', end: true }, { to: '/aluno/boletim', rotulo: 'Boletim' },
  { to: '/aluno/mural', rotulo: 'Mural' }, { to: '/aluno/calendario', rotulo: 'Calendário' },
  { to: '/aluno/materiais', rotulo: 'Materiais' }, { to: '/aluno/mensalidades', rotulo: 'Mensalidades' },
  { to: '/aluno/perfil', rotulo: 'Dados da criança' },
];

function PaginaNaoEncontrada() {
  const { usuario } = useAuth();
  return (
    <main className="centro pagina-suave">
      <div className="cartao">
        <h1>Página não encontrada</h1>
        <p>Este endereço não existe no Pequenos Discípulos. Confira o link ou volte para a tela inicial.</p>
        <p><NavLink className="botao-link primario" to={usuario ? destinoPorPapel(usuario.papel) : '/login'}>Ir para a tela inicial</NavLink></p>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/cadastro" element={<Cadastro />} />
        <Route path="/configurar-2fa" element={<Configurar2fa />} />
        <Route path="/verificar-2fa" element={<Verificar2fa />} />
        <Route path="/admin" element={<Protegida papel="Admin" links={linksAdmin}><DashboardAdmin /></Protegida>} />
        <Route path="/admin/alunos" element={<Protegida papel="Admin" links={linksAdmin}><AlunosAdmin /></Protegida>} />
        <Route path="/admin/cursos" element={<Protegida papel="Admin" links={linksAdmin}><CursosAdmin /></Protegida>} />
        <Route path="/admin/matriculas" element={<Protegida papel="Admin" links={linksAdmin}><MatriculasAdmin /></Protegida>} />
        <Route path="/admin/notas" element={<Protegida papel="Admin" links={linksAdmin}><NotasProfessor /></Protegida>} />
        <Route path="/admin/financeiro" element={<Protegida papel="Admin" links={linksAdmin}><FinanceiroAdmin /></Protegida>} />
        <Route path="/admin/eventos" element={<Protegida papel="Admin" links={linksAdmin}><EventosAdmin /></Protegida>} />
        <Route path="/admin/avisos" element={<Protegida papel="Admin" links={linksAdmin}><AvisosAdmin /></Protegida>} />
        <Route path="/admin/materiais" element={<Protegida papel="Admin" links={linksAdmin}><MateriaisAdmin /></Protegida>} />
        <Route path="/professor" element={<Protegida papel="Professor" links={linksProfessor}><TurmasProfessor /></Protegida>} />
        <Route path="/professor/avisos" element={<Protegida papel="Professor" links={linksProfessor}><AvisosProfessor /></Protegida>} />
        <Route path="/professor/resumo" element={<Protegida papel="Professor" links={linksProfessor}><ResumoProfessor /></Protegida>} />
        <Route path="/aluno" element={<Protegida papel="Aluno" links={linksAluno}><InicioAluno /></Protegida>} />
        <Route path="/aluno/boletim" element={<Protegida papel="Aluno" links={linksAluno}><BoletimAluno /></Protegida>} />
        <Route path="/aluno/mural" element={<Protegida papel="Aluno" links={linksAluno}><MuralAluno /></Protegida>} />
        <Route path="/aluno/calendario" element={<Protegida papel="Aluno" links={linksAluno}><CalendarioAluno /></Protegida>} />
        <Route path="/aluno/materiais" element={<Protegida papel="Aluno" links={linksAluno}><MateriaisAluno /></Protegida>} />
        <Route path="/aluno/mensalidades" element={<Protegida papel="Aluno" links={linksAluno}><MensalidadesAluno /></Protegida>} />
        <Route path="/aluno/perfil" element={<Protegida papel="Aluno" links={linksAluno}><PerfilAluno /></Protegida>} />
        <Route path="*" element={<PaginaNaoEncontrada />} />
      </Routes>
    </AuthProvider>
  );
}
