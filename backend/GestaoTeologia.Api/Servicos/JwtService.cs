using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using GestaoTeologia.Api.Dominio;
using Microsoft.IdentityModel.Tokens;

namespace GestaoTeologia.Api.Servicos;

public class JwtService
{
    private readonly IConfiguration _config;
    public JwtService(IConfiguration config) => _config = config;

    private SymmetricSecurityKey Chave => new(Encoding.UTF8.GetBytes(_config["Jwt:Secret"]!));

    public string GerarTokenAcesso(Usuario u)
    {
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, u.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, u.Email),
            new(ClaimTypes.Name, u.Nome),
            new(ClaimTypes.Role, u.Papel.ToString()),
            new("proposito", "acesso"),
            new("tv", u.TokenVersao.ToString()),
        };
        if (u.AlunoId is int alunoId) claims.Add(new Claim("aluno_id", alunoId.ToString()));
        if (u.ProfessorId is int profId) claims.Add(new Claim("professor_id", profId.ToString()));
        var cred = new SigningCredentials(Chave, SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(claims: claims, expires: DateTime.UtcNow.AddHours(8), signingCredentials: cred);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    /// Token de desafio 2FA (5 min). Não serve como token de acesso: propósito "2fa" é rejeitado nas rotas protegidas.
    public string GerarTokenDesafio2fa(Usuario u)
    {
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, u.Id.ToString()),
            new("proposito", "2fa"),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
        };
        var cred = new SigningCredentials(Chave, SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(claims: claims, expires: DateTime.UtcNow.AddMinutes(5), signingCredentials: cred);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public (int UsuarioId, string Jti)? ValidarDesafio(string token)
    {
        try
        {
            var handler = new JwtSecurityTokenHandler();
            var principal = handler.ValidateToken(token, new TokenValidationParameters
            {
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = Chave,
                ValidateIssuer = false,
                ValidateAudience = false,
                ValidateLifetime = true,
                ClockSkew = TimeSpan.FromSeconds(5),
            }, out _);
            if (principal.FindFirst("proposito")?.Value != "2fa") return null;
            var sub = principal.FindFirst(JwtRegisteredClaimNames.Sub)?.Value ?? principal.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            var jti = principal.FindFirst(JwtRegisteredClaimNames.Jti)?.Value ?? "";
            return int.TryParse(sub, out var id) ? (id, jti) : null;
        }
        catch { return null; }
    }
}

/// Rate limit do 2FA: no máximo 5 códigos errados por USUÁRIO (não por
/// desafio). Antes o limite era por desafio (jti): bastava fazer login de
/// novo para ganhar tentativas novas, o que permitia força bruta no código
/// de 6 dígitos para quem já tivesse a senha da secretaria. Agora os erros
/// contam por usuário numa janela de 10 minutos e bloqueiam por 10 minutos.
public class Desafio2faRateLimit
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, (int Erros, DateTime JanelaInicio, DateTime? BloqueadoAte)> _tentativas = new();
    public const int MaxErros = 5;
    private static readonly TimeSpan Janela = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan Bloqueio = TimeSpan.FromMinutes(10);

    /// Registra um erro; devolve true se este erro acionou (ou mantém) o bloqueio.
    public bool RegistrarErro(string chave)
    {
        var agora = DateTime.UtcNow;
        var atualizado = _tentativas.AddOrUpdate(chave,
            _ => (1, agora, null),
            (_, atual) =>
            {
                if (atual.BloqueadoAte is DateTime ate && ate > agora) return atual;
                if (agora - atual.JanelaInicio > Janela) return (1, agora, null);
                var erros = atual.Erros + 1;
                return (erros, atual.JanelaInicio, erros > MaxErros ? agora + Bloqueio : null);
            });
        return atualizado.BloqueadoAte is DateTime b && b > agora;
    }

    public bool Bloqueado(string chave)
        => _tentativas.TryGetValue(chave, out var t) && t.BloqueadoAte is DateTime ate && ate > DateTime.UtcNow;

    public int Erros(string chave)
    {
        if (!_tentativas.TryGetValue(chave, out var t)) return 0;
        if (t.BloqueadoAte is null && DateTime.UtcNow - t.JanelaInicio > Janela) return 0;
        return t.Erros;
    }

    public void Limpar(string chave) => _tentativas.TryRemove(chave, out _);
}
