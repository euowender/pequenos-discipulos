using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace GestaoTeologia.Tests;

[CollectionDefinition("Integracao", DisableParallelization = true)]
public class ColecaoIntegracao { }

[Collection("Integracao")]
public class TestesIntegracao : IClassFixture<FabricaApi>, IAsyncLifetime
{
    private readonly FabricaApi _fabrica;
    private readonly HttpClient _http;
    private readonly TotpService _totp = new();

    public TestesIntegracao(FabricaApi fabrica)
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

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> Segredos = new();

    private async Task<string> LoginCom2fa(string email, string senha)
    {
        var login = await PostJson("/api/auth/login", new { email, senha });
        // Professor e Aluno entram direto (2FA é só para Admin).
        if (login.TryGetProperty("token", out var direto)) return direto.GetString()!;
        var desafio = login.GetProperty("desafioToken").GetString()!;
        if (login.TryGetProperty("requerConfigurar2fa", out _))
        {
            var config = await PostJson("/api/auth/2fa/configurar", new { desafioToken = desafio, codigo = "000000" });
            var segredo = config.GetProperty("segredoManual").GetString()!;
            Segredos[email] = segredo;
            var codigo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow);
            var ativado = await PostJson("/api/auth/2fa/ativar", new { desafioToken = desafio, codigo });
            return ativado.GetProperty("token").GetString()!;
        }
        var segredoSalvo = Segredos[email];
        var codigoVerificacao = _totp.GerarCodigo(segredoSalvo, DateTimeOffset.UtcNow);
        var verificado = await PostJson("/api/auth/2fa/verificar", new { desafioToken = desafio, codigo = codigoVerificacao });
        return verificado.GetProperty("token").GetString()!;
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

    [Fact]
    public async Task Login_SenhaErrada_401()
    {
        var (status, _) = await PostBruto("/api/auth/login", new { email = "admin@teologia.local", senha = "errada" });
        Assert.Equal(HttpStatusCode.Unauthorized, status);
    }

    [Fact]
    public async Task RegistroAluno_RetornaTokenDireto_Sem2fa()
    {
        var email = $"novo-{Guid.NewGuid():N}@teologia.local";
        var registro = await PostJson("/api/auth/registro-aluno",
            new { nome = "Aluno Novo", cpf = "93541134780", email, telefone = "11999990001", dataNascimento = "2001-02-03", senha = "senha123" });
        Assert.Equal("Aluno", registro.GetProperty("papel").GetString());
        Assert.False(registro.TryGetProperty("desafioToken", out _));
        var boletim = await GetJson("/api/aluno/boletim", registro.GetProperty("token").GetString()!);
        Assert.Equal(0, boletim.GetArrayLength());
    }

    [Fact]
    public async Task Fluxo2fa_ConfigurarAtivarEVerificar()
    {
        // 2FA é só para Admin: o fluxo completo roda na conta da secretaria.
        var token = await LoginCom2fa("admin@teologia.local", "admin123");
        Assert.NotEmpty(token);
        // segundo login: pede código (não configurar)
        var login2 = await PostJson("/api/auth/login", new { email = "admin@teologia.local", senha = "admin123" });
        Assert.True(login2.GetProperty("requer2fa").GetBoolean());
    }

    private async Task<string> CriarAdminNovoAsync()
    {
        var email = $"admin-{Guid.NewGuid():N}@teologia.local";
        using var scope = _fabrica.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Usuarios.Add(new Usuario { Nome = "Secretaria Teste", Email = email, SenhaHash = BCrypt.Net.BCrypt.HashPassword("admin123"), Papel = Papel.Admin });
        await db.SaveChangesAsync();
        return email;
    }

    [Fact]
    public async Task Desafio2fa_NaoServeComoAcesso()
    {
        var login = await PostJson("/api/auth/login", new { email = "admin@teologia.local", senha = "admin123" });
        var desafio = login.GetProperty("desafioToken").GetString()!;
        var req = new HttpRequestMessage(HttpMethod.Get, "/api/dashboard");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", desafio);
        var resp = await _http.SendAsync(req);
        Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
    }

    [Fact]
    public async Task Codigo2faErrado_401_E_RateLimit429()
    {
        var email = await CriarAdminNovoAsync();
        var login = await PostJson("/api/auth/login", new { email, senha = "admin123" });
        var desafio = login.GetProperty("desafioToken").GetString()!;
        var config = await PostJson("/api/auth/2fa/configurar", new { desafioToken = desafio, codigo = "000000" });
        var segredo = config.GetProperty("segredoManual").GetString()!;
        var certo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow);
        var errado = certo == "000000" ? "111111" : "000000";
        HttpStatusCode ultimo = default;
        for (var i = 0; i < 6; i++)
        {
            var (status, _) = await PostBruto("/api/auth/2fa/ativar", new { desafioToken = desafio, codigo = errado });
            ultimo = status;
        }
        Assert.Equal(HttpStatusCode.TooManyRequests, ultimo);
    }

    [Fact]
    public async Task SegredoNaoExpostoAposAtivacao()
    {
        var token = await LoginCom2fa("admin@teologia.local", "admin123");
        var eu = await GetJson("/api/auth/eu", token);
        Assert.True(eu.GetProperty("totpAtivado").GetBoolean());
        Assert.False(eu.TryGetProperty("segredoManual", out _));
        Assert.False(eu.TryGetProperty("totpSecretCriptografado", out _));
    }

    [Fact]
    public async Task Aluno_VeBoletimComMediaPonderada()
    {
        var token = await LoginCom2fa("ana@teologia.local", "aluno123");
        var boletim = await GetJson("/api/aluno/boletim", token);
        var at = boletim.EnumerateArray().First(d => d.GetProperty("disciplina").GetString()!.Contains("Antigo Testamento"));
        Assert.Equal(8.7m, at.GetProperty("media").GetDecimal()); // 8.5*0.6 + 9.0*0.4
        Assert.True(at.GetProperty("presencas").GetInt32() >= 1);
    }

    [Fact]
    public async Task Aluno_NaoAcessaAreaAdmin()
    {
        var token = await LoginCom2fa("maria@teologia.local", "aluno123");
        var req = new HttpRequestMessage(HttpMethod.Get, "/api/alunos");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var resp = await _http.SendAsync(req);
        Assert.Equal(HttpStatusCode.Forbidden, resp.StatusCode);
    }

    [Fact]
    public async Task Aluno_BoletoDeOutroAluno_404()
    {
        var tokenAdmin = await LoginCom2fa("admin@teologia.local", "admin123");
        var mensalidades = await GetJson("/api/mensalidades?tamanho=50", tokenAdmin);
        var ids = mensalidades.GetProperty("itens").EnumerateArray().Select(i => i.GetProperty("id").GetInt32()).ToList();
        var tokenMaria = await LoginCom2fa("maria@teologia.local", "aluno123");
        var minhas = await GetJson("/api/aluno/mensalidades", tokenMaria);
        var meusIds = minhas.EnumerateArray().Select(m => m.GetProperty("id").GetInt32()).ToHashSet();
        var alheia = ids.First(id => !meusIds.Contains(id));
        var req = new HttpRequestMessage(HttpMethod.Get, $"/api/aluno/mensalidades/{alheia}/boleto");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokenMaria);
        var resp = await _http.SendAsync(req);
        Assert.Equal(HttpStatusCode.NotFound, resp.StatusCode);
    }

    [Fact]
    public async Task FluxoCompleto_MatriculaNotaMensalidadeBaixa()
    {
        var admin = await LoginCom2fa("admin@teologia.local", "admin123");
        // novo aluno
        var aluno = await PostJson("/api/alunos", new { nome = "Pedro Teste", cpf = "11144477735", email = "pedro@teologia.local", telefone = "11999990000", dataNascimento = "2003-04-10" }, admin);
        var alunoId = aluno.GetProperty("id").GetInt32();
        var turmas = await GetJson("/api/turmas", admin);
        var turmaId = turmas.EnumerateArray().First().GetProperty("id").GetInt32();
        var matricula = await PostJson("/api/matriculas", new { alunoId, turmaId, diaVencimento = 10 }, admin);
        var matriculaId = matricula.GetProperty("id").GetInt32();
        // duplicada -> 409
        var (statusDup, _) = await PostBruto("/api/matriculas", new { alunoId, turmaId, diaVencimento = 10 }, admin);
        Assert.Equal(HttpStatusCode.Conflict, statusDup);
        // gerar mensalidades (idempotente)
        var geradas = await PostJson("/api/mensalidades/gerar", new { matriculaId, anoInicio = 2026, mesInicio = 2, quantidade = 3 }, admin);
        Assert.Equal(3, geradas.GetProperty("criadas").GetInt32());
        var deNovo = await PostJson("/api/mensalidades/gerar", new { matriculaId, anoInicio = 2026, mesInicio = 2, quantidade = 3 }, admin);
        Assert.Equal(0, deNovo.GetProperty("criadas").GetInt32());
        Assert.Equal(3, deNovo.GetProperty("existentes").GetInt32());
        // baixar uma
        var lista = await GetJson("/api/mensalidades?tamanho=100", admin);
        var alvo = lista.GetProperty("itens").EnumerateArray().First(i => i.GetProperty("matriculaId").GetInt32() == matriculaId);
        var baixa = await PostJson($"/api/mensalidades/{alvo.GetProperty("id").GetInt32()}/registrar-pagamento",
            new { forma = "Pix", dataPagamento = "2026-02-09", observacao = "teste" }, admin);
        Assert.Equal("Paga", baixa.GetProperty("status").GetString());
        // baixar de novo -> 409
        var (statusBaixa2, _) = await PostBruto($"/api/mensalidades/{alvo.GetProperty("id").GetInt32()}/registrar-pagamento",
            new { forma = "Pix", dataPagamento = "2026-02-09", observacao = "teste" }, admin);
        Assert.Equal(HttpStatusCode.Conflict, statusBaixa2);
    }

    [Fact]
    public async Task Professor_LancaNotaNaSuaTurma()
    {
        var prof = await LoginCom2fa("professor@teologia.local", "prof123");
        var disciplinas = await GetJson("/api/disciplinas", prof);
        JsonElement d = default; JsonElement alunos = default;
        foreach (var candidata in disciplinas.EnumerateArray())
        {
            var lista = await GetJson($"/api/turmas/{candidata.GetProperty("turmaId").GetInt32()}/alunos", prof);
            if (lista.GetArrayLength() > 0) { d = candidata; alunos = lista; break; }
        }
        var alunoId = alunos.EnumerateArray().First().GetProperty("id").GetInt32();
        var nota = await PostJson("/api/notas", new { disciplinaId = d.GetProperty("id").GetInt32(), alunoId, tipo = "Prova", valor = 9.5m, data = "2026-03-01" }, prof);
        Assert.Equal(9.5m, nota.GetProperty("valor").GetDecimal());
    }

    [Fact]
    public async Task Nota_ForaDoIntervalo_400()
    {
        var admin = await LoginCom2fa("admin@teologia.local", "admin123");
        var (status, _) = await PostBruto("/api/notas", new { disciplinaId = 1, alunoId = 1, tipo = "Prova", valor = 11m, data = "2026-03-01" }, admin);
        Assert.Equal(HttpStatusCode.BadRequest, status);
    }

    [Fact]
    public async Task RegistroAluno_CpfInvalido_400()
    {
        var (status, corpo) = await PostBruto("/api/auth/registro-aluno",
            new { nome = "X", cpf = "11111111111", email = "x@teologia.local", telefone = "1", dataNascimento = "2000-01-01", senha = "senha123" });
        Assert.Equal(HttpStatusCode.BadRequest, status);
        Assert.Contains("CPF inválido", corpo);
    }

    [Fact]
    public async Task Dashboard_RetornaResumo()
    {
        var admin = await LoginCom2fa("admin@teologia.local", "admin123");
        var dash = await GetJson("/api/dashboard", admin);
        Assert.True(dash.GetProperty("totalAlunos").GetInt32() >= 3);
        Assert.True(dash.GetProperty("alunosAtivos").GetInt32() >= 3);
    }

    [Fact]
    public async Task Inadimplentes_ListaVencidas()
    {
        var admin = await LoginCom2fa("admin@teologia.local", "admin123");
        var lista = await GetJson("/api/mensalidades/inadimplentes", admin);
        foreach (var item in lista.EnumerateArray())
            Assert.True(item.GetProperty("diasAtraso").GetInt32() > 0);
    }

    [Fact]
    public async Task SemToken_401()
    {
        var resp = await _http.GetAsync("/api/alunos");
        Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
    }

    [Fact]
    public async Task Frequencia_ChamadaRegistraPresencas()
    {
        var prof = await LoginCom2fa("professor@teologia.local", "prof123");
        var disciplinas = await GetJson("/api/disciplinas", prof);
        var d = disciplinas.EnumerateArray().First();
        var alunos = await GetJson($"/api/turmas/{d.GetProperty("turmaId").GetInt32()}/alunos", prof);
        var itens = alunos.EnumerateArray().Select(a => new { alunoId = a.GetProperty("id").GetInt32(), presente = true }).ToList();
        var resp = await PostJson("/api/frequencias", new { disciplinaId = d.GetProperty("id").GetInt32(), data = "2026-03-02", itens }, prof);
        Assert.Equal(itens.Count, resp.GetProperty("registradas").GetInt32());
    }
}

public class TestesIntegracaoExtras : IClassFixture<FabricaApi>, IAsyncLifetime
{
    private readonly FabricaApi _fabrica;
    private readonly HttpClient _http;
    private readonly TotpService _totp = new();
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> Segredos = new();

    public TestesIntegracaoExtras(FabricaApi fabrica) { _fabrica = fabrica; _http = fabrica.CreateClient(); }
    public async Task InitializeAsync() => await _fabrica.SemearAsync();
    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<(HttpStatusCode, string)> Enviar(HttpMethod metodo, string url, object? corpo = null, string? token = null)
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

    private static string GerarCpfValido()
    {
        var base9 = Guid.NewGuid().ToString("N").Where(char.IsDigit).Take(9).ToArray();
        while (base9.Length < 9) base9 = base9.Concat("7").ToArray();
        var d = base9.Select(c => c - '0').ToList();
        int Digito(int pos) { var soma = 0; for (var i = 0; i < pos; i++) soma += d[i] * (pos + 1 - i); var r = soma % 11; return r < 2 ? 0 : 11 - r; }
        d.Add(Digito(9)); d.Add(Digito(10));
        return string.Concat(d);
    }

    private async Task<string> LoginCom2fa(string email, string senha)
    {
        var login = await Ok(HttpMethod.Post, "/api/auth/login", new { email, senha });
        // Professor e Aluno entram direto (2FA é só para Admin).
        if (login.TryGetProperty("token", out var direto)) return direto.GetString()!;
        var desafio = login.GetProperty("desafioToken").GetString()!;
        if (login.TryGetProperty("requerConfigurar2fa", out _))
        {
            var config = await Ok(HttpMethod.Post, "/api/auth/2fa/configurar", new { desafioToken = desafio, codigo = "000000" });
            var segredo = config.GetProperty("segredoManual").GetString()!;
            Segredos[email] = segredo;
            var ativado = await Ok(HttpMethod.Post, "/api/auth/2fa/ativar", new { desafioToken = desafio, codigo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow) });
            return ativado.GetProperty("token").GetString()!;
        }
        var verificado = await Ok(HttpMethod.Post, "/api/auth/2fa/verificar", new { desafioToken = desafio, codigo = _totp.GerarCodigo(Segredos[email], DateTimeOffset.UtcNow) });
        return verificado.GetProperty("token").GetString()!;
    }

    [Fact]
    public async Task RegistroAluno_EmailDuplicado_409()
    {
        var email = $"dup-{Guid.NewGuid():N}@teologia.local";
        var corpo = new { nome = "Dup", cpf = GerarCpfValido(), email, telefone = "1", dataNascimento = "2000-01-01", senha = "senha123" };
        await Ok(HttpMethod.Post, "/api/auth/registro-aluno", corpo);
        var (status, _) = await Enviar(HttpMethod.Post, "/api/auth/registro-aluno", corpo);
        Assert.Equal(HttpStatusCode.Conflict, status);
    }

    [Fact]
    public async Task Configurar2fa_JaAtivado_409()
    {
        // 2FA é só para Admin: cria uma conta da secretaria nova e ativa o 2FA dela.
        var email = $"cfg-{Guid.NewGuid():N}@teologia.local";
        using (var scope = _fabrica.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Usuarios.Add(new Usuario { Nome = "Secretaria Cfg", Email = email, SenhaHash = BCrypt.Net.BCrypt.HashPassword("admin123"), Papel = Papel.Admin });
            await db.SaveChangesAsync();
        }
        var login1 = await Ok(HttpMethod.Post, "/api/auth/login", new { email, senha = "admin123" });
        var desafio = login1.GetProperty("desafioToken").GetString()!;
        var config = await Ok(HttpMethod.Post, "/api/auth/2fa/configurar", new { desafioToken = desafio, codigo = "000000" });
        var segredo = config.GetProperty("segredoManual").GetString()!;
        await Ok(HttpMethod.Post, "/api/auth/2fa/ativar", new { desafioToken = desafio, codigo = _totp.GerarCodigo(segredo, DateTimeOffset.UtcNow) });
        var login = await Ok(HttpMethod.Post, "/api/auth/login", new { email, senha = "admin123" });
        var (status, _) = await Enviar(HttpMethod.Post, "/api/auth/2fa/configurar",
            new { desafioToken = login.GetProperty("desafioToken").GetString()!, codigo = "000000" });
        Assert.Equal(HttpStatusCode.Conflict, status);
    }

    [Fact]
    public async Task DesafioInvalido_401()
    {
        var (status, _) = await Enviar(HttpMethod.Post, "/api/auth/2fa/verificar", new { desafioToken = "lixo", codigo = "123456" });
        Assert.Equal(HttpStatusCode.Unauthorized, status);
    }

    [Fact]
    public async Task CancelarMensalidade_DepoisNaoPaga()
    {
        var admin = await LoginCom2fa("admin@teologia.local", "admin123");
        var lista = await Ok(HttpMethod.Get, "/api/mensalidades?tamanho=100", null, admin);
        // Pendente ou Vencida: o status efetivo depende da data de hoje em relação
        // ao vencimento do seed (dia 10); cancelar vale para ambas.
        var pendente = lista.GetProperty("itens").EnumerateArray().First(i => i.GetProperty("status").GetString() is "Pendente" or "Vencida");
        var id = pendente.GetProperty("id").GetInt32();
        var cancelada = await Ok(HttpMethod.Post, $"/api/mensalidades/{id}/cancelar", null, admin);
        Assert.Equal("Cancelada", cancelada.GetProperty("status").GetString());
        var (status, _) = await Enviar(HttpMethod.Post, $"/api/mensalidades/{id}/registrar-pagamento",
            new { forma = "Pix", dataPagamento = "2026-03-01", observacao = "x" }, admin);
        Assert.Equal(HttpStatusCode.Conflict, status);
    }

    [Fact]
    public async Task DocumentoMensalidade_AdminAbreHtml()
    {
        var admin = await LoginCom2fa("admin@teologia.local", "admin123");
        var lista = await Ok(HttpMethod.Get, "/api/mensalidades?tamanho=100", null, admin);
        var id = lista.GetProperty("itens").EnumerateArray().First().GetProperty("id").GetInt32();
        var (status, corpo) = await Enviar(HttpMethod.Get, $"/api/mensalidades/{id}/documento", null, admin);
        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Contains("Pequenos Discípulos", corpo);
    }

    [Fact]
    public async Task GerarMensalidades_MatriculaTrancada_400()
    {
        var admin = await LoginCom2fa("admin@teologia.local", "admin123");
        var matriculas = await Ok(HttpMethod.Get, "/api/matriculas?tamanho=100", null, admin);
        var m = matriculas.GetProperty("itens").EnumerateArray().First();
        var id = m.GetProperty("id").GetInt32();
        await Ok(HttpMethod.Patch, $"/api/matriculas/{id}/status", new { status = "Trancada" }, admin);
        var (status, _) = await Enviar(HttpMethod.Post, "/api/mensalidades/gerar",
            new { matriculaId = id, anoInicio = 2026, mesInicio = 5, quantidade = 1 }, admin);
        Assert.Equal(HttpStatusCode.BadRequest, status);
        await Ok(HttpMethod.Patch, $"/api/matriculas/{id}/status", new { status = "Ativa" }, admin);
    }

    [Fact]
    public async Task Professor_NaoLancaNotaEmTurmaDeOutro_403()
    {
        var admin = await LoginCom2fa("admin@teologia.local", "admin123");
        var email2 = $"prof2-{Guid.NewGuid():N}@teologia.local";
        var prof2 = await Ok(HttpMethod.Post, "/api/professores", new { nome = "Outro Professor", email = email2, senha = "prof1234" }, admin);
        var cursos = await Ok(HttpMethod.Get, "/api/cursos", null, admin);
        var turma2 = await Ok(HttpMethod.Post, "/api/turmas",
            new { nome = "Turma do outro", periodo = "2026.1", cursoId = cursos.EnumerateArray().First().GetProperty("id").GetInt32(), professorId = prof2.GetProperty("id").GetInt32() }, admin);
        var disciplina2 = await Ok(HttpMethod.Post, "/api/disciplinas", new { nome = "Disciplina alheia", turmaId = turma2.GetProperty("id").GetInt32() }, admin);
        var prof = await LoginCom2fa("professor@teologia.local", "prof123");
        var (status, _) = await Enviar(HttpMethod.Post, "/api/notas",
            new { disciplinaId = disciplina2.GetProperty("id").GetInt32(), alunoId = 1, tipo = "Prova", valor = 8m, data = "2026-03-01" }, prof);
        Assert.Equal(HttpStatusCode.Forbidden, status);
    }

    [Fact]
    public async Task Aluno_Mensalidades_SoAsProprias()
    {
        var maria = await LoginCom2fa("maria@teologia.local", "aluno123");
        var minhas = await Ok(HttpMethod.Get, "/api/aluno/mensalidades", null, maria);
        Assert.True(minhas.GetArrayLength() >= 1);
        var admin = await LoginCom2fa("admin@teologia.local", "admin123");
        var todas = await Ok(HttpMethod.Get, "/api/mensalidades?tamanho=100", null, admin);
        Assert.True(todas.GetProperty("total").GetInt32() > minhas.GetArrayLength());
    }

    [Fact]
    public async Task Aluno_Boletim_NaoContemNotasDeOutro()
    {
        var joao = await LoginCom2fa("joao@teologia.local", "aluno123");
        var boletim = await Ok(HttpMethod.Get, "/api/aluno/boletim", null, joao);
        var totalNotas = boletim.EnumerateArray().Sum(d => d.GetProperty("notas").GetArrayLength());
        Assert.True(totalNotas >= 2 && totalNotas <= 4, $"João deveria ter só as próprias notas (3 do seed + possíveis lançamentos), mas tem {totalNotas}.");
    }
}
