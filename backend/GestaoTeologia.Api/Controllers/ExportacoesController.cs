using System.Globalization;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Controllers;

/// Exportações CSV para a secretaria abrir no Excel (pt-BR, separador ';', BOM UTF-8).
[ApiController]
[Route("api/exportacoes")]
[Authorize(Roles = "Admin")]
public class ExportacoesController : BaseController
{
    private static readonly CultureInfo PtBr = new("pt-BR");
    private readonly AppDbContext _db;
    public ExportacoesController(AppDbContext db) => _db = db;

    private static string Dinheiro(decimal valor) => valor.ToString("N2", PtBr);
    private static string Data(DateOnly data) => data.ToString("dd/MM/yyyy", PtBr);

    private FileContentResult Csv(string nomeArquivo, IEnumerable<IEnumerable<string?>> linhas)
        => File(CsvService.Gerar(linhas), "text/csv; charset=utf-8", nomeArquivo);

    [HttpGet("alunos.csv")]
    public async Task<IActionResult> Alunos()
    {
        var alunos = await _db.Alunos.OrderBy(a => a.Nome).ToListAsync();
        var linhas = new List<IEnumerable<string?>> { new[] { "Nome", "CPF", "E-mail", "Telefone", "Nascimento" } };
        linhas.AddRange(alunos.Select(a => new[] { a.Nome, a.Cpf, a.Email, a.Telefone, Data(a.DataNascimento) }));
        return Csv("alunos.csv", linhas);
    }

    [HttpGet("mensalidades.csv")]
    public async Task<IActionResult> Mensalidades()
    {
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var mensalidades = await _db.Mensalidades
            .Include(m => m.Matricula!).ThenInclude(m => m.Aluno)
            .Include(m => m.Matricula!).ThenInclude(m => m.Turma)
            .OrderBy(m => m.Matricula!.Aluno!.Nome).ThenBy(m => m.CompetenciaAno).ThenBy(m => m.CompetenciaMes)
            .ToListAsync();
        var linhas = new List<IEnumerable<string?>> { new[] { "Aluno", "Turma", "Competência", "Valor", "Vencimento", "Status", "DataPagamento", "FormaPagamento" } };
        linhas.AddRange(mensalidades.Select(m => new[]
        {
            m.Matricula!.Aluno!.Nome,
            m.Matricula.Turma!.Nome,
            $"{m.CompetenciaMes:D2}/{m.CompetenciaAno}",
            Dinheiro(m.Valor),
            Data(m.Vencimento),
            MensalidadeService.StatusEfetivo(m, hoje).ToString(),
            m.DataPagamento is DateOnly dp ? Data(dp) : "",
            m.FormaPagamento?.ToString() ?? "",
        }));
        return Csv("mensalidades.csv", linhas);
    }

    [HttpGet("notas.csv")]
    public async Task<IActionResult> Notas()
    {
        var notas = await _db.Notas
            .Include(n => n.Aluno)
            .Include(n => n.Disciplina!).ThenInclude(d => d.Turma)
            .OrderBy(n => n.Aluno!.Nome).ThenBy(n => n.Data)
            .ToListAsync();
        var linhas = new List<IEnumerable<string?>> { new[] { "Aluno", "Disciplina", "Turma", "Tipo", "Valor", "Data" } };
        linhas.AddRange(notas.Select(n => new[]
        {
            n.Aluno!.Nome,
            n.Disciplina!.Nome,
            n.Disciplina.Turma!.Nome,
            n.Tipo.ToString(),
            Dinheiro(n.Valor),
            Data(n.Data),
        }));
        return Csv("notas.csv", linhas);
    }
}
