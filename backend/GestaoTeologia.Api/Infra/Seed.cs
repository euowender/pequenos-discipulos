using GestaoTeologia.Api.Dominio;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Infra;

public static class Seed
{
    /// Senhas públicas de demonstração: só valem em desenvolvimento/teste.
    /// Em produção, as senhas iniciais vêm das variáveis Seed__SenhaAdmin,
    /// Seed__SenhaProfessor e Seed__SenhaAluno; sem elas (ou com as senhas
    /// públicas), o seed se recusa a criar contas conhecidas pela internet.
    private static readonly string[] SenhasPublicas = { "admin123", "prof123", "aluno123", "senha123", "12345678" };

    public static async Task AplicarAsync(AppDbContext db, Microsoft.Extensions.Configuration.IConfiguration? config = null, bool producao = false)
    {
        if (await db.Usuarios.AnyAsync()) return;

        var senhaAdmin = config?["Seed:SenhaAdmin"] ?? "admin123";
        var senhaProfessor = config?["Seed:SenhaProfessor"] ?? "prof123";
        var senhaAluno = config?["Seed:SenhaAluno"] ?? "aluno123";
        if (producao && new[] { senhaAdmin, senhaProfessor, senhaAluno }
                .Any(s => s.Length < 8 || SenhasPublicas.Contains(s)))
        {
            throw new InvalidOperationException(
                "Seed de produção sem senhas seguras: defina Seed__SenhaAdmin, Seed__SenhaProfessor e Seed__SenhaAluno (8+ caracteres, diferentes das senhas públicas de demonstração) ou desligue Seed__Enabled.");
        }

        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);

        var professor = new Professor { Nome = "Pr. Daniel Souza", Email = "professor@teologia.local" };
        db.Professores.Add(professor);
        var curso = new Curso { Nome = "Teologia para Crianças", Descricao = "Histórias da Bíblia e fundamentos da fé para crianças, com acompanhamento das famílias.", CargaHoraria = 480, ValorMensalidade = 180m };
        db.Cursos.Add(curso);
        await db.SaveChangesAsync();

        var turmaA = new Turma { Nome = "Turma A — Noite", Periodo = "2026.1", CursoId = curso.Id, ProfessorId = professor.Id };
        var turmaB = new Turma { Nome = "Turma B — Sábado", Periodo = "2026.1", CursoId = curso.Id, ProfessorId = professor.Id };
        db.Turmas.AddRange(turmaA, turmaB);
        await db.SaveChangesAsync();

        var d1 = new Disciplina { Nome = "Histórias do Antigo Testamento", TurmaId = turmaA.Id };
        var d2 = new Disciplina { Nome = "Quem é Deus?", TurmaId = turmaA.Id };
        var d3 = new Disciplina { Nome = "Parábolas de Jesus", TurmaId = turmaB.Id };
        db.Disciplinas.AddRange(d1, d2, d3);

        var alunos = new[]
        {
            new Aluno { Nome = "Maria Clara Santos", Cpf = "52998224725", Email = "maria@teologia.local", Telefone = "11987654321", DataNascimento = new DateOnly(2004, 5, 12) },
            new Aluno { Nome = "João Pedro Almeida", Cpf = "39053344705", Email = "joao@teologia.local", Telefone = "11987654322", DataNascimento = new DateOnly(2002, 9, 3) },
            new Aluno { Nome = "Ana Beatriz Lima", Cpf = "14538206717", Email = "ana@teologia.local", Telefone = "11987654323", DataNascimento = new DateOnly(2005, 1, 27) },
        };
        db.Alunos.AddRange(alunos);
        await db.SaveChangesAsync();

        var usuarioAdmin = new Usuario { Nome = "Secretaria", Email = "admin@teologia.local", SenhaHash = BCrypt.Net.BCrypt.HashPassword(senhaAdmin), Papel = Papel.Admin };
        var usuarioProfessor = new Usuario { Nome = professor.Nome, Email = professor.Email, SenhaHash = BCrypt.Net.BCrypt.HashPassword(senhaProfessor), Papel = Papel.Professor, ProfessorId = professor.Id };
        db.Usuarios.AddRange(usuarioAdmin, usuarioProfessor);
        foreach (var a in alunos)
            db.Usuarios.Add(new Usuario { Nome = a.Nome, Email = a.Email, SenhaHash = BCrypt.Net.BCrypt.HashPassword(senhaAluno), Papel = Papel.Aluno, AlunoId = a.Id });

        var matriculas = alunos.Select(a => new Matricula { AlunoId = a.Id, TurmaId = turmaA.Id, DataMatricula = hoje.AddMonths(-2), DiaVencimento = 10 }).ToList();
        db.Matriculas.AddRange(matriculas);
        await db.SaveChangesAsync();

        // Maria Clara (alunos[0]): notas em dois meses para a evolução e as conquistas
        // aparecerem — mês anterior mais baixo, mês atual mais alto, presença perfeita no mês.
        var maria = alunos[0];
        var mesAnterior = hoje.AddMonths(-1);
        db.Notas.Add(new Nota { DisciplinaId = d1.Id, AlunoId = maria.Id, Tipo = TipoNota.Prova, Valor = 6.0m, Data = new DateOnly(mesAnterior.Year, mesAnterior.Month, 5) });
        db.Notas.Add(new Nota { DisciplinaId = d1.Id, AlunoId = maria.Id, Tipo = TipoNota.Trabalho, Valor = 6.5m, Data = new DateOnly(mesAnterior.Year, mesAnterior.Month, 12) });
        db.Notas.Add(new Nota { DisciplinaId = d2.Id, AlunoId = maria.Id, Tipo = TipoNota.Prova, Valor = 7.0m, Data = new DateOnly(mesAnterior.Year, mesAnterior.Month, 15) });
        db.Notas.Add(new Nota { DisciplinaId = d1.Id, AlunoId = maria.Id, Tipo = TipoNota.Prova, Valor = 9.5m, Data = hoje.Day > 1 ? hoje.AddDays(-1) : hoje });
        db.Notas.Add(new Nota { DisciplinaId = d1.Id, AlunoId = maria.Id, Tipo = TipoNota.Trabalho, Valor = 10m, Data = hoje });
        var diasPresenca = new SortedSet<DateOnly>();
        for (var d = hoje; d.Month == hoje.Month && diasPresenca.Count < 3; d = d.AddDays(-3)) diasPresenca.Add(d);
        for (var dia = 1; diasPresenca.Count < 3; dia++) diasPresenca.Add(new DateOnly(hoje.Year, hoje.Month, dia));
        foreach (var dia in diasPresenca)
            db.Frequencias.Add(new Frequencia { DisciplinaId = d1.Id, AlunoId = maria.Id, Data = dia, Presente = true });

        foreach (var a in alunos.Skip(1))
        {
            db.Notas.Add(new Nota { DisciplinaId = d1.Id, AlunoId = a.Id, Tipo = TipoNota.Prova, Valor = 8.5m, Data = hoje.AddDays(-20) });
            db.Notas.Add(new Nota { DisciplinaId = d1.Id, AlunoId = a.Id, Tipo = TipoNota.Trabalho, Valor = 9.0m, Data = hoje.AddDays(-10) });
            db.Notas.Add(new Nota { DisciplinaId = d2.Id, AlunoId = a.Id, Tipo = TipoNota.Prova, Valor = 7.0m, Data = hoje.AddDays(-15) });
            db.Frequencias.Add(new Frequencia { DisciplinaId = d1.Id, AlunoId = a.Id, Data = hoje.AddDays(-7), Presente = true });
        }
        foreach (var m in matriculas)
        {
            db.Mensalidades.Add(new Mensalidade { MatriculaId = m.Id, CompetenciaAno = hoje.AddMonths(-1).Year, CompetenciaMes = hoje.AddMonths(-1).Month, Valor = 180m, Vencimento = hoje.AddMonths(-1).AddDays(9 - hoje.Day + 1), Status = StatusMensalidade.Paga, FormaPagamento = FormaPagamento.Pix, DataPagamento = hoje.AddMonths(-1) });
            db.Mensalidades.Add(new Mensalidade { MatriculaId = m.Id, CompetenciaAno = hoje.Year, CompetenciaMes = hoje.Month, Valor = 180m, Vencimento = new DateOnly(hoje.Year, hoje.Month, 10), Status = StatusMensalidade.Pendente });
        }
        await db.SaveChangesAsync();

        // Mural, calendário e materiais de apoio.
        db.Avisos.Add(new Aviso
        {
            Titulo = "Bem-vindos ao novo período!",
            Texto = "Que alegria começar mais um período com vocês! As aulas já começaram e preparamos muitas histórias, músicas e atividades para as crianças. Qualquer dúvida, procurem a secretaria.",
            AutorUsuarioId = usuarioAdmin.Id, AutorNome = usuarioAdmin.Nome, AutorPapel = "Admin",
            TurmaId = null, CriadoEm = DateTime.UtcNow.AddDays(-2),
        });
        db.Avisos.Add(new Aviso
        {
            Titulo = "Versículo para memorizar em família",
            Texto = "Nesta semana, a Turma A vai memorizar o versículo da semana. Leiam juntos em casa e ajudem as crianças a recitar na próxima aula. O material para colorir já está na área de materiais!",
            AutorUsuarioId = usuarioProfessor.Id, AutorNome = usuarioProfessor.Nome, AutorPapel = "Professor",
            TurmaId = turmaA.Id, CriadoEm = DateTime.UtcNow.AddDays(-1),
        });

        db.Eventos.Add(new Evento
        {
            Titulo = "Cultinho das crianças", Descricao = "Um momento de louvor, história bíblica e oração feito para as crianças, com as famílias convidadas.",
            Data = hoje.AddDays(5), Hora = "09:00", Local = "Salão principal", Tipo = TipoEvento.Cultinho, TurmaId = null, CriadoEm = DateTime.UtcNow,
        });
        db.Eventos.Add(new Evento
        {
            Titulo = "Reunião de pais da Turma A", Descricao = "Conversa sobre o andamento da turma, o calendário do período e como acompanhar as crianças em casa.",
            Data = hoje.AddDays(12), Hora = "19:30", Local = "Sala 2", Tipo = TipoEvento.ReuniaoPais, TurmaId = turmaA.Id, CriadoEm = DateTime.UtcNow,
        });
        db.Eventos.Add(new Evento
        {
            Titulo = "Apresentação das crianças", Descricao = "As crianças vão apresentar músicas e versículos aprendidos nas aulas. Tragam a família para celebrar!",
            Data = hoje.AddDays(20), Hora = "18:00", Local = "Auditório", Tipo = TipoEvento.Apresentacao, TurmaId = null, CriadoEm = DateTime.UtcNow,
        });

        db.Materiais.Add(new Material
        {
            Titulo = "Colorir: a arca de Noé", Descricao = "Desenho da arca de Noé para colorir em família, reforçando a história contada na aula.",
            Tipo = TipoMaterial.Pdf, Url = "/materiais/colorir-arca-de-noe.pdf", TurmaId = null, CriadoEm = DateTime.UtcNow.AddDays(-3),
        });
        db.Materiais.Add(new Material
        {
            Titulo = "Ligue os animais", Descricao = "Atividade de ligar cada animal ao seu par, como na história da arca de Noé.",
            Tipo = TipoMaterial.Pdf, Url = "/materiais/ligue-os-animais.pdf", TurmaId = turmaA.Id, CriadoEm = DateTime.UtcNow.AddDays(-2),
        });
        db.Materiais.Add(new Material
        {
            Titulo = "Versículo para memorizar", Descricao = "Cartão com o versículo da semana para imprimir, colorir e guardar na Bíblia da criança.",
            Tipo = TipoMaterial.Pdf, Url = "/materiais/versiculo-para-memorizar.pdf", TurmaId = null, CriadoEm = DateTime.UtcNow.AddDays(-1),
        });
        await db.SaveChangesAsync();
    }
}
