using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Infra;

namespace GestaoTeologia.Api.Servicos;

/// Auditoria de acessos: grava uma linha por login (sucesso ou falha) para o
/// monitoramento avisar o dono quando uma das contas entrar. A gravação nunca
/// pode derrubar o login: qualquer erro aqui é engolido de propósito.
public class AuditoriaAcessoService
{
    private readonly AppDbContext _db;

    public AuditoriaAcessoService(AppDbContext db) => _db = db;

    /// IP real do visitante: atrás do rewrite da Vercel, o endereço de quem
    /// entrou vem no X-Forwarded-For (primeiro item da lista); sem o cabeçalho,
    /// vale o endereço direto da conexão. Sem nenhum dos dois, "desconhecido".
    public static string ExtrairIp(string? xForwardedFor, string? ipRemoto)
    {
        if (!string.IsNullOrWhiteSpace(xForwardedFor))
        {
            var primeiro = xForwardedFor.Split(',')[0].Trim();
            if (primeiro.Length > 0) return primeiro.Length <= 64 ? primeiro : primeiro[..64];
        }
        if (!string.IsNullOrWhiteSpace(ipRemoto))
            return ipRemoto.Length <= 64 ? ipRemoto : ipRemoto[..64];
        return "desconhecido";
    }

    public async Task RegistrarAsync(HttpRequest requisicao, string email, string papel, string tipo, bool sucesso, int? usuarioId = null)
    {
        try
        {
            var ip = ExtrairIp(
                requisicao.Headers["X-Forwarded-For"].ToString(),
                requisicao.HttpContext.Connection.RemoteIpAddress?.ToString());
            var agente = requisicao.Headers.UserAgent.ToString();
            _db.RegistrosAcesso.Add(new RegistroAcesso
            {
                UsuarioId = usuarioId,
                Email = email.Length <= 254 ? email : email[..254],
                Papel = papel,
                Tipo = tipo,
                Sucesso = sucesso,
                Ip = ip,
                AgenteUsuario = agente.Length <= 300 ? agente : agente[..300],
                CriadoEm = DateTime.UtcNow,
            });
            await _db.SaveChangesAsync();
        }
        catch
        {
            // Auditoria é apoio ao monitoramento, não pode quebrar a entrada.
        }
    }
}
