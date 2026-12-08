using GestaoTeologia.Api.Dominio;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Infra;

public static class Seed
{
    public static async Task AplicarAsync(AppDbContext db)
    {
        if (await db.Usuarios.AnyAsync()) return;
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

        db.Usuarios.Add(new Usuario { Nome = "Secretaria", Email = "admin@teologia.local", SenhaHash = BCrypt.Net.BCrypt.HashPassword("admin123"), Papel = Papel.Admin });
        db.Usuarios.Add(new Usuario { Nome = professor.Nome, Email = professor.Email, SenhaHash = BCrypt.Net.BCrypt.HashPassword("prof123"), Papel = Papel.Professor, ProfessorId = professor.Id });
        foreach (var a in alunos)
            db.Usuarios.Add(new Usuario { Nome = a.Nome, Email = a.Email, SenhaHash = BCrypt.Net.BCrypt.HashPassword("aluno123"), Papel = Papel.Aluno, AlunoId = a.Id });

        var matriculas = alunos.Select(a => new Matricula { AlunoId = a.Id, TurmaId = turmaA.Id, DataMatricula = hoje.AddMonths(-2), DiaVencimento = 10 }).ToList();
        db.Matriculas.AddRange(matriculas);
        await db.SaveChangesAsync();

        foreach (var a in alunos)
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
    }
}
