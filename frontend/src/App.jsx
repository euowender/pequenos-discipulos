import React from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext.jsx';
import Login from './paginas/Login.jsx';
import Cadastro from './paginas/Cadastro.jsx';
import { Configurar2fa, Verificar2fa } from './paginas/DoisFatores.jsx';
import { DashboardAdmin, AlunosAdmin, CursosAdmin, MatriculasAdmin, FinanceiroAdmin } from './paginas/Admin.jsx';
import { TurmasProfessor } from './paginas/Professor.jsx';
import { BoletimAluno, MensalidadesAluno, PerfilAluno } from './paginas/Aluno.jsx';
import { TurmasProfessor as NotasProfessor } from './paginas/Professor.jsx';
import { MARCA } from './marca.js';

function Layout({ children, links }) {
  const { usuario, sair } = useAuth();
  return (
    <div className="layout">
      <header>
        <strong>{MARCA}</strong>
        <span>{usuario?.nome} ({usuario?.papel})</span>
        <button onClick={sair}>Sair</button>
      </header>
      <nav aria-label="Navegação principal">
        {links.map((l) => <NavLink key={l.to} to={l.to}>{l.rotulo}</NavLink>)}
      </nav>
      <main>{children}</main>
    </div>
  );
}

function Protegida({ papel, children, links }) {
  const { usuario, carregando } = useAuth();
  if (carregando) return <p>Carregando…</p>;
  if (!usuario) return <Navigate to="/login" replace />;
  if (usuario.papel !== papel) return <Navigate to="/login" replace />;
  return <Layout links={links}>{children}</Layout>;
}

const linksAdmin = [
  { to: '/admin', rotulo: 'Resumo' }, { to: '/admin/alunos', rotulo: 'Alunos' },
  { to: '/admin/cursos', rotulo: 'Cursos e turmas' }, { to: '/admin/matriculas', rotulo: 'Matrículas' },
  { to: '/admin/notas', rotulo: 'Notas e chamada' }, { to: '/admin/financeiro', rotulo: 'Financeiro' },
];
const linksProfessor = [{ to: '/professor', rotulo: 'Minhas turmas' }];
const linksAluno = [
  { to: '/aluno', rotulo: 'Boletim' }, { to: '/aluno/mensalidades', rotulo: 'Mensalidades' }, { to: '/aluno/perfil', rotulo: 'Dados da criança' },
];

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
        <Route path="/professor" element={<Protegida papel="Professor" links={linksProfessor}><TurmasProfessor /></Protegida>} />
        <Route path="/aluno" element={<Protegida papel="Aluno" links={linksAluno}><BoletimAluno /></Protegida>} />
        <Route path="/aluno/mensalidades" element={<Protegida papel="Aluno" links={linksAluno}><MensalidadesAluno /></Protegida>} />
        <Route path="/aluno/perfil" element={<Protegida papel="Aluno" links={linksAluno}><PerfilAluno /></Protegida>} />
      </Routes>
    </AuthProvider>
  );
}
