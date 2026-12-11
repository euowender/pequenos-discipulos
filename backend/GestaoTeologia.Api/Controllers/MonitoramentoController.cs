using System.Security.Cryptography;
using System.Text;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Controllers;

/// Consulta dos acessos recentes para o monitoramento do dono.
/// Protegido por segredo de serviço (variável de ambiente
/// Monitoramento__Segredo no SnapDeploy; nunca vai para o repositório):
/// quem chama manda o cabeçalho X-Monitor-Secret com o mesmo valor.
[ApiController]
[Route("api/monitoramento")]
public class MonitoramentoController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private readonly LimiteMonitoramentoPorIp _limite;

    public MonitoramentoController(AppDbContext db, IConfiguration config, LimiteMonitoramentoPorIp limite)
    { _db = db; _config = config; _limite = limite; }

    private string IpAtual => Servicos.AuditoriaAcessoService.ExtrairIp(
        Request.Headers["X-Forwarded-For"].ToString(),
        Request.HttpContext.Connection.RemoteIpAddress?.ToString());

    private bool SegredoValido()
    {
        var esperado = _config["Monitoramento:Segredo"];
        if (string.IsNullOrWhiteSpace(esperado)) return false;
        var recebido = Request.Headers["X-Monitor-Secret"].ToString();
        if (string.IsNullOrEmpty(recebido)) return false;
        var a = Encoding.UTF8.GetBytes(esperado);
        var b = Encoding.UTF8.GetBytes(recebido);
        return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
    }

    /// Acessos com Id maior que `desdeId` (0 = todos), em ordem crescente,
    /// para o monitoramento comparar com o último registro visto.
    [HttpGet("acessos")]
    public async Task<IActionResult> Acessos([FromQuery] int desdeId = 0, [FromQuery] int limite = 100)
    {
        // Chutar o segredo tem teto por IP: 10 erros em 10 minutos bloqueiam.
        if (_limite.Bloqueado(IpAtual))
            return StatusCode(429, new { erro = "Muitas tentativas. Aguarde alguns minutos." });
        if (!SegredoValido())
        {
            if (_limite.Registrar(IpAtual))
                return StatusCode(429, new { erro = "Muitas tentativas. Aguarde alguns minutos." });
            return Unauthorized(new { erro = "Segredo de monitoramento inválido." });
        }
        _limite.Limpar(IpAtual);
        limite = Math.Clamp(limite, 1, 500);
        var acessos = await _db.RegistrosAcesso
            .Where(r => r.Id > desdeId)
            .OrderBy(r => r.Id)
            .Take(limite)
            .Select(r => new
            {
                id = r.Id,
                email = r.Email,
                papel = r.Papel,
                tipo = r.Tipo,
                sucesso = r.Sucesso,
                ip = r.Ip,
                agenteUsuario = r.AgenteUsuario,
                criadoEmUtc = r.CriadoEm,
            })
            .ToListAsync();
        var ultimoId = acessos.Count > 0 ? acessos[^1].id : desdeId;
        return Ok(new { acessos, ultimoId });
    }
}
