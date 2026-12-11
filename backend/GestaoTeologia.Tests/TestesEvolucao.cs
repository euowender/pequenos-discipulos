using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace GestaoTeologia.Tests;

public class DevocionalTests
{
    private readonly DevocionalService _service = new();

    [Fact]
    public void MesmaSemana_MesmoVersiculo()
    {
        var segunda = new DateOnly(2026, 12, 7);
        var sexta = new DateOnly(2026, 12, 11);
        Assert.Equal(_service.DaSemana(segunda).Referencia, _service.DaSemana(sexta).Referencia);
    }

    [Fact]
    public void SemanaSeguinte_ProximoVersiculo()
    {
        var atual = _service.DaSemana(new DateOnly(2026, 12, 7));
        var proxima = _service.DaSemana(new DateOnly(2026, 12, 14));
        Assert.Equal(atual.Semana + 1, proxima.Semana);
        Assert.NotEqual(atual.Referencia, proxima.Referencia);
    }

    [Fact]
    public void Indice_SemanaIsoModulo8()
    {
        // 2026-12-07 está na semana ISO 50; 50 % 8 = 2 -> terceiro item.
        var v = _service.DaSemana(new DateOnly(2026, 12, 7));
        Assert.Equal(50, v.Semana);
        Assert.Equal(DevocionalService.Itens[2].Referencia, v.Referencia);
    }

    [Fact]
    public void Lista_Tem8ItensCompletos()
    {
        Assert.Equal(8, DevocionalService.Itens.Count);
        Assert.Equal(8, DevocionalService.Itens.Select(i => i.Referencia).Distinct().Count());
        Assert.All(DevocionalService.Itens, i =>
        {
            Assert.False(string.IsNullOrWhiteSpace(i.Texto));
            Assert.True(i.Devocional.Length > 100);
        });
    }
}

public class CsvServiceTests
{
    [Fact]
    public void Gerar_ComecaComBomUtf8()
    {
        var bytes = CsvService.Gerar(new[] { new[] { "a", "b" } });
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, bytes[..3]);
    }

    [Fact]
    public void Gerar_UsaSeparadorPontoEVirgula()
    {
        var texto = Encoding.UTF8.GetString(CsvService.Gerar(new[] { new[] { "Nome", "CPF" }, new[] { "Maria", "123" } }));
        Assert.Contains("Nome;CPF", texto);
        Assert.Contains("Maria;123", texto);
    }

    [Theory]
    [InlineData("simples", "simples")]
    [InlineData("com;separador", "\"com;separador\"")]
    [InlineData("com \"aspas\"", "\"com \"\"aspas\"\"\"")]
    [InlineData("linha1\nlinha2", "\"linha1\nlinha2\"")]
    [InlineData(null, "")]
    [InlineData("", "")]
    public void Escapar_ProtegeCamposEspeciais(string? entrada, string esperado)
        => Assert.Equal(esperado, CsvService.Escapar(entrada));
}

public class ConquistaServiceTests : IDisposable
{
    private readonly AppDbContext _db;
    private readonly ConquistaService _service = new();
    private static readonly DateOnly Hoje = new(2026, 12, 8);
    private readonly int _alunoId;
    private readonly int _disciplinaId;

    public ConquistaServiceTests()
    {
        var opt = new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        _db = new AppDbContext(opt);
        var curso = new Curso { Nome = "Teologia", ValorMensalidade = 180m };
        var prof = new Professor { Nome = "P", Email = "p@x.local" };
        _db.AddRange(curso, prof);
        _db.SaveChanges();
        var turma = new Turma { Nome = "A", Periodo = "2026.1", CursoId = curso.Id, ProfessorId = prof.Id };
        var aluno = new Aluno { Nome = "Aluno", Cpf = "52998224725", Email = "a@x.local" };
        _db.AddRange(turma, aluno);
        _db.SaveChanges();
        var disciplina = new Disciplina { Nome = "Histórias do Antigo Testamento", TurmaId = turma.Id };
        _db.Disciplinas.Add(disciplina);
        _db.SaveChanges();
        _alunoId = aluno.Id;
        _disciplinaId = disciplina.Id;
    }

    private void Nota(TipoNota tipo, decimal valor, DateOnly data)
        => _db.Notas.Add(new Nota { DisciplinaId = _disciplinaId, AlunoId = _alunoId, Tipo = tipo, Valor = valor, Data = data });

    private void Freq(DateOnly data, bool presente)
        => _db.Frequencias.Add(new Frequencia { DisciplinaId = _disciplinaId, AlunoId = _alunoId, Data = data, Presente = presente });

    private async Task<ConquistaResultado> Buscar(string codigo)
        => (await _service.CalcularAsync(_db, _alunoId, Hoje)).First(c => c.Codigo == codigo);

    [Fact]
    public async Task PrimeirosPassos_SemNotas_NaoConquistada()
    {
        var c = await Buscar("primeiros-passos");
        Assert.False(c.Conquistada);
        Assert.Equal(0, c.Progresso);
        Assert.Equal(1, c.Meta);
    }

    [Fact]
    public async Task PrimeirosPassos_ComUmaNota_Conquistada()
    {
        Nota(TipoNota.Prova, 7m, Hoje);
        await _db.SaveChangesAsync();
        var c = await Buscar("primeiros-passos");
        Assert.True(c.Conquistada);
        Assert.Equal(1, c.Progresso);
    }

    [Fact]
    public async Task Estrela_MediaAcimaDe9_Conquistada()
    {
        Nota(TipoNota.Prova, 9m, Hoje);
        Nota(TipoNota.Trabalho, 9.5m, Hoje); // 9*0.6 + 9.5*0.4 = 9.2
        await _db.SaveChangesAsync();
        var c = await Buscar("estrela-nas-notas");
        Assert.True(c.Conquistada);
        Assert.Equal(9, c.Progresso); // progresso limitado à meta
        Assert.Contains("9,2", c.Detalhe);
        Assert.Contains("Antigo Testamento", c.Detalhe);
    }

    [Fact]
    public async Task Estrela_MediaAbaixoDe9_NaoConquistada()
    {
        Nota(TipoNota.Prova, 8m, Hoje);
        await _db.SaveChangesAsync();
        var c = await Buscar("estrela-nas-notas");
        Assert.False(c.Conquistada);
        Assert.Equal(8m, c.Progresso);
    }

    [Fact]
    public async Task PresencaFiel_MesPerfeito_Conquistada()
    {
        Freq(new DateOnly(2026, 12, 1), true);
        Freq(new DateOnly(2026, 12, 2), true);
        Freq(new DateOnly(2026, 12, 5), true);
        await _db.SaveChangesAsync();
        var c = await Buscar("presenca-fiel");
        Assert.True(c.Conquistada);
        Assert.Equal(3, c.Progresso);
        Assert.Equal(3, c.Meta);
    }

    [Fact]
    public async Task PresencaFiel_ComFalta_NaoConquistada()
    {
        Freq(new DateOnly(2026, 12, 1), true);
        Freq(new DateOnly(2026, 12, 2), false);
        Freq(new DateOnly(2026, 12, 5), true);
        await _db.SaveChangesAsync();
        var c = await Buscar("presenca-fiel");
        Assert.False(c.Conquistada);
        Assert.Equal(2, c.Progresso);
        Assert.Equal(3, c.Meta);
    }

    [Fact]
    public async Task PresencaFiel_SemRegistros_Meta2()
    {
        var c = await Buscar("presenca-fiel");
        Assert.False(c.Conquistada);
        Assert.Equal(0, c.Progresso);
        Assert.Equal(2, c.Meta);
    }

    [Fact]
    public async Task PresencaFiel_UsaUltimoMesComRegistros()
    {
        Freq(new DateOnly(2026, 11, 3), true);
        Freq(new DateOnly(2026, 11, 10), true);
        await _db.SaveChangesAsync();
        var c = await Buscar("presenca-fiel");
        Assert.True(c.Conquistada);
        Assert.Contains("novembro", c.Detalhe);
    }

    [Fact]
    public async Task Crescendo_MesAtualMaior_Conquistada()
    {
        Nota(TipoNota.Prova, 6m, new DateOnly(2026, 11, 5));
        Nota(TipoNota.Trabalho, 6.5m, new DateOnly(2026, 11, 12)); // mês anterior: 6.2
        Nota(TipoNota.Prova, 9.5m, new DateOnly(2026, 12, 3));
        Nota(TipoNota.Trabalho, 10m, new DateOnly(2026, 12, 8)); // mês atual: 9.7
        await _db.SaveChangesAsync();
        var c = await Buscar("crescendo");
        Assert.True(c.Conquistada);
        Assert.Equal(9.7m, c.Progresso);
        Assert.Equal(6.2m, c.Meta);
    }

    [Fact]
    public async Task Crescendo_MesAtualMenor_NaoConquistada()
    {
        Nota(TipoNota.Prova, 9m, new DateOnly(2026, 11, 5));
        Nota(TipoNota.Prova, 7m, new DateOnly(2026, 12, 3));
        await _db.SaveChangesAsync();
        var c = await Buscar("crescendo");
        Assert.False(c.Conquistada);
        Assert.Equal(7m, c.Progresso);
        Assert.Equal(9m, c.Meta);
    }

    [Fact]
    public async Task Crescendo_SemMesAnterior_NaoConquistada()
    {
        Nota(TipoNota.Prova, 9m, new DateOnly(2026, 12, 3));
        await _db.SaveChangesAsync();
        var c = await Buscar("crescendo");
        Assert.False(c.Conquistada);
        Assert.Equal(9m, c.Progresso);
    }

    [Fact]
    public void Evolucao_AgrupaPorMesComMediaPonderada()
    {
        var notas = new[]
        {
            new Nota { Tipo = TipoNota.Prova, Valor = 6m, Data = new DateOnly(2026, 11, 5) },
            new Nota { Tipo = TipoNota.Trabalho, Valor = 6.5m, Data = new DateOnly(2026, 11, 12) },
            new Nota { Tipo = TipoNota.Prova, Valor = 9.5m, Data = new DateOnly(2026, 12, 3) },
            new Nota { Tipo = TipoNota.Trabalho, Valor = 10m, Data = new DateOnly(2026, 12, 8) },
        };
        var pontos = EvolucaoService.Agrupar(notas);
        Assert.Equal(2, pontos.Count);
        Assert.Equal(new PontoEvolucao(2026, 11, 6.2m), pontos[0]); // 6*0.6 + 6.5*0.4
        Assert.Equal(new PontoEvolucao(2026, 12, 9.7m), pontos[1]); // 9.5*0.6 + 10*0.4
    }

    public void Dispose() => _db.Dispose();
}

public class MigrationsTests
{
    private static AppDbContext CriarContexto(string arquivo)
    {
        var opt = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite($"Data Source={arquivo}").Options;
        return new AppDbContext(opt);
    }

    private static string ArquivoTemp()
        => Path.Combine(Path.GetTempPath(), $"gestao-teologia-test-{Guid.NewGuid():N}.db");

    [Fact]
    public async Task BancoNovo_MigrationsCriamTodasAsTabelas()
    {
        var arquivo = ArquivoTemp();
        try
        {
            await using var db = CriarContexto(arquivo);
            await BancoSetup.InicializarAsync(db);
            var aplicadas = (await db.Database.GetAppliedMigrationsAsync()).ToList();
            Assert.Equal(6, aplicadas.Count);
            Assert.EndsWith("_Inicial", aplicadas[0]);
            Assert.EndsWith("_AvisosEventosMateriais", aplicadas[1]);
            Assert.EndsWith("_CodigosRecuperacao2fa", aplicadas[2]);
            Assert.EndsWith("_LembretesCobranca", aplicadas[3]);
            Assert.EndsWith("_AuditoriaAcessos", aplicadas[4]);
            Assert.EndsWith("_VersaoTokenUsuario", aplicadas[5]);
            Assert.Equal(0, await db.Avisos.CountAsync());
            Assert.Equal(0, await db.Eventos.CountAsync());
            Assert.Equal(0, await db.Materiais.CountAsync());
            Assert.Equal(0, await db.CodigosRecuperacao2fa.CountAsync());
            Assert.Equal(0, await db.LembretesCobranca.CountAsync());
            Assert.Equal(0, await db.RegistrosAcesso.CountAsync());
        }
        finally { File.Delete(arquivo); }
    }

    [Fact]
    public async Task BancoLegadoEnsureCreated_BaselineAplicaNovaMigration()
    {
        var arquivo = ArquivoTemp();
        try
        {
            // Simula o banco antigo: só o modelo da migration Inicial, sem histórico.
            await using (var legado = CriarContexto(arquivo))
            {
                var inicial = legado.Database.GetMigrations().First(m => m.EndsWith("_Inicial"));
                await legado.GetService<IMigrator>().MigrateAsync(inicial);
                await legado.Database.ExecuteSqlRawAsync("DROP TABLE \"__EFMigrationsHistory\"");
                // Inserção por SQL cru só com as colunas da migration Inicial:
                // o modelo atual já tem TokenVersao, que o banco legado não tem.
                await legado.Database.ExecuteSqlRawAsync(
                    "INSERT INTO \"Usuarios\" (\"Nome\", \"Email\", \"SenhaHash\", \"Papel\", \"TotpAtivado\", \"CriadoEm\") VALUES ('Secretaria Legada', 'legado@teologia.local', 'hash', 0, 0, '2026-01-01 00:00:00')");
            }

            await using var db = CriarContexto(arquivo);
            await BancoSetup.InicializarAsync(db);
            var aplicadas = (await db.Database.GetAppliedMigrationsAsync()).ToList();
            Assert.Equal(6, aplicadas.Count);
            Assert.Equal(1, await db.Usuarios.CountAsync()); // dado antigo preservado
            Assert.Equal(0, (await db.Usuarios.FirstAsync()).TokenVersao); // coluna nova nasce zerada
            Assert.Equal(0, await db.Avisos.CountAsync());   // tabelas novas criadas
            Assert.Equal(0, await db.CodigosRecuperacao2fa.CountAsync());
            Assert.Equal(0, await db.LembretesCobranca.CountAsync());
            Assert.Equal(0, await db.RegistrosAcesso.CountAsync());
        }
        finally { File.Delete(arquivo); }
    }

    // Regressão: as migrations já foram geradas com o provider SQLite e criavam
    // colunas TEXT no PostgreSQL de produção. O script Npgsql precisa nascer
    // com os tipos certos (timestamptz, date, numeric, boolean, identity).
    [Fact]
    public void ScriptNpgsql_UsaTiposDoPostgreSQL()
    {
        var opt = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql("Host=localhost;Database=teste;Username=teste;Password=teste").Options;
        using var db = new AppDbContext(opt);
        var script = db.GetService<IMigrator>().GenerateScript();

        Assert.Contains("\"CriadoEm\" timestamp with time zone", script);
        Assert.Contains("\"Data\" date", script);
        Assert.Contains("\"DataNascimento\" date", script);
        Assert.Contains("\"ValorMensalidade\" numeric(10,2)", script);
        Assert.Contains("\"TotpAtivado\" boolean", script);
        Assert.Contains("GENERATED BY DEFAULT AS IDENTITY", script);
        Assert.DoesNotContain("\"CriadoEm\" text", script);
        Assert.DoesNotContain("\"Data\" text", script);
    }

    [Fact]
    public void ScriptSqlite_ContinuaComTiposDoSqlite()
    {
        var arquivo = ArquivoTemp();
        try
        {
            using var db = CriarContexto(arquivo);
            var script = db.GetService<IMigrator>().GenerateScript();

            Assert.Contains("\"CriadoEm\" TEXT", script);
            Assert.Contains("\"Data\" TEXT", script);
            Assert.Contains("AUTOINCREMENT", script);
            Assert.DoesNotContain("timestamp with time zone", script);
            Assert.DoesNotContain("GENERATED BY DEFAULT AS IDENTITY", script);
        }
        finally { File.Delete(arquivo); }
    }
}

[Collection("Integracao")]
public class TestesEvolucaoIntegracao : IClassFixture<FabricaApi>, IAsyncLifetime
{
    private readonly FabricaApi _fabrica;
    private readonly HttpClient _http;
    private readonly TotpService _totp = new();
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> Segredos = new();

    public TestesEvolucaoIntegracao(FabricaApi fabrica) { _fabrica = fabrica; _http = fabrica.CreateClient(); }
    public async Task InitializeAsync() => await _fabrica.SemearAsync();
    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<(HttpStatusCode Status, string Corpo)> Enviar(HttpMethod metodo, string url, object? corpo = null, string? token = null)
    {
        var req = new HttpRequestMessage(metodo, url);
        if (corpo is not null) req.Content = JsonContent.Create(corpo);
        if (token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var resp = await _http.SendAsync(req);
        return (resp.StatusCode, await resp.Content.ReadAsStringAsync());
    }

    private async Task<JsonElement> Ok(HttpMethod metodo, string url, object? corpo = null, string? token = null)
    {
        var (status, texto) = await Enviar(metodo, url, corpo, token);
        Assert.True((int)status < 300, $"{url} -> {status}: {texto}");
        return JsonDocument.Parse(texto).RootElement;
    }

    private async Task<string> LoginDireto(string email, string senha)
    {
        var login = await Ok(HttpMethod.Post, "/api/auth/login", new { email, senha });
        return login.GetProperty("token").GetString()!;
    }

    private async Task<string> LoginAdmin()
    {
        var login = await Ok(HttpMethod.Post, "/api/auth/login", new { email = "admin@teologia.local", senha = "admin123" });
        var desafio = login.GetProperty("desafioToken").GetString()!;
        if (login.TryGetProperty("requerConfigurar2fa", out _))
        {
            var config = await Ok(HttpMethod.Post, "/api/auth/2fa/configurar", new { desafioToken = desafio, codigo = "000000" });
            var segredo = config.GetProperty("segredoManual").GetString()!;
            Segredos["admin"] = segredo;
            var ativado = await Ok(HttpMethod.Post, "/api/auth/2fa/ativar", new { desafioToken = desafio, codigo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow) });
            return ativado.GetProperty("token").GetString()!;
        }
        var verificado = await Ok(HttpMethod.Post, "/api/auth/2fa/verificar", new { desafioToken = desafio, codigo = _totp.GerarCodigo(Segredos["admin"], DateTimeOffset.UtcNow) });
        return verificado.GetProperty("token").GetString()!;
    }

    private async Task<int> TurmaId(string token, string trechoNome)
    {
        var turmas = await Ok(HttpMethod.Get, "/api/turmas", null, token);
        return turmas.EnumerateArray().First(t => t.GetProperty("nome").GetString()!.Contains(trechoNome)).GetProperty("id").GetInt32();
    }

    private static string GerarCpfValido()
    {
        var base9 = Guid.NewGuid().ToString("N").Where(char.IsDigit).Take(9).ToArray();
        while (base9.Length < 9) base9 = base9.Concat("7").ToArray();
        var d = base9.Select(c => c - '0').ToList();
        int Digito(int pos) { var soma = 0; for (var i = 0; i < pos; i++) soma += d[i] * (pos + 1 - i); var r = soma % 11; return r < 2 ? 0 : 11 - r; }
        d.Add(Digito(9)); d.Add(Digito(10));
        return string.Concat(d);
    }

    [Fact]
    public async Task Aluno_LoginDireto_SemDesafio2fa()
    {
        var login = await Ok(HttpMethod.Post, "/api/auth/login", new { email = "maria@teologia.local", senha = "aluno123" });
        Assert.Equal("Aluno", login.GetProperty("papel").GetString());
        Assert.False(login.TryGetProperty("desafioToken", out _));
        Assert.False(login.TryGetProperty("requer2fa", out _));
        var eu = await Ok(HttpMethod.Get, "/api/auth/eu", null, login.GetProperty("token").GetString()!);
        Assert.False(eu.GetProperty("totpAtivado").GetBoolean());
    }

    [Fact]
    public async Task Professor_LoginDireto_SemDesafio2fa()
    {
        var login = await Ok(HttpMethod.Post, "/api/auth/login", new { email = "professor@teologia.local", senha = "prof123" });
        Assert.Equal("Professor", login.GetProperty("papel").GetString());
        Assert.False(login.TryGetProperty("desafioToken", out _));
    }

    [Fact]
    public async Task Admin_Sem2fa_PedeConfigurar_Com2fa_PedeCodigo()
    {
        var email = $"adm-{Guid.NewGuid():N}@teologia.local";
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Usuarios.Add(new Usuario { Nome = "Secretaria Nova", Email = email, SenhaHash = BCrypt.Net.BCrypt.HashPassword("admin123"), Papel = Papel.Admin });
            await db.SaveChangesAsync();
        }
        var login1 = await Ok(HttpMethod.Post, "/api/auth/login", new { email, senha = "admin123" });
        Assert.True(login1.GetProperty("requerConfigurar2fa").GetBoolean());
        var desafio = login1.GetProperty("desafioToken").GetString()!;
        var config = await Ok(HttpMethod.Post, "/api/auth/2fa/configurar", new { desafioToken = desafio, codigo = "000000" });
        var segredo = config.GetProperty("segredoManual").GetString()!;
        await Ok(HttpMethod.Post, "/api/auth/2fa/ativar", new { desafioToken = desafio, codigo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow) });
        var login2 = await Ok(HttpMethod.Post, "/api/auth/login", new { email, senha = "admin123" });
        Assert.True(login2.GetProperty("requer2fa").GetBoolean());
    }

    [Fact]
    public async Task Endpoints2fa_NaoAdmin_403()
    {
        string desafio;
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var jwt = scope.ServiceProvider.GetRequiredService<JwtService>();
            var maria = await db.Usuarios.FirstAsync(u => u.Email == "maria@teologia.local");
            desafio = jwt.GerarTokenDesafio2fa(maria);
        }
        foreach (var rota in new[] { "/api/auth/2fa/configurar", "/api/auth/2fa/ativar", "/api/auth/2fa/verificar" })
        {
            var (status, corpo) = await Enviar(HttpMethod.Post, rota, new { desafioToken = desafio, codigo = "123456" });
            Assert.Equal(HttpStatusCode.Forbidden, status);
            Assert.Contains("apenas para contas da secretaria", corpo);
        }
    }

    [Fact]
    public async Task Mural_AlunoVeGeralESuaTurma_NaoVeOutraTurma()
    {
        var admin = await LoginAdmin();
        var turmaB = await TurmaId(admin, "Turma B");
        var avisoB = await Ok(HttpMethod.Post, "/api/avisos", new { titulo = "Aviso só da Turma B", texto = "segredo da B", turmaId = turmaB }, admin);

        var maria = await LoginDireto("maria@teologia.local", "aluno123");
        var avisos = await Ok(HttpMethod.Get, "/api/avisos", null, maria);
        var titulos = avisos.EnumerateArray().Select(a => a.GetProperty("titulo").GetString()).ToList();
        Assert.Contains("Bem-vindos ao novo período!", titulos);
        Assert.Contains("Versículo para memorizar em família", titulos);
        Assert.DoesNotContain(avisoB.GetProperty("id").GetInt32(), avisos.EnumerateArray().Select(a => a.GetProperty("id").GetInt32()));
        var geral = avisos.EnumerateArray().First(a => a.GetProperty("titulo").GetString()!.StartsWith("Bem-vindos"));
        Assert.Equal("Admin", geral.GetProperty("autorPapel").GetString());
        Assert.Equal(JsonValueKind.Null, geral.GetProperty("turmaId").ValueKind);
    }

    [Fact]
    public async Task Mural_Professor_PublicaNaSuaTurma_ProibidoEmAlheia()
    {
        var admin = await LoginAdmin();
        var prof = await LoginDireto("professor@teologia.local", "prof123");
        var turmaA = await TurmaId(admin, "Turma A");

        var criado = await Ok(HttpMethod.Post, "/api/avisos", new { titulo = "Recado da Turma A", texto = "Tragam a Bíblia!", turmaId = turmaA }, prof);
        Assert.Equal("Professor", criado.GetProperty("autorPapel").GetString());

        // turma de outro professor
        var email2 = $"prof2-{Guid.NewGuid():N}@teologia.local";
        var prof2 = await Ok(HttpMethod.Post, "/api/professores", new { nome = "Outro", email = email2, senha = "prof1234" }, admin);
        var cursos = await Ok(HttpMethod.Get, "/api/cursos", null, admin);
        var turmaAlheia = await Ok(HttpMethod.Post, "/api/turmas",
            new { nome = "Turma alheia mural", periodo = "2026.1", cursoId = cursos.EnumerateArray().First().GetProperty("id").GetInt32(), professorId = prof2.GetProperty("id").GetInt32() }, admin);
        var (statusAlheia, _) = await Enviar(HttpMethod.Post, "/api/avisos",
            new { titulo = "Invasão", texto = "x", turmaId = turmaAlheia.GetProperty("id").GetInt32() }, prof);
        Assert.Equal(HttpStatusCode.Forbidden, statusAlheia);

        var (statusGeral, _) = await Enviar(HttpMethod.Post, "/api/avisos", new { titulo = "Geral do professor", texto = "x" }, prof);
        Assert.Equal(HttpStatusCode.Forbidden, statusGeral);

        var (statusInexistente, _) = await Enviar(HttpMethod.Post, "/api/avisos", new { titulo = "Sem turma", texto = "x", turmaId = 999999 }, prof);
        Assert.Equal(HttpStatusCode.BadRequest, statusInexistente);
    }

    [Fact]
    public async Task Mural_ProfessorApagaProprio_NaoApagaDaSecretaria()
    {
        var prof = await LoginDireto("professor@teologia.local", "prof123");
        var avisos = await Ok(HttpMethod.Get, "/api/avisos", null, prof);
        var daSecretaria = avisos.EnumerateArray().First(a => a.GetProperty("autorPapel").GetString() == "Admin");
        var (status, _) = await Enviar(HttpMethod.Delete, $"/api/avisos/{daSecretaria.GetProperty("id").GetInt32()}", null, prof);
        Assert.Equal(HttpStatusCode.Forbidden, status);

        var admin = await LoginAdmin();
        var turmaA = await TurmaId(admin, "Turma A");
        var meu = await Ok(HttpMethod.Post, "/api/avisos", new { titulo = "Apagar depois", texto = "x", turmaId = turmaA }, prof);
        var (statusApagar, _) = await Enviar(HttpMethod.Delete, $"/api/avisos/{meu.GetProperty("id").GetInt32()}", null, prof);
        Assert.Equal(HttpStatusCode.NoContent, statusApagar);

        // admin apaga aviso do professor
        var doProf = await Ok(HttpMethod.Post, "/api/avisos", new { titulo = "Admin apaga", texto = "x", turmaId = turmaA }, prof);
        var (statusAdmin, _) = await Enviar(HttpMethod.Delete, $"/api/avisos/{doProf.GetProperty("id").GetInt32()}", null, admin);
        Assert.Equal(HttpStatusCode.NoContent, statusAdmin);
    }

    [Fact]
    public async Task Eventos_AlunoVeGeralESuaTurma_ProfessorNaoCria()
    {
        var admin = await LoginAdmin();
        var turmaB = await TurmaId(admin, "Turma B");
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var eventoB = await Ok(HttpMethod.Post, "/api/eventos",
            new { titulo = "Evento só da B", descricao = "x", data = hoje.AddDays(3).ToString("yyyy-MM-dd"), hora = "10:00", local = "Sala 3", tipo = "AulaEspecial", turmaId = turmaB }, admin);

        var maria = await LoginDireto("maria@teologia.local", "aluno123");
        var eventos = await Ok(HttpMethod.Get, "/api/eventos", null, maria);
        var titulos = eventos.EnumerateArray().Select(e => e.GetProperty("titulo").GetString()).ToList();
        Assert.Contains("Cultinho das crianças", titulos);
        Assert.Contains("Reunião de pais da Turma A", titulos);
        Assert.Contains("Apresentação das crianças", titulos);
        Assert.DoesNotContain(eventoB.GetProperty("id").GetInt32(), eventos.EnumerateArray().Select(e => e.GetProperty("id").GetInt32()));

        var prof = await LoginDireto("professor@teologia.local", "prof123");
        var (statusProf, _) = await Enviar(HttpMethod.Post, "/api/eventos",
            new { titulo = "Do professor", descricao = "x", data = hoje.AddDays(2).ToString("yyyy-MM-dd"), hora = "", local = "", tipo = "Outro" }, prof);
        Assert.Equal(HttpStatusCode.Forbidden, statusProf);

        // admin edita e apaga
        var editado = await Ok(HttpMethod.Put, $"/api/eventos/{eventoB.GetProperty("id").GetInt32()}",
            new { titulo = "Evento da B editado", descricao = "y", data = hoje.AddDays(4).ToString("yyyy-MM-dd"), hora = "11:00", local = "Sala 4", tipo = "Cultinho", turmaId = turmaB }, admin);
        Assert.Equal("Evento da B editado", editado.GetProperty("titulo").GetString());
        var (statusApagar, _) = await Enviar(HttpMethod.Delete, $"/api/eventos/{eventoB.GetProperty("id").GetInt32()}", null, admin);
        Assert.Equal(HttpStatusCode.NoContent, statusApagar);
    }

    [Fact]
    public async Task Eventos_FiltroDeAte()
    {
        var maria = await LoginDireto("maria@teologia.local", "aluno123");
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var eventos = await Ok(HttpMethod.Get, $"/api/eventos?de={hoje:yyyy-MM-dd}&ate={hoje.AddDays(6):yyyy-MM-dd}", null, maria);
        var titulos = eventos.EnumerateArray().Select(e => e.GetProperty("titulo").GetString()).ToList();
        Assert.Contains("Cultinho das crianças", titulos);          // +5 dias
        Assert.DoesNotContain("Reunião de pais da Turma A", titulos); // +12 dias
    }

    [Fact]
    public async Task Materiais_AlunoLista_AdminCadastra_AlunoNaoCadastra()
    {
        var maria = await LoginDireto("maria@teologia.local", "aluno123");
        var materiais = await Ok(HttpMethod.Get, "/api/materiais", null, maria);
        var urls = materiais.EnumerateArray().Select(m => m.GetProperty("url").GetString()).ToList();
        Assert.Contains("/materiais/colorir-arca-de-noe.pdf", urls);
        Assert.Contains("/materiais/ligue-os-animais.pdf", urls);
        Assert.Contains("/materiais/versiculo-para-memorizar.pdf", urls);

        var admin = await LoginAdmin();
        var turmaB = await TurmaId(admin, "Turma B");
        var novo = await Ok(HttpMethod.Post, "/api/materiais",
            new { titulo = "Material da B", descricao = "x", tipo = "Pdf", url = "/materiais/colorir-arca-de-noe.pdf", turmaId = turmaB }, admin);
        var depois = await Ok(HttpMethod.Get, "/api/materiais", null, maria);
        Assert.DoesNotContain(novo.GetProperty("id").GetInt32(), depois.EnumerateArray().Select(m => m.GetProperty("id").GetInt32()));

        var (statusAluno, _) = await Enviar(HttpMethod.Post, "/api/materiais",
            new { titulo = "Do aluno", descricao = "x", tipo = "Pdf", url = "/x.pdf" }, maria);
        Assert.Equal(HttpStatusCode.Forbidden, statusAluno);

        var editado = await Ok(HttpMethod.Put, $"/api/materiais/{novo.GetProperty("id").GetInt32()}",
            new { titulo = "Material da B editado", descricao = "y", tipo = "Link", url = "/materiais/ligue-os-animais.pdf", turmaId = turmaB }, admin);
        Assert.Equal("Link", editado.GetProperty("tipo").GetString());
        var (statusApagar, _) = await Enviar(HttpMethod.Delete, $"/api/materiais/{novo.GetProperty("id").GetInt32()}", null, admin);
        Assert.Equal(HttpStatusCode.NoContent, statusApagar);
    }

    [Fact]
    public async Task AlunoInicio_VersiculoConquistasEEvolucao()
    {
        var maria = await LoginDireto("maria@teologia.local", "aluno123");
        var inicio = await Ok(HttpMethod.Get, "/api/aluno/inicio", null, maria);

        var versiculo = inicio.GetProperty("versiculoSemana");
        Assert.False(string.IsNullOrWhiteSpace(versiculo.GetProperty("referencia").GetString()));
        Assert.True(versiculo.GetProperty("semana").GetInt32() >= 1);

        var conquistas = inicio.GetProperty("conquistas").EnumerateArray().ToList();
        Assert.Equal(4, conquistas.Count);
        Assert.True(conquistas.First(c => c.GetProperty("codigo").GetString() == "primeiros-passos").GetProperty("conquistada").GetBoolean());
        Assert.True(conquistas.First(c => c.GetProperty("codigo").GetString() == "presenca-fiel").GetProperty("conquistada").GetBoolean());
        Assert.True(conquistas.First(c => c.GetProperty("codigo").GetString() == "crescendo").GetProperty("conquistada").GetBoolean());

        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var at = inicio.GetProperty("evolucao").EnumerateArray().First(d => d.GetProperty("disciplina").GetString()!.Contains("Antigo Testamento"));
        var pontos = at.GetProperty("pontos").EnumerateArray().ToList();
        Assert.Equal(2, pontos.Count);
        Assert.Equal(6.2m, pontos[0].GetProperty("media").GetDecimal());
        Assert.Equal(hoje.AddMonths(-1).Month, pontos[0].GetProperty("mes").GetInt32());
        Assert.Equal(9.7m, pontos[1].GetProperty("media").GetDecimal());
        Assert.Equal(hoje.Month, pontos[1].GetProperty("mes").GetInt32());

        Assert.True(inicio.GetProperty("proximosEventos").GetArrayLength() is >= 1 and <= 3);
        Assert.True(inicio.GetProperty("avisosRecentes").GetArrayLength() is >= 1 and <= 3);
    }

    private async Task<(int DisciplinaId, int AlunoMatriculadoId)> CriarTurmaComDisciplinaEAluno(string admin, string sufixo)
    {
        var cursos = await Ok(HttpMethod.Get, "/api/cursos", null, admin);
        var profs = await Ok(HttpMethod.Get, "/api/professores", null, admin);
        var turma = await Ok(HttpMethod.Post, "/api/turmas",
            new { nome = $"Turma {sufixo}", periodo = "2026.1", cursoId = cursos.EnumerateArray().First().GetProperty("id").GetInt32(), professorId = profs.EnumerateArray().First().GetProperty("id").GetInt32() }, admin);
        var disciplina = await Ok(HttpMethod.Post, "/api/disciplinas", new { nome = $"Disciplina {sufixo}", turmaId = turma.GetProperty("id").GetInt32() }, admin);
        var aluno = await Ok(HttpMethod.Post, "/api/alunos",
            new { nome = $"Aluno {sufixo}", cpf = GerarCpfValido(), email = $"{sufixo}-{Guid.NewGuid():N}@teologia.local", telefone = "1", dataNascimento = "2015-01-01" }, admin);
        await Ok(HttpMethod.Post, "/api/matriculas", new { alunoId = aluno.GetProperty("id").GetInt32(), turmaId = turma.GetProperty("id").GetInt32(), diaVencimento = 10 }, admin);
        return (disciplina.GetProperty("id").GetInt32(), aluno.GetProperty("id").GetInt32());
    }

    [Fact]
    public async Task NotasLote_SalvaValidas_ReportaInvalidas()
    {
        var admin = await LoginAdmin();
        var (disciplinaId, alunoId) = await CriarTurmaComDisciplinaEAluno(admin, "lote");
        var semMatricula = await Ok(HttpMethod.Post, "/api/alunos",
            new { nome = "Sem Matrícula", cpf = GerarCpfValido(), email = $"sem-{Guid.NewGuid():N}@teologia.local", telefone = "1", dataNascimento = "2015-01-01" }, admin);

        var resultado = await Ok(HttpMethod.Post, "/api/notas/lote", new
        {
            disciplinaId, tipo = "Prova", data = "2026-12-01",
            itens = new[]
            {
                new { alunoId, valor = 8.5m },
                new { alunoId = semMatricula.GetProperty("id").GetInt32(), valor = 7m },
                new { alunoId, valor = 11m },
            },
        }, admin);
        Assert.Equal(1, resultado.GetProperty("lancadas").GetInt32());
        var erros = resultado.GetProperty("erros").EnumerateArray().ToList();
        Assert.Equal(2, erros.Count);
        Assert.Contains(erros, e => e.GetProperty("erro").GetString()!.Contains("não está matriculado"));
        Assert.Contains(erros, e => e.GetProperty("erro").GetString()!.Contains("entre 0 e 10"));

        var notas = await Ok(HttpMethod.Get, $"/api/notas?disciplinaId={disciplinaId}", null, admin);
        Assert.Equal(1, notas.GetArrayLength());
    }

    [Fact]
    public async Task NotasLote_DisciplinaAlheia_403()
    {
        var admin = await LoginAdmin();
        var (disciplinaId, alunoId) = await CriarTurmaComDisciplinaEAluno(admin, "lote403");
        var email2 = $"prof3-{Guid.NewGuid():N}@teologia.local";
        await Ok(HttpMethod.Post, "/api/professores", new { nome = "Prof Alheio", email = email2, senha = "prof1234" }, admin);
        var profAlheio = await LoginDireto(email2, "prof1234");
        var (status, _) = await Enviar(HttpMethod.Post, "/api/notas/lote", new
        {
            disciplinaId, tipo = "Prova", data = "2026-12-01",
            itens = new[] { new { alunoId, valor = 8m } },
        }, profAlheio);
        Assert.Equal(HttpStatusCode.Forbidden, status);
    }

    [Fact]
    public async Task FrequenciasGet_PreencheChamadaExistente()
    {
        var admin = await LoginAdmin();
        var (disciplinaId, alunoId) = await CriarTurmaComDisciplinaEAluno(admin, "freq");
        await Ok(HttpMethod.Post, "/api/frequencias", new
        {
            disciplinaId, data = "2026-12-02",
            itens = new[] { new { alunoId, presente = false } },
        }, admin);
        var registros = await Ok(HttpMethod.Get, $"/api/frequencias?disciplinaId={disciplinaId}&data=2026-12-02", null, admin);
        Assert.Equal(1, registros.GetArrayLength());
        Assert.Equal(alunoId, registros[0].GetProperty("alunoId").GetInt32());
        Assert.False(registros[0].GetProperty("presente").GetBoolean());
    }

    [Fact]
    public async Task ResumoTurma_MediasEAtencao()
    {
        var admin = await LoginAdmin();
        var cursos = await Ok(HttpMethod.Get, "/api/cursos", null, admin);
        var profs = await Ok(HttpMethod.Get, "/api/professores", null, admin);
        var turma = await Ok(HttpMethod.Post, "/api/turmas",
            new { nome = "Turma resumo", periodo = "2026.1", cursoId = cursos.EnumerateArray().First().GetProperty("id").GetInt32(), professorId = profs.EnumerateArray().First().GetProperty("id").GetInt32() }, admin);
        var turmaId = turma.GetProperty("id").GetInt32();
        var disciplina = await Ok(HttpMethod.Post, "/api/disciplinas", new { nome = "Disciplina resumo", turmaId }, admin);
        var disciplinaId = disciplina.GetProperty("id").GetInt32();

        async Task<int> NovoAluno(string nome)
        {
            var aluno = await Ok(HttpMethod.Post, "/api/alunos",
                new { nome, cpf = GerarCpfValido(), email = $"{Guid.NewGuid():N}@teologia.local", telefone = "1", dataNascimento = "2015-01-01" }, admin);
            var id = aluno.GetProperty("id").GetInt32();
            await Ok(HttpMethod.Post, "/api/matriculas", new { alunoId = id, turmaId, diaVencimento = 10 }, admin);
            return id;
        }
        var bom = await NovoAluno("Aluno Bom");
        var atencaoAluno = await NovoAluno("Aluno Atenção");

        await Ok(HttpMethod.Post, "/api/notas", new { disciplinaId, alunoId = bom, tipo = "Prova", valor = 9m, data = "2026-12-01" }, admin);
        await Ok(HttpMethod.Post, "/api/notas", new { disciplinaId, alunoId = atencaoAluno, tipo = "Prova", valor = 5m, data = "2026-12-01" }, admin);
        await Ok(HttpMethod.Post, "/api/frequencias", new
        {
            disciplinaId, data = "2026-12-01",
            itens = new[] { new { alunoId = bom, presente = true }, new { alunoId = atencaoAluno, presente = true } },
        }, admin);
        await Ok(HttpMethod.Post, "/api/frequencias", new
        {
            disciplinaId, data = "2026-12-02",
            itens = new[] { new { alunoId = bom, presente = true }, new { alunoId = atencaoAluno, presente = false } },
        }, admin);

        var resumo = await Ok(HttpMethod.Get, $"/api/turmas/{turmaId}/resumo", null, admin);
        Assert.Equal(2, resumo.GetProperty("totalAlunos").GetInt32());
        Assert.Equal(7m, resumo.GetProperty("mediaGeral").GetDecimal());      // (9+5)/2
        Assert.Equal(75m, resumo.GetProperty("frequenciaMedia").GetDecimal()); // 3 presenças de 4
        var atencao = resumo.GetProperty("atencao").EnumerateArray().ToList();
        Assert.Single(atencao);
        Assert.Equal(atencaoAluno, atencao[0].GetProperty("alunoId").GetInt32());
        Assert.Equal(5m, atencao[0].GetProperty("media").GetDecimal());
        Assert.Equal(50m, atencao[0].GetProperty("faltasPercentual").GetDecimal());
        Assert.Contains("Média 5,0", atencao[0].GetProperty("motivo").GetString());
        Assert.Contains("Faltas em 50,0%", atencao[0].GetProperty("motivo").GetString());

        // professor de outra turma não vê o resumo
        var email2 = $"prof4-{Guid.NewGuid():N}@teologia.local";
        await Ok(HttpMethod.Post, "/api/professores", new { nome = "Prof Resumo Alheio", email = email2, senha = "prof1234" }, admin);
        var profAlheio = await LoginDireto(email2, "prof1234");
        var (status, _) = await Enviar(HttpMethod.Get, $"/api/turmas/{turmaId}/resumo", null, profAlheio);
        Assert.Equal(HttpStatusCode.Forbidden, status);
    }

    [Fact]
    public async Task DashboardGraficos_SomasPorMesConferem()
    {
        var admin = await LoginAdmin();
        var graficos = await Ok(HttpMethod.Get, "/api/dashboard/graficos", null, admin);
        var meses = graficos.GetProperty("meses").EnumerateArray().ToList();
        Assert.Equal(6, meses.Count);

        // Confere contra a lista de mensalidades (fonte independente do endpoint de gráficos).
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var mensalidades = await Ok(HttpMethod.Get, "/api/mensalidades?tamanho=100", null, admin);
        var itens = mensalidades.GetProperty("itens").EnumerateArray().ToList();
        foreach (var mes in meses)
        {
            var ano = mes.GetProperty("ano").GetInt32();
            var m = mes.GetProperty("mes").GetInt32();
            var recebidoEsperado = itens
                .Where(i => i.GetProperty("status").GetString() == "Paga" &&
                    i.GetProperty("dataPagamento").ValueKind != JsonValueKind.Null &&
                    DateOnly.Parse(i.GetProperty("dataPagamento").GetString()!).Year == ano &&
                    DateOnly.Parse(i.GetProperty("dataPagamento").GetString()!).Month == m)
                .Sum(i => i.GetProperty("valor").GetDecimal());
            var aReceberEsperado = itens
                .Where(i => i.GetProperty("competenciaAno").GetInt32() == ano && i.GetProperty("competenciaMes").GetInt32() == m &&
                    i.GetProperty("status").GetString() is "Pendente" or "Vencida")
                .Sum(i => i.GetProperty("valor").GetDecimal());
            Assert.Equal(recebidoEsperado, mes.GetProperty("recebido").GetDecimal());
            Assert.Equal(aReceberEsperado, mes.GetProperty("aReceber").GetDecimal());
        }

        var vencidasEsperadas = itens.Count(i => i.GetProperty("status").GetString() == "Vencida");
        Assert.Equal(vencidasEsperadas, graficos.GetProperty("inadimplencia").GetProperty("quantidade").GetInt32());
        var turmaA = graficos.GetProperty("alunosPorTurma").EnumerateArray().First(t => t.GetProperty("turmaNome").GetString()!.Contains("Turma A"));
        Assert.True(turmaA.GetProperty("alunos").GetInt32() >= 3);
    }

    [Fact]
    public async Task ExportacoesCsv_BomSeparadorECabecalhos()
    {
        var admin = await LoginAdmin();

        var req = new HttpRequestMessage(HttpMethod.Get, "/api/exportacoes/alunos.csv");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", admin);
        var resp = await _http.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        Assert.StartsWith("text/csv", resp.Content.Headers.ContentType!.MediaType);
        Assert.Contains("alunos.csv", resp.Content.Headers.ContentDisposition!.ToString());
        var bytes = await resp.Content.ReadAsByteArrayAsync();
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, bytes[..3]);
        var texto = Encoding.UTF8.GetString(bytes);
        Assert.Contains("Nome;CPF;E-mail;Telefone;Nascimento", texto);
        Assert.Contains("Maria Clara Santos;52998224725", texto);
        Assert.Contains("12/05/2004", texto);

        var (_, mensalidades) = await Enviar(HttpMethod.Get, "/api/exportacoes/mensalidades.csv", null, admin);
        Assert.Contains("Aluno;Turma;Competência;Valor;Vencimento;Status;DataPagamento;FormaPagamento", mensalidades);
        Assert.Contains("180,00", mensalidades);
        Assert.Contains(";Paga;", mensalidades);

        var (_, notas) = await Enviar(HttpMethod.Get, "/api/exportacoes/notas.csv", null, admin);
        Assert.Contains("Aluno;Disciplina;Turma;Tipo;Valor;Data", notas);
        Assert.Contains("9,50", notas);

        var maria = await LoginDireto("maria@teologia.local", "aluno123");
        var (statusAluno, _) = await Enviar(HttpMethod.Get, "/api/exportacoes/alunos.csv", null, maria);
        Assert.Equal(HttpStatusCode.Forbidden, statusAluno);
    }
}
