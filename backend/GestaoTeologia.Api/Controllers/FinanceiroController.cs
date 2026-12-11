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
    public async Task<IActionResult> Listar([FromQuery] string? status, [FromQuery] string? busca, [FromQuery] int? alunoId, [FromQuery] int pagina = 1, [FromQuery] int tamanho = 20)
    {
        var (p, t) = Paginacao(pagina, tamanho);
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var q = _db.Mensalidades.Include(m => m.Matricula!).ThenInclude(m => m.Aluno).AsQueryable();

        // Filtro por status efetivo traduzido para a consulta (sem carregar tudo em memória).
        if (!string.IsNullOrWhiteSpace(status))
        {
            q = status.Trim().ToLowerInvariant() switch
            {
                "paga" => q.Where(m => m.Status == StatusMensalidade.Paga),
                "cancelada" => q.Where(m => m.Status == StatusMensalidade.Cancelada),
                "vencida" => q.Where(m => m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje),
                "pendente" => q.Where(m => m.Status == StatusMensalidade.Pendente && m.Vencimento >= hoje),
                _ => q.Where(m => false),
            };
        }
        if (alunoId is int aid) q = q.Where(m => m.Matricula!.AlunoId == aid);
        if (!string.IsNullOrWhiteSpace(busca))
        {
            var termo = busca.Trim();
            q = q.Where(m => m.Matricula!.Aluno!.Nome.Contains(termo));
        }

        var total = await q.CountAsync();
        var paginaItens = await q.OrderByDescending(m => m.Vencimento).ThenByDescending(m => m.Id)
            .Skip((p - 1) * t).Take(t)
            .Select(m => new
            {
                m.Id, AlunoNome = m.Matricula!.Aluno!.Nome, AlunoId = m.Matricula.AlunoId, m.MatriculaId, m.CompetenciaAno, m.CompetenciaMes, m.Valor, m.Vencimento,
                Status = m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje ? "Vencida" : m.Status.ToString(),
                DiasAtraso = m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje ? hoje.DayNumber - m.Vencimento.DayNumber : 0,
                m.DataPagamento, m.FormaPagamento,
            }).ToListAsync();
        var itens = paginaItens.Select(m => new
        {
            m.Id, m.AlunoNome, m.AlunoId, m.MatriculaId, m.CompetenciaAno, m.CompetenciaMes, m.Valor, m.Vencimento,
            m.Status, m.DiasAtraso, m.DataPagamento,
            FormaPagamento = m.FormaPagamento?.ToString(),
        }).ToList();
        return Ok(new PaginaResponse<object>(itens.Cast<object>().ToList(), total, p, t));
    }

    [HttpPost("gerar")]
    public async Task<IActionResult> Gerar(GerarMensalidadesRequest req)
    {
        if (req.AnoInicio < 2020 || req.AnoInicio > 2100) return BadRequest(new { erro = "Ano de início inválido." });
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
        if (req.DataPagamento > DateOnly.FromDateTime(DateTime.UtcNow)) return BadRequest(new { erro = "A data de pagamento não pode estar no futuro." });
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
        var ids = vencidas.Select(m => m.Id).ToList();
        var ultimosLembretes = await _db.LembretesCobranca
            .Where(l => ids.Contains(l.MensalidadeId))
            .GroupBy(l => l.MensalidadeId)
            .Select(g => new { MensalidadeId = g.Key, Ultimo = g.Max(l => l.RegistradoEm) })
            .ToDictionaryAsync(x => x.MensalidadeId, x => x.Ultimo);
        return Ok(vencidas.Select(m => new
        {
            m.Id, AlunoId = m.Matricula!.AlunoId, AlunoNome = m.Matricula!.Aluno!.Nome,
            AlunoTelefone = m.Matricula.Aluno.Telefone, TelefoneResponsavel = m.Matricula.Aluno.Telefone,
            AlunoEmail = m.Matricula.Aluno.Email,
            m.CompetenciaAno, m.CompetenciaMes, m.Valor, m.Vencimento,
            DiasAtraso = hoje.DayNumber - m.Vencimento.DayNumber,
            UltimoLembreteEm = ultimosLembretes.TryGetValue(m.Id, out var ultimo) ? ultimo : (DateTime?)null,
        }));
    }

    /// Registra que um lembrete de cobrança foi feito (ex.: texto copiado para o WhatsApp).
    [HttpPost("{id}/lembrete")]
    public async Task<IActionResult> RegistrarLembrete(int id, LembreteRequest req)
    {
        var m = await _db.Mensalidades.FindAsync(id);
        if (m is null) return NotFound(new { erro = "Mensalidade não encontrada." });
        if (m.Status == StatusMensalidade.Paga) return Conflict(new { erro = "Esta mensalidade já está paga." });
        if (m.Status == StatusMensalidade.Cancelada) return Conflict(new { erro = "Mensalidade cancelada não recebe lembrete." });
        var canal = string.IsNullOrWhiteSpace(req.Canal) ? "WhatsApp" : req.Canal.Trim();
        if (canal.Length > 40) return BadRequest(new { erro = "Canal inválido." });
        var lembrete = new LembreteCobranca
        {
            MensalidadeId = m.Id,
            Canal = canal,
            RegistradoPorUsuarioId = UsuarioId,
        };
        _db.LembretesCobranca.Add(lembrete);
        await _db.SaveChangesAsync();
        var total = await _db.LembretesCobranca.CountAsync(l => l.MensalidadeId == m.Id);
        return Ok(new { m.Id, canal = lembrete.Canal, lembreteEm = lembrete.RegistradoEm, totalLembretes = total });
    }

    /// Documento de cobrança da mensalidade para a secretaria mostrar ou imprimir
    /// para a família. É um documento interno do curso, sem validade bancária.
    [HttpGet("{id}/documento")]
    public async Task<IActionResult> Documento(int id)
    {
        var m = await _db.Mensalidades.Include(x => x.Matricula).FirstOrDefaultAsync(x => x.Id == id);
        if (m is null) return NotFound(new { erro = "Mensalidade não encontrada." });
        var html = await _pagamento.GerarDocumentoCobrancaAsync(m);
        return Content(html, "text/html");
    }

    /// Inadimplência agrupada por aluno: quem deve, quanto, desde quando e como contatar.
    [HttpGet("inadimplentes/resumo")]
    public async Task<IActionResult> InadimplentesResumo()
    {
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var vencidas = await _db.Mensalidades.Include(m => m.Matricula!).ThenInclude(m => m.Aluno)
            .Where(m => m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje)
            .OrderBy(m => m.Vencimento).ToListAsync();
        var porAluno = vencidas
            .GroupBy(m => m.Matricula!.AlunoId)
            .Select(g =>
            {
                var aluno = g.First().Matricula!.Aluno!;
                var maisAntiga = g.Min(m => m.Vencimento);
                return new
                {
                    alunoId = g.Key,
                    alunoNome = aluno.Nome,
                    alunoTelefone = aluno.Telefone,
                    alunoEmail = aluno.Email,
                    quantidade = g.Count(),
                    totalVencido = g.Sum(m => m.Valor),
                    vencimentoMaisAntigo = maisAntiga,
                    diasAtrasoMaximo = hoje.DayNumber - maisAntiga.DayNumber,
                };
            })
            .OrderByDescending(a => a.diasAtrasoMaximo)
            .ToList();
        return Ok(new
        {
            totalAlunos = porAluno.Count,
            totalMensalidades = vencidas.Count,
            totalVencido = vencidas.Sum(m => m.Valor),
            alunos = porAluno,
        });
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
        var limite = hoje.AddDays(7);
        var vencendo7 = await _db.Mensalidades
            .Where(m => m.Status == StatusMensalidade.Pendente && m.Vencimento >= hoje && m.Vencimento <= limite)
            .ToListAsync();
        var alunosInadimplentes = await _db.Mensalidades
            .Where(m => m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje)
            .Select(m => m.Matricula!.AlunoId).Distinct().CountAsync();
        return Ok(new
        {
            alunosAtivos,
            totalAlunos = await _db.Alunos.CountAsync(),
            totalTurmas = await _db.Turmas.CountAsync(),
            mensalidadesVencidas = vencidas.Count,
            valorVencido = vencidas.Sum(m => m.Valor),
            alunosInadimplentes,
            vencendoProximos7Dias = new { quantidade = vencendo7.Count, valor = vencendo7.Sum(m => m.Valor) },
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
