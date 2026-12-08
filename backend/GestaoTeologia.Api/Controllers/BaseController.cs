using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;

namespace GestaoTeologia.Api.Controllers;

public abstract class BaseController : ControllerBase
{
    protected int UsuarioId => int.Parse(User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")!.Value);
    protected string PapelAtual => User.FindFirst(ClaimTypes.Role)?.Value ?? "";
    protected int? AlunoIdAtual => int.TryParse(User.FindFirst("aluno_id")?.Value, out var v) ? v : null;
    protected int? ProfessorIdAtual => int.TryParse(User.FindFirst("professor_id")?.Value, out var v) ? v : null;

    protected static (int Pagina, int Tamanho) Paginacao(int pagina, int tamanho)
        => (Math.Max(1, pagina), Math.Clamp(tamanho, 1, 100));
}
