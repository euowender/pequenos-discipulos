using System.Security.Cryptography;
using System.Text;
using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Infra;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Servicos;

/// Códigos de recuperação do 2FA da secretaria: 8 códigos de uso único,
/// gerados na ativação do 2FA e guardados apenas como hash SHA-256.
/// Servem para entrar se o aplicativo autenticador for perdido.
public class Recuperacao2faService
{
    private readonly AppDbContext _db;
    public Recuperacao2faService(AppDbContext db) => _db = db;

    public const int QuantidadePadrao = 8;
    private const string Alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sem caracteres ambíguos (I, L, O, 0, 1)

    public static string GerarCodigo()
    {
        var bytes = RandomNumberGenerator.GetBytes(10);
        var chars = bytes.Select(b => Alfabeto[b % Alfabeto.Length]).ToArray();
        return $"{new string(chars[..5])}-{new string(chars[5..])}";
    }

    public static string Normalizar(string codigo)
        => new(codigo.ToUpperInvariant().Where(char.IsLetterOrDigit).ToArray());

    public static string Hash(string codigoNormalizado)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(codigoNormalizado)));

    /// Invalida os códigos não usados e gera um conjunto novo. Devolve os códigos em claro (mostrar uma única vez).
    public async Task<List<string>> GerarNovosAsync(int usuarioId)
    {
        var antigos = await _db.CodigosRecuperacao2fa
            .Where(c => c.UsuarioId == usuarioId && c.UsadoEm == null).ToListAsync();
        _db.CodigosRecuperacao2fa.RemoveRange(antigos);

        var codigos = new List<string>();
        for (var i = 0; i < QuantidadePadrao; i++)
        {
            var codigo = GerarCodigo();
            codigos.Add(codigo);
            _db.CodigosRecuperacao2fa.Add(new CodigoRecuperacao2fa
            {
                UsuarioId = usuarioId,
                Hash = Hash(Normalizar(codigo)),
            });
        }
        await _db.SaveChangesAsync();
        return codigos;
    }

    /// Consome um código: se existir e não tiver sido usado, marca o uso e devolve true.
    public async Task<bool> ConsumirAsync(int usuarioId, string codigo)
    {
        var hash = Hash(Normalizar(codigo ?? ""));
        var registro = await _db.CodigosRecuperacao2fa
            .FirstOrDefaultAsync(c => c.UsuarioId == usuarioId && c.Hash == hash && c.UsadoEm == null);
        if (registro is null) return false;
        registro.UsadoEm = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        return true;
    }

    public async Task<int> RestantesAsync(int usuarioId)
        => await _db.CodigosRecuperacao2fa.CountAsync(c => c.UsuarioId == usuarioId && c.UsadoEm == null);
}

/// Limite de tentativas de login por e-mail: 5 falhas em 10 minutos bloqueiam por 10 minutos.
public class LoginRateLimit
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, (int Falhas, DateTime JanelaInicio, DateTime? BloqueadoAte)> _tentativas = new();
    public const int MaxFalhas = 5;
    private static readonly TimeSpan Janela = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan Bloqueio = TimeSpan.FromMinutes(10);

    private static string Chave(string email) => email.Trim().ToLowerInvariant();

    public bool Bloqueado(string email)
    {
        if (!_tentativas.TryGetValue(Chave(email), out var t)) return false;
        return t.BloqueadoAte is DateTime ate && ate > DateTime.UtcNow;
    }

    /// Registra uma falha; devolve true se esta falha acionou o bloqueio.
    public bool RegistrarFalha(string email)
    {
        var agora = DateTime.UtcNow;
        var atualizado = _tentativas.AddOrUpdate(Chave(email),
            _ => (1, agora, null),
            (_, atual) =>
            {
                if (atual.BloqueadoAte is DateTime ate && ate > agora) return atual;
                if (agora - atual.JanelaInicio > Janela) return (1, agora, null);
                var falhas = atual.Falhas + 1;
                return (falhas, atual.JanelaInicio, falhas >= MaxFalhas ? agora + Bloqueio : null);
            });
        return atualizado.BloqueadoAte is not null;
    }

    public void Limpar(string email) => _tentativas.TryRemove(Chave(email), out _);
}
