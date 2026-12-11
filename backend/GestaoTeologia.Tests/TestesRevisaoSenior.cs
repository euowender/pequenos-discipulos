using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace GestaoTeologia.Tests;

/// Testes da revisão sênior de 2026-12-11: chamada só para matriculados,
/// pagamento sem data futura, inadimplência acionável, resumo da família,
/// códigos de recuperação do 2FA, limite de tentativas de login e
/// documento de cobrança seguro e com situação real.
[Collection("Integracao")]
public class TestesRevisaoSenior : IClassFixture<FabricaApi>, IAsyncLifetime
{
    private readonly FabricaApi _fabrica;
    private readonly HttpClient _http;
    private readonly TotpService _totp = new();

    public TestesRevisaoSenior(FabricaApi fabrica)
    {
        _fabrica = fabrica;
        _http = fabrica.CreateClient();
    }

    public async Task InitializeAsync() => await _fabrica.SemearAsync();
    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<JsonElement> PostJson(string url, object corpo, string? token = null)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(corpo) };
        if (token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var resp = await _http.SendAsync(req);
        var texto = await resp.Content.ReadAsStringAsync();
        Assert.True(resp.IsSuccessStatusCode, $"{url} -> {resp.StatusCode}: {texto}");
        return JsonDocument.Parse(texto).RootElement;
    }

    private async Task<(HttpStatusCode Status, string Corpo)> PostBruto(string url, object corpo, string? token = null)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(corpo) };
        if (token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var resp = await _http.SendAsync(req);
        return (resp.StatusCode, await resp.Content.ReadAsStringAsync());
    }

    private async Task<JsonElement> GetJson(string url, string token)
    {
        var req = new HttpRequestMessage(HttpMethod.Get, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var resp = await _http.SendAsync(req);
        var texto = await resp.Content.ReadAsStringAsync();
        Assert.True(resp.IsSuccessStatusCode, $"{url} -> {resp.StatusCode}: {texto}");
        return JsonDocument.Parse(texto).RootElement;
    }

    private async Task<string> LoginDireto(string email, string senha)
    {
        var login = await PostJson("/api/auth/login", new { email, senha });
        return login.GetProperty("token").GetString()!;
    }

    private async Task<(string Token, List<string> Codigos, string Segredo)> AtivarAdminNovoAsync()
    {
        var email = $"admin-{Guid.NewGuid():N}@teologia.local";
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Usuarios.Add(new Usuario { Nome = "Secretaria Teste", Email = email, SenhaHash = BCrypt.Net.BCrypt.HashPassword("admin123"), Papel = Papel.Admin });
            await db.SaveChangesAsync();
        }
        var login = await PostJson("/api/auth/login", new { email, senha = "admin123" });
        var desafio = login.GetProperty("desafioToken").GetString()!;
        var config = await PostJson("/api/auth/2fa/configurar", new { desafioToken = desafio, codigo = "000000" });
        var segredo = config.GetProperty("segredoManual").GetString()!;
        var codigo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow);
        var ativado = await PostJson("/api/auth/2fa/ativar", new { desafioToken = desafio, codigo });
        var codigos = ativado.GetProperty("codigosRecuperacao").EnumerateArray().Select(c => c.GetString()!).ToList();
        return (ativado.GetProperty("token").GetString()!, codigos, segredo);
    }

    private async Task<string> NovoDesafioAsync(string email)
    {
        var login = await PostJson("/api/auth/login", new { email, senha = "admin123" });
        return login.GetProperty("desafioToken").GetString()!;
    }

    [Fact]
    public async Task Chamada_IgnoraAlunoNaoMatriculado()
    {
        int disciplinaId, alunoMatriculado, alunoFora;
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var disciplina = await db.Disciplinas.FirstAsync();
            disciplinaId = disciplina.Id;
            alunoMatriculado = await db.Matriculas
                .Where(m => m.TurmaId == disciplina.TurmaId && m.Status == StatusMatricula.Ativa)
                .Select(m => m.AlunoId).FirstAsync();
            // Aluno sem matrícula nesta turma (criado para o teste).
            var fora = new Aluno { Nome = "Aluno Fora da Turma", Cpf = "11144477735", Email = "fora@teologia.local", Telefone = "11999990009", DataNascimento = new DateOnly(2016, 1, 1) };
            db.Alunos.Add(fora);
            await db.SaveChangesAsync();
            alunoFora = fora.Id;
        }

        var prof = await LoginDireto("professor@teologia.local", "prof123");
        var data = DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");
        var chamada = await PostJson("/api/frequencias", new
        {
            disciplinaId,
            data,
            itens = new[]
            {
                new { alunoId = alunoMatriculado, presente = true },
                new { alunoId = alunoFora, presente = true },
            },
        }, prof);

        Assert.Equal(1, chamada.GetProperty("registradas").GetInt32());
        var ignoradas = chamada.GetProperty("ignoradas");
        Assert.Equal(1, ignoradas.GetArrayLength());
        Assert.Equal(alunoFora, ignoradas[0].GetProperty("alunoId").GetInt32());

        var registros = await GetJson($"/api/frequencias?disciplinaId={disciplinaId}&data={data}", prof);
        Assert.DoesNotContain(registros.EnumerateArray(), r => r.GetProperty("alunoId").GetInt32() == alunoFora);
    }

    [Fact]
    public async Task Pagamento_DataFutura_400_E_DataAtual_Ok()
    {
        var (admin, _, _) = await AtivarAdminNovoAsync();
        int mensalidadeId;
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var matricula = await db.Matriculas.FirstAsync(m => m.Status == StatusMatricula.Ativa);
            var m = new Mensalidade
            {
                MatriculaId = matricula.Id, CompetenciaAno = 2026, CompetenciaMes = 12,
                Valor = 180m, Vencimento = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(5),
                Status = StatusMensalidade.Pendente,
            };
            db.Mensalidades.Add(m);
            await db.SaveChangesAsync();
            mensalidadeId = m.Id;
        }

        var amanha = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1).ToString("yyyy-MM-dd");
        var (statusFutura, _) = await PostBruto($"/api/mensalidades/{mensalidadeId}/registrar-pagamento",
            new { forma = "Pix", dataPagamento = amanha, observacao = (string?)null }, admin);
        Assert.Equal(HttpStatusCode.BadRequest, statusFutura);

        var hoje = DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");
        var pago = await PostJson($"/api/mensalidades/{mensalidadeId}/registrar-pagamento",
            new { forma = "Pix", dataPagamento = hoje, observacao = (string?)null }, admin);
        Assert.Equal("Paga", pago.GetProperty("status").GetString());
    }

    [Fact]
    public async Task InadimplentesResumo_AgrupaPorAlunoComContato()
    {
        var (admin, _, _) = await AtivarAdminNovoAsync();
        int alunoId;
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var matricula = await db.Matriculas.FirstAsync(m => m.Status == StatusMatricula.Ativa);
            alunoId = matricula.AlunoId;
            db.Mensalidades.Add(new Mensalidade
            {
                MatriculaId = matricula.Id, CompetenciaAno = 2026, CompetenciaMes = 10,
                Valor = 180m, Vencimento = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-40),
                Status = StatusMensalidade.Pendente,
            });
            await db.SaveChangesAsync();
        }

        var resumo = await GetJson("/api/mensalidades/inadimplentes/resumo", admin);
        Assert.True(resumo.GetProperty("totalVencido").GetDecimal() >= 180m);
        var aluno = resumo.GetProperty("alunos").EnumerateArray()
            .First(a => a.GetProperty("alunoId").GetInt32() == alunoId);
        Assert.True(aluno.GetProperty("totalVencido").GetDecimal() >= 180m);
        Assert.True(aluno.GetProperty("diasAtrasoMaximo").GetInt32() >= 40);
        Assert.False(string.IsNullOrWhiteSpace(aluno.GetProperty("alunoTelefone").GetString()));
    }

    [Fact]
    public async Task AlunoMensalidadesResumo_MostraVencidoEProxima()
    {
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var maria = await db.Usuarios.FirstAsync(u => u.Email == "maria@teologia.local");
            var matricula = await db.Matriculas.FirstAsync(m => m.AlunoId == maria.AlunoId && m.Status == StatusMatricula.Ativa);
            db.Mensalidades.Add(new Mensalidade
            {
                MatriculaId = matricula.Id, CompetenciaAno = 2026, CompetenciaMes = 9,
                Valor = 180m, Vencimento = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-20),
                Status = StatusMensalidade.Pendente,
            });
            await db.SaveChangesAsync();
        }

        var mariaToken = await LoginDireto("maria@teologia.local", "aluno123");
        var resumo = await GetJson("/api/aluno/mensalidades/resumo", mariaToken);
        var totalVencido = resumo.GetProperty("totalVencido").GetDecimal();
        var totalAberto = resumo.GetProperty("totalAberto").GetDecimal();
        Assert.True(totalVencido >= 180m, $"totalVencido={totalVencido}");
        Assert.True(resumo.GetProperty("quantidadeVencidas").GetInt32() >= 1);
        Assert.True(totalAberto >= totalVencido, $"totalAberto={totalAberto} totalVencido={totalVencido}");

        var lista = await GetJson("/api/aluno/mensalidades", mariaToken);
        var vencida = lista.EnumerateArray()
            .First(m => m.GetProperty("status").GetString() == "Vencida"
                && m.GetProperty("competenciaAno").GetInt32() == 2026
                && m.GetProperty("competenciaMes").GetInt32() == 9);
        Assert.True(vencida.GetProperty("diasAtraso").GetInt32() >= 20);
    }

    [Fact]
    public async Task Recuperacao2fa_CodigoFuncionaUmaVez_ERegenerarInvalidaAntigos()
    {
        var email = $"admin-{Guid.NewGuid():N}@teologia.local";
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Usuarios.Add(new Usuario { Nome = "Secretaria Teste", Email = email, SenhaHash = BCrypt.Net.BCrypt.HashPassword("admin123"), Papel = Papel.Admin });
            await db.SaveChangesAsync();
        }
        var login = await PostJson("/api/auth/login", new { email, senha = "admin123" });
        var desafio = login.GetProperty("desafioToken").GetString()!;
        var config = await PostJson("/api/auth/2fa/configurar", new { desafioToken = desafio, codigo = "000000" });
        var segredo = config.GetProperty("segredoManual").GetString()!;
        var ativado = await PostJson("/api/auth/2fa/ativar",
            new { desafioToken = desafio, codigo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow) });
        var codigos = ativado.GetProperty("codigosRecuperacao").EnumerateArray().Select(c => c.GetString()!).ToList();
        Assert.Equal(8, codigos.Count);
        var token = ativado.GetProperty("token").GetString()!;

        // Entra com código de recuperação.
        var recuperado = await PostJson("/api/auth/2fa/recuperar",
            new { desafioToken = await NovoDesafioAsync(email), codigoRecuperacao = codigos[0] });
        Assert.NotEmpty(recuperado.GetProperty("token").GetString()!);
        Assert.Equal(7, recuperado.GetProperty("codigosRestantes").GetInt32());

        // Reuso do mesmo código falha.
        var (statusReuso, _) = await PostBruto("/api/auth/2fa/recuperar",
            new { desafioToken = await NovoDesafioAsync(email), codigoRecuperacao = codigos[0] });
        Assert.Equal(HttpStatusCode.Unauthorized, statusReuso);

        // Regenerar invalida os códigos antigos.
        var regenerado = await PostJson("/api/auth/2fa/codigos-regenerar",
            new { codigo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow) }, token);
        var novos = regenerado.GetProperty("codigosRecuperacao").EnumerateArray().Select(c => c.GetString()!).ToList();
        Assert.Equal(8, novos.Count);

        var (statusAntigo, _) = await PostBruto("/api/auth/2fa/recuperar",
            new { desafioToken = await NovoDesafioAsync(email), codigoRecuperacao = codigos[1] });
        Assert.Equal(HttpStatusCode.Unauthorized, statusAntigo);

        var restantes = await GetJson("/api/auth/2fa/codigos-restantes", token);
        Assert.Equal(8, restantes.GetProperty("restantes").GetInt32());
    }

    [Fact]
    public async Task Login_CincoFalhas_BloqueiaCom429()
    {
        var email = $"bloqueio-{Guid.NewGuid():N}@teologia.local";
        await PostJson("/api/auth/registro-aluno",
            new { nome = "Aluno Bloqueio", cpf = "93541134780", email, telefone = "11999990002", dataNascimento = "2001-02-03", senha = "senha123" });

        for (var i = 0; i < 4; i++)
        {
            var (status, _) = await PostBruto("/api/auth/login", new { email, senha = "errada" });
            Assert.Equal(HttpStatusCode.Unauthorized, status);
        }
        var (quinta, _) = await PostBruto("/api/auth/login", new { email, senha = "errada" });
        Assert.Equal(HttpStatusCode.TooManyRequests, quinta);

        // Mesmo com a senha certa, o bloqueio vale até a janela passar.
        var (bloqueado, _) = await PostBruto("/api/auth/login", new { email, senha = "senha123" });
        Assert.Equal(HttpStatusCode.TooManyRequests, bloqueado);
    }

    [Fact]
    public void Boleto_EscapaHtmlEMostraSituacaoReal()
    {
        var mensalidade = new Mensalidade
        {
            CompetenciaAno = 2026, CompetenciaMes = 11, Valor = 180m,
            Vencimento = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-10),
            Status = StatusMensalidade.Pendente,
            Matricula = new Matricula
            {
                Aluno = new Aluno { Nome = "<script>alert(1)</script>", Cpf = "123" },
                Turma = new Turma { Curso = new Curso { Nome = "Teologia Kids" } },
            },
        };
        var html = BoletoDocumento.GerarHtml(mensalidade);
        Assert.Contains("&lt;script&gt;", html);
        Assert.DoesNotContain("<script>alert(1)</script>", html);
        Assert.Contains("Vencida há 10 dia(s)", html);
    }

    [Fact]
    public async Task Mensalidades_BuscaPorNomeDoAluno()
    {
        var (admin, _, _) = await AtivarAdminNovoAsync();
        string primeiroNome;
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var matricula = await db.Matriculas.Include(m => m.Aluno).FirstAsync(m => m.Status == StatusMatricula.Ativa);
            primeiroNome = matricula.Aluno!.Nome.Split(' ')[0];
            db.Mensalidades.Add(new Mensalidade
            {
                MatriculaId = matricula.Id, CompetenciaAno = 2026, CompetenciaMes = 12,
                Valor = 180m, Vencimento = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(3),
                Status = StatusMensalidade.Pendente,
            });
            await db.SaveChangesAsync();
        }

        var resultado = await GetJson($"/api/mensalidades?busca={Uri.EscapeDataString(primeiroNome)}", admin);
        Assert.True(resultado.GetProperty("total").GetInt32() >= 1);
        Assert.All(resultado.GetProperty("itens").EnumerateArray(),
            item => Assert.Contains(primeiroNome, item.GetProperty("alunoNome").GetString()!));
    }

    [Fact]
    public async Task AlunoAtualizarPerfil_EmailETelefone_AtualizaAcesso()
    {
        var maria = await LoginDireto("maria@teologia.local", "aluno123");
        var novoEmail = $"maria-{Guid.NewGuid():N}@teologia.local";
        var req = new HttpRequestMessage(HttpMethod.Put, "/api/aluno/perfil")
        {
            Content = JsonContent.Create(new { email = novoEmail, telefone = "(11) 98765-4321", senhaAtual = "aluno123" }),
        };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", maria);
        var resp = await _http.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var perfil = JsonDocument.Parse(await resp.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal(novoEmail, perfil.GetProperty("email").GetString());
        Assert.Equal("11987654321", perfil.GetProperty("telefone").GetString());

        // O e-mail novo vira o e-mail de acesso.
        var tokenNovo = await LoginDireto(novoEmail, "aluno123");
        Assert.NotEmpty(tokenNovo);

        // Telefone inválido é recusado com mensagem clara.
        var reqInvalido = new HttpRequestMessage(HttpMethod.Put, "/api/aluno/perfil")
        {
            Content = JsonContent.Create(new { email = novoEmail, telefone = "123", senhaAtual = "aluno123" }),
        };
        reqInvalido.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokenNovo);
        var respInvalido = await _http.SendAsync(reqInvalido);
        Assert.Equal(HttpStatusCode.BadRequest, respInvalido.StatusCode);
    }

    [Fact]
    public async Task Lembrete_RegistraEInadimplentesMostraUltimo()
    {
        var (admin, _, _) = await AtivarAdminNovoAsync();
        int mensalidadeId;
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var matricula = await db.Matriculas.FirstAsync(m => m.Status == StatusMatricula.Ativa);
            var m = new Mensalidade
            {
                MatriculaId = matricula.Id, CompetenciaAno = 2026, CompetenciaMes = 8,
                Valor = 180m, Vencimento = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-15),
                Status = StatusMensalidade.Pendente,
            };
            db.Mensalidades.Add(m);
            await db.SaveChangesAsync();
            mensalidadeId = m.Id;
        }

        var lembrete = await PostJson($"/api/mensalidades/{mensalidadeId}/lembrete", new { canal = "WhatsApp" }, admin);
        Assert.Equal(1, lembrete.GetProperty("totalLembretes").GetInt32());

        var inadimplentes = await GetJson("/api/mensalidades/inadimplentes", admin);
        var item = inadimplentes.EnumerateArray().First(i => i.GetProperty("id").GetInt32() == mensalidadeId);
        Assert.False(item.GetProperty("ultimoLembreteEm").ValueKind == JsonValueKind.Null);
        Assert.False(string.IsNullOrWhiteSpace(item.GetProperty("telefoneResponsavel").GetString()));

        // Mensalidade paga não recebe lembrete.
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");
        await PostJson($"/api/mensalidades/{mensalidadeId}/registrar-pagamento",
            new { forma = "Pix", dataPagamento = hoje, observacao = (string?)null }, admin);
        var (status, _) = await PostBruto($"/api/mensalidades/{mensalidadeId}/lembrete", new { canal = "WhatsApp" }, admin);
        Assert.Equal(HttpStatusCode.Conflict, status);
    }

    [Fact]
    public async Task AlunoMensalidades_MostraFormaDePagamento()
    {
        var (admin, _, _) = await AtivarAdminNovoAsync();
        int mensalidadeId;
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var maria = await db.Usuarios.FirstAsync(u => u.Email == "maria@teologia.local");
            var matricula = await db.Matriculas.FirstAsync(m => m.AlunoId == maria.AlunoId && m.Status == StatusMatricula.Ativa);
            var m = new Mensalidade
            {
                MatriculaId = matricula.Id, CompetenciaAno = 2026, CompetenciaMes = 7,
                Valor = 180m, Vencimento = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-30),
                Status = StatusMensalidade.Pendente,
            };
            db.Mensalidades.Add(m);
            await db.SaveChangesAsync();
            mensalidadeId = m.Id;
        }
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow).ToString("yyyy-MM-dd");
        await PostJson($"/api/mensalidades/{mensalidadeId}/registrar-pagamento",
            new { forma = "Pix", dataPagamento = hoje, observacao = (string?)null }, admin);

        var mariaToken = await LoginDireto("maria@teologia.local", "aluno123");
        var lista = await GetJson("/api/aluno/mensalidades", mariaToken);
        var paga = lista.EnumerateArray().First(m => m.GetProperty("id").GetInt32() == mensalidadeId);
        Assert.Equal("Pix", paga.GetProperty("formaPagamento").GetString());
    }

    [Fact]
    public async Task AlunoAtualizar_CpfDeOutroAluno_409()
    {
        var (admin, _, _) = await AtivarAdminNovoAsync();
        int alunoA, alunoB;
        string cpfB, nomeA;
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var alunos = await db.Alunos.OrderBy(a => a.Id).Take(2).ToListAsync();
            alunoA = alunos[0].Id; alunoB = alunos[1].Id; cpfB = alunos[1].Cpf; nomeA = alunos[0].Nome;
        }

        var req = new HttpRequestMessage(HttpMethod.Put, $"/api/alunos/{alunoA}")
        {
            Content = JsonContent.Create(new
            {
                nome = nomeA, cpf = cpfB, email = "a@teologia.local", telefone = "11999990003", dataNascimento = "2015-05-05",
            }),
        };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", admin);
        var resp = await _http.SendAsync(req);
        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
    }
}
