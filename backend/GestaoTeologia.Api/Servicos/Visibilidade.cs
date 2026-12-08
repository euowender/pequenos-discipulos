using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Infra;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Servicos;

/// Regra de visibilidade por turma (avisos, eventos e materiais):
/// Admin vê tudo; Professor vê os gerais e os das suas turmas;
/// Aluno vê os gerais e os das turmas com matrícula ativa.
public static class Visibilidade
{
    /// Turmas visíveis para o usuário; null = todas (Admin).
    public static async Task<List<int>?> TurmasVisiveisAsync(AppDbContext db, string papel, int? professorId, int? alunoId)
    {
        if (papel == "Admin") return null;
        if (papel == "Professor")
            return await db.Turmas.Where(t => t.ProfessorId == professorId).Select(t => t.Id).ToListAsync();
        return await db.Matriculas
            .Where(m => m.AlunoId == alunoId && m.Status == StatusMatricula.Ativa)
            .Select(m => m.TurmaId).Distinct().ToListAsync();
    }

    public static bool Visivel(int? turmaId, List<int>? turmasVisiveis)
        => turmasVisiveis is null || turmaId is null || turmasVisiveis.Contains(turmaId.Value);
}
