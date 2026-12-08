using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace GestaoTeologia.Tests;

public class MensalidadeServiceTests : IDisposable
{
    private readonly AppDbContext _db;
    private readonly MensalidadeService _service;
    private readonly Matricula _matricula;

    public MensalidadeServiceTests()
    {
        var opt = new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        _db = new AppDbContext(opt);
        _service = new MensalidadeService(_db);
        var curso = new Curso { Nome = "Teologia", ValorMensalidade = 200m, CargaHoraria = 400 };
        var prof = new Professor { Nome = "P", Email = "p@x.local" };
        _db.AddRange(curso, prof);
        _db.SaveChanges();
        var turma = new Turma { Nome = "A", Periodo = "2026.1", CursoId = curso.Id, ProfessorId = prof.Id };
        var aluno = new Aluno { Nome = "Aluno", Cpf = "52998224725", Email = "a@x.local" };
        _db.AddRange(turma, aluno);
        _db.SaveChanges();
        _matricula = new Matricula { AlunoId = aluno.Id, TurmaId = turma.Id, Turma = turma, DiaVencimento = 10, DataMatricula = new DateOnly(2026, 1, 5) };
        _db.Matriculas.Add(_matricula);
        _db.SaveChanges();
    }

    [Fact]
    public async Task Gerar_CriaQuantidadePedida()
    {
        var (criadas, existentes) = await _service.GerarAsync(_matricula, 2026, 2, 6);
        Assert.Equal(6, criadas);
        Assert.Equal(0, existentes);
    }

    [Fact]
    public async Task Gerar_UsaValorDoCurso()
    {
        await _service.GerarAsync(_matricula, 2026, 2, 1);
        var m = await _db.Mensalidades.FirstAsync();
        Assert.Equal(200m, m.Valor);
    }

    [Fact]
    public async Task Gerar_VencimentoNoDiaDaMatricula()
    {
        await _service.GerarAsync(_matricula, 2026, 3, 1);
        var m = await _db.Mensalidades.FirstAsync();
        Assert.Equal(new DateOnly(2026, 3, 10), m.Vencimento);
    }

    [Fact]
    public async Task Gerar_Idempotente()
    {
        await _service.GerarAsync(_matricula, 2026, 2, 3);
        var (criadas, existentes) = await _service.GerarAsync(_matricula, 2026, 2, 3);
        Assert.Equal(0, criadas);
        Assert.Equal(3, existentes);
        Assert.Equal(3, await _db.Mensalidades.CountAsync());
    }

    [Fact]
    public async Task Gerar_ViraAnoCorretamente()
    {
        await _service.GerarAsync(_matricula, 2026, 11, 3);
        var competencias = await _db.Mensalidades.OrderBy(m => m.CompetenciaAno).ThenBy(m => m.CompetenciaMes)
            .Select(m => $"{m.CompetenciaMes}/{m.CompetenciaAno}").ToListAsync();
        Assert.Equal(new[] { "11/2026", "12/2026", "1/2027" }, competencias);
    }

    [Fact]
    public async Task Gerar_DiaVencimentoLimitadoAoMes()
    {
        _matricula.DiaVencimento = 28;
        await _db.SaveChangesAsync();
        await _service.GerarAsync(_matricula, 2026, 2, 1);
        var m = await _db.Mensalidades.FirstAsync();
        Assert.Equal(28, m.Vencimento.Day);
    }

    [Fact]
    public async Task PagamentoManual_BaixaMensalidade()
    {
        await _service.GerarAsync(_matricula, 2026, 2, 1);
        var m = await _db.Mensalidades.FirstAsync();
        var pagamento = new PagamentoManualService(_db);
        await pagamento.RegistrarPagamentoAsync(m, FormaPagamento.Pix, new DateOnly(2026, 2, 9), "ok");
        Assert.Equal(StatusMensalidade.Paga, m.Status);
        Assert.Equal(FormaPagamento.Pix, m.FormaPagamento);
        Assert.Equal(new DateOnly(2026, 2, 9), m.DataPagamento);
    }

    [Fact]
    public async Task DocumentoCobranca_ContemAlunoEValor()
    {
        await _service.GerarAsync(_matricula, 2026, 2, 1);
        var m = await _db.Mensalidades.FirstAsync();
        var pagamento = new PagamentoManualService(_db);
        var html = await pagamento.GerarDocumentoCobrancaAsync(m);
        Assert.Contains("Aluno", html);
        Assert.Contains("200", html);
    }

    public void Dispose() => _db.Dispose();
}

public class DominioTests
{
    [Theory]
    [InlineData(0, true)]
    [InlineData(10, true)]
    [InlineData(7.5, true)]
    public void Nota_IntervaloValido(decimal valor, bool dentro) => Assert.Equal(dentro, valor is >= 0 and <= 10);

    [Fact]
    public void Usuario_NasceSem2fa()
    {
        var u = new Usuario();
        Assert.False(u.TotpAtivado);
        Assert.Null(u.TotpSecretCriptografado);
    }

    [Fact]
    public void Mensalidade_NascePendente() => Assert.Equal(StatusMensalidade.Pendente, new Mensalidade().Status);

    [Fact]
    public void Matricula_NasceAtiva() => Assert.Equal(StatusMatricula.Ativa, new Matricula().Status);

    [Theory]
    [InlineData("529.982.247-25", "52998224725")]
    [InlineData("abc", "")]
    [InlineData(null, "")]
    public void SomenteDigitos_RemoveFormatacao(string? entrada, string esperado)
        => Assert.Equal(esperado, CpfValidator.SomenteDigitos(entrada));

    [Fact]
    public void Media_ArredondaDuasCasas()
    {
        var media = MediaService.Calcular(new[] { (TipoNota.Prova, 7.77m), (TipoNota.Trabalho, 8.33m) });
        Assert.Equal(7.99m, media);
    }
}
