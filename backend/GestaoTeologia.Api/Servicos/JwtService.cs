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

/// Rate limit do 2FA: no máximo 5 códigos errados por desafio (jti).
public class Desafio2faRateLimit
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, int> _erros = new();
    public const int MaxErros = 5;
    public bool RegistrarErro(string jti) => _erros.AddOrUpdate(jti, 1, (_, atual) => atual + 1) > MaxErros;
    public bool Bloqueado(string jti) => _erros.TryGetValue(jti, out var n) && n > MaxErros;
    public int Erros(string jti) => _erros.TryGetValue(jti, out var n) ? n : 0;
    public void Limpar(string jti) => _erros.TryRemove(jti, out _);
}
