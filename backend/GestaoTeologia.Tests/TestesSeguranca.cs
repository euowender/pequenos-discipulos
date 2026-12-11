using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace GestaoTeologia.Tests;

/// Testes do teste de invasão autorizado (2026-12-11): cada teste prova
/// que uma falha encontrada na revisão de segurança está fechada.
[Collection("Integracao")]
public class TestesSeguranca
{
    private readonly TotpService _totp = new();

    private static async Task<(FabricaApi Fabrica, HttpClient Http)> NovoAmbienteAsync()
    {
        var fabrica = new FabricaApi();
        var http = fabrica.CreateClient();
        await fabrica.SemearAsync();
        return (fabrica, http);
    }

    private static async Task<(HttpStatusCode Status, string Corpo)> Enviar(
        HttpClient http, HttpMethod metodo, string url, object? corpo = null, string? token = null)
    {
        var req = new HttpRequestMessage(metodo, url);
        if (corpo is not null) req.Content = JsonContent.Create(corpo);
        if (token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var resp = await http.SendAsync(req);
        return (resp.StatusCode, await resp.Content.ReadAsStringAsync());
    }

    private static async Task<string> LoginTokenAsync(HttpClient http, string email, string senha)
    {
        var (status, corpo) = await Enviar(http, HttpMethod.Post, "/api/auth/login", new { email, senha });
        Assert.Equal(HttpStatusCode.OK, status);
        return JsonDocument.Parse(corpo).RootElement.GetProperty("token").GetString()!;
    }

    private async Task<string> LoginAdminCom2faAsync(HttpClient http)
    {
        var (_, corpo) = await Enviar(http, HttpMethod.Post, "/api/auth/login", new { email = "admin@teologia.local", senha = "admin123" });
        var login = JsonDocument.Parse(corpo).RootElement;
        if (login.TryGetProperty("token", out var direto)) return direto.GetString()!;
        var desafio = login.GetProperty("desafioToken").GetString()!;
        if (login.TryGetProperty("requerConfigurar2fa", out _))
        {
            var (_, cfgCorpo) = await Enviar(http, HttpMethod.Post, "/api/auth/2fa/configurar", new { desafioToken = desafio, codigo = "000000" });
            var segredo = JsonDocument.Parse(cfgCorpo).RootElement.GetProperty("segredoManual").GetString()!;
            var codigo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow);
            var (_, ativCorpo) = await Enviar(http, HttpMethod.Post, "/api/auth/2fa/ativar", new { desafioToken = desafio, codigo });
            return JsonDocument.Parse(ativCorpo).RootElement.GetProperty("token").GetString()!;
        }
        throw new InvalidOperationException("Admin já tinha 2FA ativado sem segredo conhecido neste teste.");
    }

    private static string GerarCpfValido(int semente)
    {
        var digitos = new int[11];
        var base9 = (100000000 + semente * 137).ToString("D9");
        for (var i = 0; i < 9; i++) digitos[i] = base9[i] - '0';
        int Calcula(int ate)
        {
            var soma = 0;
            for (var i = 0; i < ate; i++) soma += digitos[i] * (ate + 1 - i);
            var resto = soma % 11;
            return resto < 2 ? 0 : 11 - resto;
        }
        digitos[9] = Calcula(9);
        digitos[10] = Calcula(10);
        return string.Concat(digitos);
    }

    [Fact]
    public async Task Login_EmailInexistente_MesmaRespostaQueSenhaErrada()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var (s1, c1) = await Enviar(http, HttpMethod.Post, "/api/auth/login", new { email = "maria@teologia.local", senha = "errada" });
        var (s2, c2) = await Enviar(http, HttpMethod.Post, "/api/auth/login", new { email = "ninguem@teologia.local", senha = "errada" });
        Assert.Equal(HttpStatusCode.Unauthorized, s1);
        Assert.Equal(s1, s2);
        Assert.Equal(c1, c2);
    }

    [Fact]
    public async Task Login_ForcaBruta_Bloqueia429_ESenhaCertaEspera()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var email = $"alvo-{Guid.NewGuid():N}@teologia.local";
        var (sr, _) = await Enviar(http, HttpMethod.Post, "/api/auth/registro-aluno",
            new { nome = "Alvo", cpf = GerarCpfValido(7), email, telefone = "11999990001", dataNascimento = "2001-02-03", senha = "senha-certa-123" });
        Assert.Equal(HttpStatusCode.Created, sr);

        var status = new List<HttpStatusCode>();
        for (var i = 0; i < 6; i++)
        {
            var (s, _) = await Enviar(http, HttpMethod.Post, "/api/auth/login", new { email, senha = "chute" });
            status.Add(s);
        }
        Assert.Contains(HttpStatusCode.TooManyRequests, status);
        var (sCerta, _) = await Enviar(http, HttpMethod.Post, "/api/auth/login", new { email, senha = "senha-certa-123" });
        Assert.Equal(HttpStatusCode.TooManyRequests, sCerta);
    }

    [Fact]
    public async Task DoisFatores_LimitePorUsuario_NaoZeraComNovoDesafio()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        await LoginAdminCom2faAsync(http);

        async Task<string> NovoDesafio()
        {
            var (_, corpo) = await Enviar(http, HttpMethod.Post, "/api/auth/login", new { email = "admin@teologia.local", senha = "admin123" });
            return JsonDocument.Parse(corpo).RootElement.GetProperty("desafioToken").GetString()!;
        }

        var desafio1 = await NovoDesafio();
        HttpStatusCode ultimo = default;
        for (var i = 0; i < 6; i++)
            (ultimo, _) = await Enviar(http, HttpMethod.Post, "/api/auth/2fa/verificar", new { desafioToken = desafio1, codigo = "000000" });
        Assert.Equal(HttpStatusCode.TooManyRequests, ultimo);

        // Login novo gera desafio novo, mas o limite é do usuário: continua bloqueado.
        var desafio2 = await NovoDesafio();
        var (s2, _) = await Enviar(http, HttpMethod.Post, "/api/auth/2fa/verificar", new { desafioToken = desafio2, codigo = "000000" });
        Assert.Equal(HttpStatusCode.TooManyRequests, s2);
    }

    [Fact]
    public async Task Registro_Duplicado_MensagemGenericaSemDizerOCampo()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var cpf = GerarCpfValido(11);
        var email = $"dup-{Guid.NewGuid():N}@teologia.local";
        var (s0, _) = await Enviar(http, HttpMethod.Post, "/api/auth/registro-aluno",
            new { nome = "Um", cpf, email, telefone = "11999990001", dataNascimento = "2001-02-03", senha = "senha12345" });
        Assert.Equal(HttpStatusCode.Created, s0);

        var (sCpf, cCpf) = await Enviar(http, HttpMethod.Post, "/api/auth/registro-aluno",
            new { nome = "Dois", cpf, email = $"outro-{Guid.NewGuid():N}@teologia.local", telefone = "11999990001", dataNascimento = "2001-02-03", senha = "senha12345" });
        var (sEmail, cEmail) = await Enviar(http, HttpMethod.Post, "/api/auth/registro-aluno",
            new { nome = "Tres", cpf = GerarCpfValido(12), email, telefone = "11999990001", dataNascimento = "2001-02-03", senha = "senha12345" });

        Assert.Equal(HttpStatusCode.Conflict, sCpf);
        Assert.Equal(HttpStatusCode.Conflict, sEmail);
        Assert.Equal(cCpf, cEmail);
        Assert.DoesNotContain("CPF", cCpf);
        Assert.DoesNotContain("e-mail", cCpf, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Registro_ExcessoPorIp_429()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var status = new List<HttpStatusCode>();
        for (var i = 0; i < 12; i++)
        {
            var (s, _) = await Enviar(http, HttpMethod.Post, "/api/auth/registro-aluno",
                new { nome = $"Spam {i}", cpf = GerarCpfValido(100 + i), email = $"spam{i}-{Guid.NewGuid():N}@teologia.local", telefone = "11999990001", dataNascimento = "2001-02-03", senha = "senha12345" });
            status.Add(s);
        }
        Assert.Contains(HttpStatusCode.TooManyRequests, status);
    }

    [Fact]
    public async Task TrocarSenha_InvalidaTokenAntigoESenhaAntiga()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var tokenAntigo = await LoginTokenAsync(http, "maria@teologia.local", "aluno123");

        var (sErrada, _) = await Enviar(http, HttpMethod.Post, "/api/auth/trocar-senha",
            new { senhaAtual = "nao-e-essa", novaSenha = "nova-senha-456" }, tokenAntigo);
        Assert.Equal(HttpStatusCode.Unauthorized, sErrada);

        var (sOk, corpo) = await Enviar(http, HttpMethod.Post, "/api/auth/trocar-senha",
            new { senhaAtual = "aluno123", novaSenha = "nova-senha-456" }, tokenAntigo);
        Assert.Equal(HttpStatusCode.OK, sOk);
        var tokenNovo = JsonDocument.Parse(corpo).RootElement.GetProperty("token").GetString()!;

        var (sAntigo, _) = await Enviar(http, HttpMethod.Get, "/api/auth/eu", token: tokenAntigo);
        Assert.Equal(HttpStatusCode.Unauthorized, sAntigo);
        var (sNovo, _) = await Enviar(http, HttpMethod.Get, "/api/auth/eu", token: tokenNovo);
        Assert.Equal(HttpStatusCode.OK, sNovo);

        var (sLoginAntiga, _) = await Enviar(http, HttpMethod.Post, "/api/auth/login", new { email = "maria@teologia.local", senha = "aluno123" });
        Assert.Equal(HttpStatusCode.Unauthorized, sLoginAntiga);
        var (sLoginNova, _) = await Enviar(http, HttpMethod.Post, "/api/auth/login", new { email = "maria@teologia.local", senha = "nova-senha-456" });
        Assert.Equal(HttpStatusCode.OK, sLoginNova);
    }

    [Fact]
    public async Task Logout_InvalidaToken()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var token = await LoginTokenAsync(http, "professor@teologia.local", "prof123");
        var (sAntes, _) = await Enviar(http, HttpMethod.Get, "/api/auth/eu", token: token);
        Assert.Equal(HttpStatusCode.OK, sAntes);
        var (sLogout, _) = await Enviar(http, HttpMethod.Post, "/api/auth/logout", new { }, token);
        Assert.Equal(HttpStatusCode.OK, sLogout);
        var (sDepois, _) = await Enviar(http, HttpMethod.Get, "/api/auth/eu", token: token);
        Assert.Equal(HttpStatusCode.Unauthorized, sDepois);
    }

    private static string B64Url(byte[] dados) => Convert.ToBase64String(dados).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static string ForjarToken(string payloadJson, string? segredo)
    {
        var cabecalho = segredo is null ? "{\"alg\":\"none\",\"typ\":\"JWT\"}" : "{\"alg\":\"HS256\",\"typ\":\"JWT\"}";
        var segmento = B64Url(Encoding.UTF8.GetBytes(cabecalho)) + "." + B64Url(Encoding.UTF8.GetBytes(payloadJson));
        if (segredo is null) return segmento + ".";
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(segredo));
        return segmento + "." + B64Url(hmac.ComputeHash(Encoding.UTF8.GetBytes(segmento)));
    }

    [Fact]
    public async Task TokenForjado_PapelAdmin_401()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var exp = DateTimeOffset.UtcNow.AddHours(1).ToUnixTimeSeconds();
        var payload = "{\"sub\":\"3\",\"email\":\"maria@teologia.local\",\"proposito\":\"acesso\",\"tv\":\"0\",\"exp\":" + exp +
            ",\"http://schemas.microsoft.com/ws/2008/06/identity/claims/role\":\"Admin\"}";
        foreach (var token in new[] { ForjarToken(payload, null), ForjarToken(payload, "segredo-errado") })
        {
            var (s, _) = await Enviar(http, HttpMethod.Get, "/api/alunos", token: token);
            Assert.Equal(HttpStatusCode.Unauthorized, s);
        }
    }

    [Fact]
    public async Task Aluno_NaoAcessaDadosDeOutraFamiliaNemSecretaria()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var maria = await LoginTokenAsync(http, "maria@teologia.local", "aluno123");

        var (_, corpoMens) = await Enviar(http, HttpMethod.Get, "/api/aluno/mensalidades", token: maria);
        var minhas = JsonDocument.Parse(corpoMens).RootElement.EnumerateArray().Select(m => m.GetProperty("id").GetInt32()).ToHashSet();
        Assert.NotEmpty(minhas);
        for (var id = 1; id <= 8; id++)
        {
            if (minhas.Contains(id)) continue;
            var (s, _) = await Enviar(http, HttpMethod.Get, $"/api/aluno/mensalidades/{id}/boleto", token: maria);
            Assert.Equal(HttpStatusCode.NotFound, s);
        }

        foreach (var (metodo, url, corpo) in new (HttpMethod, string, object?)[]
        {
            (HttpMethod.Get, "/api/alunos", null),
            (HttpMethod.Get, "/api/mensalidades", null),
            (HttpMethod.Get, "/api/dashboard", null),
            (HttpMethod.Get, "/api/exportacoes/alunos.csv", null),
            (HttpMethod.Post, "/api/notas", new { disciplinaId = 1, alunoId = 1, tipo = "Prova", valor = 10, data = "2026-12-11" }),
            (HttpMethod.Post, "/api/mensalidades/1/registrar-pagamento", new { forma = "Pix", dataPagamento = "2026-12-11" }),
        })
        {
            var (s, _) = await Enviar(http, metodo, url, corpo, maria);
            Assert.Equal(HttpStatusCode.Forbidden, s);
        }
    }

    [Fact]
    public async Task Professor_NaoAcessaSecretaria()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var prof = await LoginTokenAsync(http, "professor@teologia.local", "prof123");
        foreach (var (metodo, url, corpo) in new (HttpMethod, string, object?)[]
        {
            (HttpMethod.Get, "/api/alunos", null),
            (HttpMethod.Get, "/api/mensalidades", null),
            (HttpMethod.Get, "/api/exportacoes/mensalidades.csv", null),
            (HttpMethod.Post, "/api/cursos", new { nome = "X", descricao = "x", cargaHoraria = 10, valorMensalidade = 1 }),
            (HttpMethod.Get, "/api/notas?disciplinaId=999", null),
        })
        {
            var (s, _) = await Enviar(http, metodo, url, corpo, prof);
            Assert.Equal(HttpStatusCode.Forbidden, s);
        }
    }

    [Fact]
    public async Task SemToken_RotasProtegidas_401()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        foreach (var url in new[] { "/api/alunos", "/api/mensalidades", "/api/aluno/boletim", "/api/auth/eu", "/api/exportacoes/alunos.csv" })
        {
            var (s, _) = await Enviar(http, HttpMethod.Get, url);
            Assert.Equal(HttpStatusCode.Unauthorized, s);
        }
    }

    [Fact]
    public async Task Perfil_TrocarEmailExigeSenhaAtual()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var maria = await LoginTokenAsync(http, "maria@teologia.local", "aluno123");
        var novoEmail = $"maria-{Guid.NewGuid():N}@teologia.local";

        var (sSem, _) = await Enviar(http, HttpMethod.Put, "/api/aluno/perfil", new { email = novoEmail, telefone = "11987654321" }, maria);
        Assert.Equal(HttpStatusCode.BadRequest, sSem);
        var (sErrada, _) = await Enviar(http, HttpMethod.Put, "/api/aluno/perfil", new { email = novoEmail, telefone = "11987654321", senhaAtual = "errada" }, maria);
        Assert.Equal(HttpStatusCode.Unauthorized, sErrada);
        var (sOk, _) = await Enviar(http, HttpMethod.Put, "/api/aluno/perfil", new { email = novoEmail, telefone = "11987654321", senhaAtual = "aluno123" }, maria);
        Assert.Equal(HttpStatusCode.OK, sOk);
    }

    [Fact]
    public async Task Material_UrlJavascript_400()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var admin = await LoginAdminCom2faAsync(http);
        var (sJs, _) = await Enviar(http, HttpMethod.Post, "/api/materiais",
            new { titulo = "X", descricao = "x", tipo = "Link", url = "javascript:alert(1)", turmaId = (int?)null }, admin);
        Assert.Equal(HttpStatusCode.BadRequest, sJs);
        var (sOk, _) = await Enviar(http, HttpMethod.Post, "/api/materiais",
            new { titulo = "X", descricao = "x", tipo = "Link", url = "https://exemplo.com/material.pdf", turmaId = (int?)null }, admin);
        Assert.Equal(HttpStatusCode.Created, sOk);
    }

    [Fact]
    public async Task Monitoramento_ChutesNoSegredoBloqueiam()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var status = new List<HttpStatusCode>();
        for (var i = 0; i < 12; i++)
        {
            var req = new HttpRequestMessage(HttpMethod.Get, "/api/monitoramento/acessos");
            req.Headers.Add("X-Monitor-Secret", "chute-" + i);
            var resp = await http.SendAsync(req);
            status.Add(resp.StatusCode);
        }
        Assert.Contains(HttpStatusCode.TooManyRequests, status);
    }

    [Fact]
    public async Task CabecalhosDeSeguranca_EApiSemCache()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        var resp = await http.GetAsync("/saude");
        Assert.Equal("nosniff", resp.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", resp.Headers.GetValues("X-Frame-Options").Single());

        var token = await LoginTokenAsync(http, "maria@teologia.local", "aluno123");
        var req = new HttpRequestMessage(HttpMethod.Get, "/api/auth/eu");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var respApi = await http.SendAsync(req);
        Assert.Contains("no-store", respApi.Headers.GetValues("Cache-Control").Single());
    }

    [Fact]
    public async Task Cors_OrigemEstranhaNaoRecebeLiberacao()
    {
        var (fabrica, http) = await NovoAmbienteAsync();
        using var ambiente = fabrica;
        async Task<string?> Preflight(string origem)
        {
            var req = new HttpRequestMessage(HttpMethod.Options, "/api/auth/login");
            req.Headers.Add("Origin", origem);
            req.Headers.Add("Access-Control-Request-Method", "POST");
            var resp = await http.SendAsync(req);
            return resp.Headers.TryGetValues("Access-Control-Allow-Origin", out var v) ? v.Single() : null;
        }
        Assert.NotEqual("https://site-malicioso.example", await Preflight("https://site-malicioso.example"));
        Assert.Equal("https://pequenos-discipulos-pi.vercel.app", await Preflight("https://pequenos-discipulos-pi.vercel.app"));
    }

    [Fact]
    public void Csv_InjecaoDeFormula_Neutralizada()
    {
        Assert.Equal("'=2+5", CsvService.Escapar("=2+5"));
        Assert.StartsWith("'+", CsvService.Escapar("+cmd"));
        Assert.StartsWith("'-", CsvService.Escapar("-1+1"));
        Assert.StartsWith("'@", CsvService.Escapar("@SUM(A1)"));
        Assert.Equal("Maria Clara", CsvService.Escapar("Maria Clara"));
        Assert.Equal("\"a;b\"", CsvService.Escapar("a;b"));
    }

    [Fact]
    public async Task SeedProducao_SenhasPublicas_RecusaCriarContas()
    {
        var opcoes = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AppDbContext(opcoes);
        db.Database.EnsureCreated();
        await Assert.ThrowsAsync<InvalidOperationException>(() => Seed.AplicarAsync(db, null, producao: true));
        Assert.False(await db.Usuarios.AnyAsync());
    }

    [Fact]
    public async Task SeedProducao_SenhasFortes_CriaContasComElas()
    {
        var opcoes = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AppDbContext(opcoes);
        db.Database.EnsureCreated();
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Seed:SenhaAdmin"] = "segredo-forte-admin-1",
            ["Seed:SenhaProfessor"] = "segredo-forte-prof-2",
            ["Seed:SenhaAluno"] = "segredo-forte-aluno-3",
        }).Build();
        await Seed.AplicarAsync(db, config, producao: true);
        var admin = await db.Usuarios.FirstAsync(u => u.Email == "admin@teologia.local");
        Assert.True(BCrypt.Net.BCrypt.Verify("segredo-forte-admin-1", admin.SenhaHash));
        Assert.False(BCrypt.Net.BCrypt.Verify("admin123", admin.SenhaHash));
    }
}

/// Fábrica em ambiente Production: prova Swagger fechado, segredo dev
/// rejeitado e a recusa de subir sem Jwt__Secret forte.
public class FabricaProducao : WebApplicationFactory<Program>
{
    private readonly string _banco = Guid.NewGuid().ToString();
    private readonly bool _comSegredo;

    public FabricaProducao(bool comSegredo = true)
    {
        _comSegredo = comSegredo;
        // Variável de ambiente tem prioridade sobre appsettings no
        // CreateBuilder: é o caminho garantido para o segredo de teste.
        Environment.SetEnvironmentVariable("Jwt__Secret",
            comSegredo ? "segredo-de-producao-para-teste-com-mais-de-32-caracteres" : null);
        // O appsettings de desenvolvimento liga o seed; aqui ele fica
        // desligado para o teste exercitar só o comportamento de produção.
        Environment.SetEnvironmentVariable("Seed__Enabled", "false");
    }

    protected override void Dispose(bool disposing)
    {
        Environment.SetEnvironmentVariable("Jwt__Secret", null);
        Environment.SetEnvironmentVariable("Seed__Enabled", null);
        base.Dispose(disposing);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Production");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            var valores = new Dictionary<string, string?> { ["Monitoramento:Segredo"] = "segredo-teste-monitoramento" };
            if (_comSegredo) valores["Jwt:Secret"] = "segredo-de-producao-para-teste-com-mais-de-32-caracteres";
            config.AddInMemoryCollection(valores);
        });
        builder.ConfigureServices(services =>
        {
            var descriptor = services.SingleOrDefault(d => d.ServiceType == typeof(DbContextOptions<AppDbContext>));
            if (descriptor is not null) services.Remove(descriptor);
            services.AddDbContext<AppDbContext>(opt => opt.UseInMemoryDatabase(_banco));
        });
    }
}

[Collection("Integracao")]
public class TestesSegurancaProducao
{
    [Fact]
    public async Task Producao_SwaggerFechado()
    {
        using var fabrica = new FabricaProducao();
        var http = fabrica.CreateClient();
        var resp = await http.GetAsync("/swagger/index.html");
        Assert.Equal(HttpStatusCode.NotFound, resp.StatusCode);
        var saude = await http.GetAsync("/saude");
        Assert.Equal(HttpStatusCode.OK, saude.StatusCode);
    }

    [Fact]
    public async Task Producao_TokenComSegredoDev_401()
    {
        using var fabrica = new FabricaProducao();
        var http = fabrica.CreateClient();
        var exp = DateTimeOffset.UtcNow.AddHours(1).ToUnixTimeSeconds();
        var payload = "{\"sub\":\"1\",\"proposito\":\"acesso\",\"tv\":\"0\",\"exp\":" + exp +
            ",\"http://schemas.microsoft.com/ws/2008/06/identity/claims/role\":\"Admin\"}";
        var segmento = Convert.ToBase64String(Encoding.UTF8.GetBytes("{\"alg\":\"HS256\",\"typ\":\"JWT\"}")).TrimEnd('=').Replace('+', '-').Replace('/', '_')
            + "." + Convert.ToBase64String(Encoding.UTF8.GetBytes(payload)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes("segredo-dev-apenas-para-desenvolvimento-local-123456"));
        var token = segmento + "." + Convert.ToBase64String(hmac.ComputeHash(Encoding.UTF8.GetBytes(segmento))).TrimEnd('=').Replace('+', '-').Replace('/', '_');

        var req = new HttpRequestMessage(HttpMethod.Get, "/api/alunos");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var resp = await http.SendAsync(req);
        Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
    }

    [Fact]
    public void Producao_SemSegredoJwt_NaoSobe()
    {
        using var fabrica = new FabricaProducao(comSegredo: false);
        Assert.ThrowsAny<Exception>(() => fabrica.CreateClient());
    }
}
