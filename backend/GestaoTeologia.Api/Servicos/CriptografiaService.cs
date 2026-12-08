using System.Security.Cryptography;
using System.Text;

namespace GestaoTeologia.Api.Servicos;

/// Criptografa segredos TOTP com AES-256-GCM. Formato: v1:base64(iv+tag+ciphertext).
/// Chave: variável APP_ENCRYPTION_KEY (Base64 de 32 bytes). Sem ela, deriva do segredo JWT via SHA-256 (documentado no README).
public class CriptografiaService
{
    private readonly byte[] _chave;

    public CriptografiaService(IConfiguration config)
    {
        var chaveEnv = config["APP_ENCRYPTION_KEY"];
        if (!string.IsNullOrWhiteSpace(chaveEnv))
        {
            _chave = Convert.FromBase64String(chaveEnv);
            if (_chave.Length != 32) throw new InvalidOperationException("APP_ENCRYPTION_KEY deve ser Base64 de 32 bytes.");
        }
        else
        {
            var jwt = config["Jwt:Secret"] ?? throw new InvalidOperationException("Jwt:Secret não configurado.");
            _chave = SHA256.HashData(Encoding.UTF8.GetBytes(jwt));
        }
    }

    public string Criptografar(string textoPlano)
    {
        var iv = RandomNumberGenerator.GetBytes(12);
        var plano = Encoding.UTF8.GetBytes(textoPlano);
        var cifrado = new byte[plano.Length];
        var tag = new byte[16];
        using var aes = new AesGcm(_chave, 16);
        aes.Encrypt(iv, plano, cifrado, tag);
        var pacote = iv.Concat(tag).Concat(cifrado).ToArray();
        return "v1:" + Convert.ToBase64String(pacote);
    }

    public string Descriptografar(string textoCriptografado)
    {
        if (!textoCriptografado.StartsWith("v1:")) throw new FormatException("Formato de segredo não suportado.");
        var pacote = Convert.FromBase64String(textoCriptografado[3..]);
        var iv = pacote[..12]; var tag = pacote[12..28]; var cifrado = pacote[28..];
        var plano = new byte[cifrado.Length];
        using var aes = new AesGcm(_chave, 16);
        aes.Decrypt(iv, cifrado, tag, plano);
        return Encoding.UTF8.GetString(plano);
    }
}
