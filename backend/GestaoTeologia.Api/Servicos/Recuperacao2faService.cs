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

/// Limite de tentativas de login: por e-mail (5 falhas em 10 minutos
/// bloqueiam a conta por 10 minutos) e por IP de origem (30 falhas em
/// 10 minutos bloqueiam o IP), para conter força bruta distribuída entre
/// contas sem travar uma rede compartilhada (igreja/escola) por engano.
/// Um login bem-sucedido limpa os dois contadores.
public class LoginRateLimit
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, (int Falhas, DateTime JanelaInicio, DateTime? BloqueadoAte)> _tentativas = new();
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, (int Falhas, DateTime JanelaInicio, DateTime? BloqueadoAte)> _tentativasIp = new();
    public const int MaxFalhas = 5;
    public const int MaxFalhasIp = 30;
    private static readonly TimeSpan Janela = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan Bloqueio = TimeSpan.FromMinutes(10);

    private static string Chave(string email) => email.Trim().ToLowerInvariant();

    private static bool BloqueadoEm(System.Collections.Concurrent.ConcurrentDictionary<string, (int Falhas, DateTime JanelaInicio, DateTime? BloqueadoAte)> mapa, string chave)
        => mapa.TryGetValue(chave, out var t) && t.BloqueadoAte is DateTime ate && ate > DateTime.UtcNow;

    private static bool RegistrarEm(System.Collections.Concurrent.ConcurrentDictionary<string, (int Falhas, DateTime JanelaInicio, DateTime? BloqueadoAte)> mapa, string chave, int maximo)
    {
        var agora = DateTime.UtcNow;
        var atualizado = mapa.AddOrUpdate(chave,
            _ => (1, agora, null),
            (_, atual) =>
            {
                if (atual.BloqueadoAte is DateTime ate && ate > agora) return atual;
                if (agora - atual.JanelaInicio > Janela) return (1, agora, null);
                var falhas = atual.Falhas + 1;
                return (falhas, atual.JanelaInicio, falhas >= maximo ? agora + Bloqueio : null);
            });
        return atualizado.BloqueadoAte is DateTime b && b > agora;
    }

    public bool Bloqueado(string email) => BloqueadoEm(_tentativas, Chave(email));
    public bool BloqueadoIp(string ip) => BloqueadoEm(_tentativasIp, ip);

    /// Registra uma falha; devolve true se esta falha acionou o bloqueio.
    public bool RegistrarFalha(string email) => RegistrarEm(_tentativas, Chave(email), MaxFalhas);
    public bool RegistrarFalhaIp(string ip) => RegistrarEm(_tentativasIp, ip, MaxFalhasIp);

    public void Limpar(string email) => _tentativas.TryRemove(Chave(email), out _);
    public void LimparIp(string ip) => _tentativasIp.TryRemove(ip, out _);
}

/// Limite genérico de tentativas por IP (cadastro público, segredo de
/// monitoramento): conta tentativas numa janela e bloqueia o IP por um
/// período quando o limite é atingido.
public class TentativasPorIp
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, (int Tentativas, DateTime JanelaInicio, DateTime? BloqueadoAte)> _mapa = new();
    private readonly int _limite;
    private readonly TimeSpan _janela;

    protected TentativasPorIp(int limite, TimeSpan janela) { _limite = limite; _janela = janela; }

    public bool Bloqueado(string ip)
        => _mapa.TryGetValue(ip, out var t) && t.BloqueadoAte is DateTime ate && ate > DateTime.UtcNow;

    /// Registra uma tentativa; devolve true se o IP está bloqueado após ela.
    public bool Registrar(string ip)
    {
        var agora = DateTime.UtcNow;
        var atualizado = _mapa.AddOrUpdate(ip,
            _ => (1, agora, null),
            (_, atual) =>
            {
                if (atual.BloqueadoAte is DateTime ate && ate > agora) return atual;
                if (agora - atual.JanelaInicio > _janela) return (1, agora, null);
                var n = atual.Tentativas + 1;
                return (n, atual.JanelaInicio, n > _limite ? agora + _janela : null);
            });
        return atualizado.BloqueadoAte is DateTime b && b > agora;
    }

    public void Limpar(string ip) => _mapa.TryRemove(ip, out _);
}

/// Cadastro público de aluno: no máximo 10 cadastros por hora e IP.
public class LimiteRegistroPorIp : TentativasPorIp
{
    public LimiteRegistroPorIp() : base(10, TimeSpan.FromHours(1)) { }
}

/// Segredo de monitoramento: no máximo 10 chutes em 10 minutos por IP.
public class LimiteMonitoramentoPorIp : TentativasPorIp
{
    public LimiteMonitoramentoPorIp() : base(10, TimeSpan.FromMinutes(10)) { }
}
