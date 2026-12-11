using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Infra;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Servicos;

/// Abstração de pagamento. Nesta etapa, a implementação é manual (baixa registrada pela secretaria).
/// Um gateway (ex.: Asaas) pode ser plugado depois implementando esta interface, sem mudar o domínio.
public interface IPagamentoService
{
    Task RegistrarPagamentoAsync(Mensalidade mensalidade, FormaPagamento forma, DateOnly dataPagamento, string? observacao);
    Task<string> GerarDocumentoCobrancaAsync(Mensalidade mensalidade);
}

public class PagamentoManualService : IPagamentoService
{
    private readonly AppDbContext _db;
    public PagamentoManualService(AppDbContext db) => _db = db;

    public async Task RegistrarPagamentoAsync(Mensalidade mensalidade, FormaPagamento forma, DateOnly dataPagamento, string? observacao)
    {
        mensalidade.Status = StatusMensalidade.Paga;
        mensalidade.FormaPagamento = forma;
        mensalidade.DataPagamento = dataPagamento;
        mensalidade.Observacao = observacao;
        await _db.SaveChangesAsync();
    }

    public async Task<string> GerarDocumentoCobrancaAsync(Mensalidade mensalidade)
    {
        var m = await _db.Mensalidades
            .Include(x => x.Matricula!).ThenInclude(x => x.Aluno)
            .Include(x => x.Matricula!).ThenInclude(x => x.Turma!).ThenInclude(x => x.Curso)
            .FirstAsync(x => x.Id == mensalidade.Id);
        return BoletoDocumento.GerarHtml(m);
    }
}

public static class BoletoDocumento
{
    /// Documento interno de cobrança (imprimível). Não é boleto bancário: sem integração com banco/gateway nesta etapa.
    public static string GerarHtml(Mensalidade m)
    {
        var aluno = m.Matricula?.Aluno;
        var curso = m.Matricula?.Turma?.Curso;
        var valor = m.Valor.ToString("C", new System.Globalization.CultureInfo("pt-BR"));
        var venc = m.Vencimento.ToString("dd/MM/yyyy");
        var competencia = $"{m.CompetenciaMes:D2}/{m.CompetenciaAno}";
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var statusEfetivo = MensalidadeService.StatusEfetivo(m, hoje);
        var situacao = statusEfetivo switch
        {
            StatusMensalidade.Paga => $"Paga em {m.DataPagamento:dd/MM/yyyy}",
            StatusMensalidade.Vencida => $"Vencida há {hoje.DayNumber - m.Vencimento.DayNumber} dia(s)",
            StatusMensalidade.Cancelada => "Cancelada",
            _ => "A vencer",
        };
        static string E(string? texto) => System.Net.WebUtility.HtmlEncode(texto ?? "");
        return $@"<!DOCTYPE html><html lang=""pt-BR""><head><meta charset=""utf-8""><title>Documento de cobrança — mensalidade {competencia}</title>
<style>body{{font-family:Arial,sans-serif;margin:40px;color:#111}}.caixa{{border:2px solid #111;padding:24px;max-width:640px;margin:auto}}h1{{font-size:20px}}table{{width:100%;border-collapse:collapse}}td{{padding:8px;border-bottom:1px solid #ccc}}.aviso{{background:#fff3cd;border:1px solid #e6c200;padding:12px;margin-top:16px;font-size:13px}}@media print{{button{{display:none}}}}</style></head>
<body><div class=""caixa""><h1>Pequenos Discípulos — Documento de cobrança</h1>
<table>
<tr><td><strong>Aluno</strong></td><td>{E(aluno?.Nome)}</td></tr>
<tr><td><strong>CPF</strong></td><td>{E(aluno?.Cpf)}</td></tr>
<tr><td><strong>Curso</strong></td><td>{E(curso?.Nome)}</td></tr>
<tr><td><strong>Competência</strong></td><td>{competencia}</td></tr>
<tr><td><strong>Vencimento</strong></td><td>{venc}</td></tr>
<tr><td><strong>Valor</strong></td><td>{valor}</td></tr>
<tr><td><strong>Situação</strong></td><td>{situacao}</td></tr>
</table>
<div class=""aviso""><strong>Aviso:</strong> este é um documento interno de cobrança, sem integração bancária. Para pagar, procure a secretaria do curso (Pix, transferência ou dinheiro). Guarde o comprovante.</div>
<p><button onclick=""window.print()"">Imprimir</button></p>
</div></body></html>";
    }
}

public class MensalidadeService
{
    private readonly AppDbContext _db;
    public MensalidadeService(AppDbContext db) => _db = db;

    /// Gera mensalidades de uma matrícula para um intervalo de competências. Idempotente por competência.
    public async Task<(int Criadas, int Existentes)> GerarAsync(Matricula matricula, int anoInicio, int mesInicio, int quantidade)
    {
        var curso = await _db.Cursos.FirstAsync(c => c.Id == matricula.Turma!.CursoId);
        var criadas = 0; var existentes = 0;
        var data = new DateOnly(anoInicio, mesInicio, 1);
        for (var i = 0; i < quantidade; i++)
        {
            var comp = data.AddMonths(i);
            var existe = await _db.Mensalidades.AnyAsync(m => m.MatriculaId == matricula.Id && m.CompetenciaAno == comp.Year && m.CompetenciaMes == comp.Month);
            if (existe) { existentes++; continue; }
            var dia = Math.Min(matricula.DiaVencimento, DateTime.DaysInMonth(comp.Year, comp.Month));
            _db.Mensalidades.Add(new Mensalidade
            {
                MatriculaId = matricula.Id,
                CompetenciaAno = comp.Year,
                CompetenciaMes = comp.Month,
                Valor = curso.ValorMensalidade,
                Vencimento = new DateOnly(comp.Year, comp.Month, dia),
                Status = StatusMensalidade.Pendente,
            });
            criadas++;
        }
        await _db.SaveChangesAsync();
        return (criadas, existentes);
    }

    /// Recalcula vencidas: PENDENTE com vencimento anterior a hoje vira VENCIDA (apenas na leitura, sem gravar).
    public static StatusMensalidade StatusEfetivo(Mensalidade m, DateOnly hoje)
        => m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje ? StatusMensalidade.Vencida : m.Status;
}
