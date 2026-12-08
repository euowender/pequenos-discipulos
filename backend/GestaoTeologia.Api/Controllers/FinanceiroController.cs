using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Dtos;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Controllers;

[ApiController]
[Route("api/mensalidades")]
[Authorize(Roles = "Admin")]
public class MensalidadesController : BaseController
{
    private readonly AppDbContext _db;
    private readonly MensalidadeService _service;
    private readonly IPagamentoService _pagamento;
    public MensalidadesController(AppDbContext db, MensalidadeService service, IPagamentoService pagamento)
    { _db = db; _service = service; _pagamento = pagamento; }

    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] string? status, [FromQuery] int pagina = 1, [FromQuery] int tamanho = 20)
    {
        var (p, t) = Paginacao(pagina, tamanho);
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var q = _db.Mensalidades.Include(m => m.Matricula!).ThenInclude(m => m.Aluno).AsQueryable();
        var todas = await q.OrderByDescending(m => m.Vencimento).ToListAsync();
        var filtradas = todas.Where(m => status is null || MensalidadeService.StatusEfetivo(m, hoje).ToString().Equals(status, StringComparison.OrdinalIgnoreCase)).ToList();
        var itens = filtradas.Skip((p - 1) * t).Take(t).Select(m => new
        {
            m.Id, AlunoNome = m.Matricula!.Aluno!.Nome, m.MatriculaId, m.CompetenciaAno, m.CompetenciaMes, m.Valor, m.Vencimento,
            Status = MensalidadeService.StatusEfetivo(m, hoje).ToString(), m.DataPagamento,
            FormaPagamento = m.FormaPagamento?.ToString(),
        }).ToList();
        return Ok(new PaginaResponse<object>(itens.Cast<object>().ToList(), filtradas.Count, p, t));
    }

    [HttpPost("gerar")]
    public async Task<IActionResult> Gerar(GerarMensalidadesRequest req)
    {
        var matricula = await _db.Matriculas.Include(m => m.Turma).FirstOrDefaultAsync(m => m.Id == req.MatriculaId);
        if (matricula is null) return BadRequest(new { erro = "Matrícula não encontrada." });
        if (matricula.Status != StatusMatricula.Ativa) return BadRequest(new { erro = "A matrícula não está ativa." });
        var (criadas, existentes) = await _service.GerarAsync(matricula, req.AnoInicio, req.MesInicio, req.Quantidade);
        return Ok(new { criadas, existentes });
    }

    [HttpPost("{id}/registrar-pagamento")]
    public async Task<IActionResult> RegistrarPagamento(int id, RegistrarPagamentoRequest req)
    {
        var m = await _db.Mensalidades.FindAsync(id);
        if (m is null) return NotFound(new { erro = "Mensalidade não encontrada." });
        if (m.Status == StatusMensalidade.Paga) return Conflict(new { erro = "Esta mensalidade já está paga." });
        if (m.Status == StatusMensalidade.Cancelada) return Conflict(new { erro = "Mensalidade cancelada não pode ser paga." });
        if (!Enum.TryParse<FormaPagamento>(req.Forma, true, out var forma)) return BadRequest(new { erro = "Forma de pagamento inválida." });
        await _pagamento.RegistrarPagamentoAsync(m, forma, req.DataPagamento, req.Observacao);
        return Ok(new { m.Id, Status = m.Status.ToString(), m.DataPagamento });
    }

    [HttpPost("{id}/cancelar")]
    public async Task<IActionResult> Cancelar(int id)
    {
        var m = await _db.Mensalidades.FindAsync(id);
        if (m is null) return NotFound(new { erro = "Mensalidade não encontrada." });
        if (m.Status == StatusMensalidade.Paga) return Conflict(new { erro = "Mensalidade paga não pode ser cancelada." });
        m.Status = StatusMensalidade.Cancelada;
        await _db.SaveChangesAsync();
        return Ok(new { m.Id, Status = m.Status.ToString() });
    }

    [HttpGet("inadimplentes")]
    public async Task<IActionResult> Inadimplentes()
    {
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var vencidas = await _db.Mensalidades.Include(m => m.Matricula!).ThenInclude(m => m.Aluno)
            .Where(m => m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje)
            .OrderBy(m => m.Vencimento).ToListAsync();
        return Ok(vencidas.Select(m => new
        {
            m.Id, AlunoNome = m.Matricula!.Aluno!.Nome, m.CompetenciaAno, m.CompetenciaMes, m.Valor, m.Vencimento,
            DiasAtraso = hoje.DayNumber - m.Vencimento.DayNumber,
        }));
    }
}

[ApiController]
[Route("api/dashboard")]
[Authorize(Roles = "Admin")]
public class DashboardController : BaseController
{
    private readonly AppDbContext _db;
    public DashboardController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Resumo()
    {
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var alunosAtivos = await _db.Matriculas.Where(m => m.Status == StatusMatricula.Ativa).Select(m => m.AlunoId).Distinct().CountAsync();
        var vencidas = await _db.Mensalidades.Where(m => m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje).ToListAsync();
        // Soma no cliente: o SQLite não agrega decimal no servidor.
        var recebidoMes = (await _db.Mensalidades
            .Where(m => m.Status == StatusMensalidade.Paga && m.DataPagamento != null && m.DataPagamento.Value.Year == hoje.Year && m.DataPagamento.Value.Month == hoje.Month)
            .Select(m => m.Valor).ToListAsync()).Sum();
        var aReceberMes = (await _db.Mensalidades
            .Where(m => m.Status == StatusMensalidade.Pendente && m.CompetenciaAno == hoje.Year && m.CompetenciaMes == hoje.Month)
            .Select(m => m.Valor).ToListAsync()).Sum();
        return Ok(new
        {
            alunosAtivos,
            totalAlunos = await _db.Alunos.CountAsync(),
            totalTurmas = await _db.Turmas.CountAsync(),
            mensalidadesVencidas = vencidas.Count,
            valorVencido = vencidas.Sum(m => m.Valor),
            recebidoMes,
            aReceberMes,
        });
    }

    /// Dados para os gráficos do painel: últimos 6 meses, inadimplência e alunos por turma.
    [HttpGet("graficos")]
    public async Task<IActionResult> Graficos()
    {
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var mensalidades = await _db.Mensalidades.ToListAsync();

        var meses = new List<object>();
        for (var i = 5; i >= 0; i--)
        {
            var comp = hoje.AddMonths(-i);
            var recebido = mensalidades
                .Where(m => m.Status == StatusMensalidade.Paga && m.DataPagamento is DateOnly dp && dp.Year == comp.Year && dp.Month == comp.Month)
                .Sum(m => m.Valor);
            var aReceber = mensalidades
                .Where(m => m.CompetenciaAno == comp.Year && m.CompetenciaMes == comp.Month &&
                    MensalidadeService.StatusEfetivo(m, hoje) is StatusMensalidade.Pendente or StatusMensalidade.Vencida)
                .Sum(m => m.Valor);
            meses.Add(new { ano = comp.Year, mes = comp.Month, recebido, aReceber });
        }

        var vencidas = mensalidades.Where(m => m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje).ToList();
        var turmas = await _db.Turmas.OrderBy(t => t.Nome).ToListAsync();
        var matriculasAtivas = await _db.Matriculas.Where(m => m.Status == StatusMatricula.Ativa).ToListAsync();

        return Ok(new
        {
            meses,
            inadimplencia = new { quantidade = vencidas.Count, valor = vencidas.Sum(m => m.Valor) },
            alunosPorTurma = turmas.Select(t => new { turmaNome = t.Nome, alunos = matriculasAtivas.Count(m => m.TurmaId == t.Id) }),
        });
    }
}
