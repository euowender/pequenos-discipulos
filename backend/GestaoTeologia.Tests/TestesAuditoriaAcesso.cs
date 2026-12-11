using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace GestaoTeologia.Tests;

[Collection("Integracao")]
public class TestesAuditoriaAcesso : IClassFixture<FabricaApi>, IAsyncLifetime
{
    private readonly FabricaApi _fabrica;
    private readonly HttpClient _http;

    public TestesAuditoriaAcesso(FabricaApi fabrica)
    {
        _fabrica = fabrica;
        _http = fabrica.CreateClient();
    }

    public async Task InitializeAsync() => await _fabrica.SemearAsync();
    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<HttpResponseMessage> LoginAsync(string email, string senha, string? xForwardedFor = null)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login") { Content = JsonContent.Create(new { email, senha }) };
        if (xForwardedFor is not null) req.Headers.Add("X-Forwarded-For", xForwardedFor);
        return await _http.SendAsync(req);
    }

    private async Task<JsonElement> AcessosAsync(string? segredo, int desdeId = 0)
    {
        var req = new HttpRequestMessage(HttpMethod.Get, $"/api/monitoramento/acessos?desdeId={desdeId}");
        if (segredo is not null) req.Headers.Add("X-Monitor-Secret", segredo);
        var resp = await _http.SendAsync(req);
        var texto = await resp.Content.ReadAsStringAsync();
        Assert.True(resp.IsSuccessStatusCode, $"acessos -> {resp.StatusCode}: {texto}");
        return JsonDocument.Parse(texto).RootElement;
    }

    [Fact]
    public async Task LoginSucesso_RegistraAuditoriaComIpDoVisitante()
    {
        var resp = await LoginAsync("professor@teologia.local", "prof123", "203.0.113.77, 10.0.0.1");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

        using var scope = _fabrica.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var registro = await db.RegistrosAcesso
            .Where(r => r.Email == "professor@teologia.local" && r.Sucesso)
            .OrderByDescending(r => r.Id)
            .FirstAsync();
        Assert.Equal("login", registro.Tipo);
        Assert.Equal("Professor", registro.Papel);
        // IP real do visitante: primeiro item do X-Forwarded-For, não o proxy.
        Assert.Equal("203.0.113.77", registro.Ip);
    }

    [Fact]
    public async Task LoginSenhaErrada_RegistraFalha()
    {
        var resp = await LoginAsync("maria@teologia.local", "senha-errada", "198.51.100.9");
        Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);

        using var scope = _fabrica.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var registro = await db.RegistrosAcesso
            .Where(r => r.Email == "maria@teologia.local" && !r.Sucesso)
            .OrderByDescending(r => r.Id)
            .FirstAsync();
        Assert.Equal("login_falha", registro.Tipo);
        Assert.Equal("Aluno", registro.Papel);
        Assert.Equal("198.51.100.9", registro.Ip);
    }

    [Fact]
    public async Task LoginAdmin_SenhaOkMas2faPendente_NaoRegistraSucesso()
    {
        var antes = await AcessosAsync("segredo-teste-monitoramento");
        var ultimoAntes = antes.GetProperty("ultimoId").GetInt32();

        var resp = await LoginAsync("admin@teologia.local", "admin123", "203.0.113.10");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var corpo = JsonDocument.Parse(await resp.Content.ReadAsStringAsync()).RootElement;
        Assert.True(corpo.TryGetProperty("desafioToken", out _));

        var depois = await AcessosAsync("segredo-teste-monitoramento", ultimoAntes);
        // Senha certa com 2FA pendente ainda não é entrada: nenhum sucesso novo.
        Assert.DoesNotContain(depois.GetProperty("acessos").EnumerateArray(),
            a => a.GetProperty("sucesso").GetBoolean() && a.GetProperty("email").GetString() == "admin@teologia.local");
    }

    [Fact]
    public async Task Monitoramento_SemSegredoOuSegredoErrado_401()
    {
        var semSegredo = await _http.GetAsync("/api/monitoramento/acessos");
        Assert.Equal(HttpStatusCode.Unauthorized, semSegredo.StatusCode);

        var req = new HttpRequestMessage(HttpMethod.Get, "/api/monitoramento/acessos");
        req.Headers.Add("X-Monitor-Secret", "segredo-errado");
        var errado = await _http.SendAsync(req);
        Assert.Equal(HttpStatusCode.Unauthorized, errado.StatusCode);
    }

    [Fact]
    public async Task Monitoramento_ComSegredo_ListaDesdeId()
    {
        await LoginAsync("maria@teologia.local", "aluno123", "192.0.2.55");
        var todos = await AcessosAsync("segredo-teste-monitoramento");
        var acessos = todos.GetProperty("acessos").EnumerateArray().ToList();
        Assert.NotEmpty(acessos);
        var ultimo = todos.GetProperty("ultimoId").GetInt32();
        Assert.Equal(acessos[^1].GetProperty("id").GetInt32(), ultimo);
        Assert.Contains(acessos, a =>
            a.GetProperty("email").GetString() == "maria@teologia.local" &&
            a.GetProperty("sucesso").GetBoolean() &&
            a.GetProperty("ip").GetString() == "192.0.2.55");

        var novos = await AcessosAsync("segredo-teste-monitoramento", ultimo);
        Assert.Equal(0, novos.GetProperty("acessos").GetArrayLength());
        Assert.Equal(ultimo, novos.GetProperty("ultimoId").GetInt32());
    }

    [Theory]
    [InlineData("203.0.113.1, 70.41.3.18", "1.2.3.4", "203.0.113.1")]
    [InlineData("", "1.2.3.4", "1.2.3.4")]
    [InlineData(null, "::1", "::1")]
    [InlineData(null, null, "desconhecido")]
    [InlineData("  198.51.100.7  ", null, "198.51.100.7")]
    public void ExtrairIp_PriorizaPrimeiroDoForwardedFor(string? xff, string? remoto, string esperado)
        => Assert.Equal(esperado, AuditoriaAcessoService.ExtrairIp(xff, remoto));
}
