using System.Security.Cryptography;

namespace GestaoTeologia.Api.Servicos;

/// TOTP (RFC 6238/4226): HMAC-SHA1, passo de 30s, 6 dígitos, janela ±1.
public class TotpService
{
    private const int PassoSegundos = 30;
    private const int Digitos = 6;

    public string GerarSegredoBase32()
    {
        var bytes = RandomNumberGenerator.GetBytes(20); // 160 bits
        return Base32Codificar(bytes);
    }

    public string GerarCodigo(string segredoBase32, DateTimeOffset momento)
    {
        var contador = momento.ToUnixTimeSeconds() / PassoSegundos;
        return CodigoParaContador(Base32Decodificar(segredoBase32), contador);
    }

    public bool Validar(string segredoBase32, string codigo, DateTimeOffset momento)
    {
        if (string.IsNullOrWhiteSpace(codigo) || codigo.Length != Digitos || !codigo.All(char.IsDigit))
            return false;
        var chave = Base32Decodificar(segredoBase32);
        var contador = momento.ToUnixTimeSeconds() / PassoSegundos;
        var ok = false;
        for (var delta = -1; delta <= 1; delta++)
        {
            var esperado = CodigoParaContador(chave, contador + delta);
            // comparação em tempo constante
            ok |= CryptographicOperations.FixedTimeEquals(
                System.Text.Encoding.ASCII.GetBytes(esperado),
                System.Text.Encoding.ASCII.GetBytes(codigo));
        }
        return ok;
    }

    public string MontarOtpauthUrl(string segredoBase32, string email, string emissor = "Pequenos Discípulos")
        => $"otpauth://totp/{Uri.EscapeDataString(emissor)}:{Uri.EscapeDataString(email)}?secret={segredoBase32}&issuer={Uri.EscapeDataString(emissor)}&digits={Digitos}&period={PassoSegundos}";

    private static string CodigoParaContador(byte[] chave, long contador)
    {
        var contadorBytes = BitConverter.GetBytes(contador);
        if (BitConverter.IsLittleEndian) Array.Reverse(contadorBytes);
        using var hmac = new HMACSHA1(chave);
        var hash = hmac.ComputeHash(contadorBytes);
        var offset = hash[^1] & 0x0F;
        var binario = ((hash[offset] & 0x7F) << 24) | ((hash[offset + 1] & 0xFF) << 16) | ((hash[offset + 2] & 0xFF) << 8) | (hash[offset + 3] & 0xFF);
        var codigo = binario % 1_000_000;
        return codigo.ToString("D6");
    }

    private const string Alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    public static string Base32Codificar(byte[] dados)
    {
        var resultado = new System.Text.StringBuilder();
        var buffer = 0; var bits = 0;
        foreach (var b in dados)
        {
            buffer = (buffer << 8) | b; bits += 8;
            while (bits >= 5) { bits -= 5; resultado.Append(Alfabeto[(buffer >> bits) & 31]); }
        }
        if (bits > 0) resultado.Append(Alfabeto[(buffer << (5 - bits)) & 31]);
        return resultado.ToString();
    }

    public static byte[] Base32Decodificar(string texto)
    {
        var limpo = texto.Trim().TrimEnd('=').ToUpperInvariant();
        var bytes = new List<byte>();
        var buffer = 0; var bits = 0;
        foreach (var c in limpo)
        {
            var valor = Alfabeto.IndexOf(c);
            if (valor < 0) throw new FormatException("Segredo Base32 inválido.");
            buffer = (buffer << 5) | valor; bits += 5;
            if (bits >= 8) { bits -= 8; bytes.Add((byte)((buffer >> bits) & 0xFF)); }
        }
        return bytes.ToArray();
    }
}
