using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Servicos;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace GestaoTeologia.Tests;

public class CpfTests
{
    [Theory]
    [InlineData("52998224725", true)]
    [InlineData("529.982.247-25", true)]
    [InlineData("39053344705", true)]
    [InlineData("14538206717", true)]
    [InlineData("11111111111", false)]
    [InlineData("00000000000", false)]
    [InlineData("52998224726", false)]
    [InlineData("123", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    [InlineData("5299822472a", false)]
    public void Cpf_ValidaDigitosVerificadores(string? cpf, bool esperado)
        => Assert.Equal(esperado, CpfValidator.Valido(cpf));
}

public class MediaTests
{
    [Fact]
    public void Media_PonderadaProvaETrabalho()
    {
        var media = MediaService.Calcular(new[] { (TipoNota.Prova, 8.0m), (TipoNota.Trabalho, 10.0m) });
        Assert.Equal(8.8m, media);
    }

    [Fact]
    public void Media_SoProvas_UsaMediaSimples()
    {
        var media = MediaService.Calcular(new[] { (TipoNota.Prova, 6m), (TipoNota.Prova, 8m) });
        Assert.Equal(7m, media);
    }

    [Fact]
    public void Media_SoTrabalhos_UsaMediaSimples()
    {
        var media = MediaService.Calcular(new[] { (TipoNota.Trabalho, 9m) });
        Assert.Equal(9m, media);
    }

    [Fact]
    public void Media_SemNotas_Nula() => Assert.Null(MediaService.Calcular(Array.Empty<(TipoNota, decimal)>()));

    [Fact]
    public void Media_VariasProvasEUmTrabalho()
    {
        var media = MediaService.Calcular(new[] { (TipoNota.Prova, 6m), (TipoNota.Prova, 8m), (TipoNota.Trabalho, 10m) });
        Assert.Equal(8.2m, media); // 7*0.6 + 10*0.4
    }
}

public class TotpTests
{
    private readonly TotpService _totp = new();

    [Fact]
    public void Totp_VetorRfc4226()
    {
        // Segredo ASCII "12345678901234567890" (RFC 4226): contador 0 -> 755224, contador 1 -> 287082
        var segredo = TotpService.Base32Codificar(System.Text.Encoding.ASCII.GetBytes("12345678901234567890"));
        Assert.Equal("755224", _totp.GerarCodigo(segredo, DateTimeOffset.FromUnixTimeSeconds(0)));
        Assert.Equal("287082", _totp.GerarCodigo(segredo, DateTimeOffset.FromUnixTimeSeconds(30)));
        Assert.Equal("359152", _totp.GerarCodigo(segredo, DateTimeOffset.FromUnixTimeSeconds(60)));
    }

    [Fact]
    public void Totp_ValidaCodigoAtual()
    {
        var segredo = _totp.GerarSegredoBase32();
        var agora = DateTimeOffset.UtcNow;
        Assert.True(_totp.Validar(segredo, _totp.GerarCodigo(segredo, agora), agora));
    }

    [Fact]
    public void Totp_AceitaJanelaAnterior()
    {
        var segredo = _totp.GerarSegredoBase32();
        var agora = DateTimeOffset.UtcNow;
        var codigoAnterior = _totp.GerarCodigo(segredo, agora.AddSeconds(-30));
        Assert.True(_totp.Validar(segredo, codigoAnterior, agora));
    }

    [Fact]
    public void Totp_RejeitaCodigoErrado()
    {
        var segredo = _totp.GerarSegredoBase32();
        var agora = DateTimeOffset.UtcNow;
        var certo = _totp.GerarCodigo(segredo, agora);
        var errado = certo == "000000" ? "111111" : "000000";
        Assert.False(_totp.Validar(segredo, errado, agora));
    }

    [Theory]
    [InlineData("12345")]
    [InlineData("1234567")]
    [InlineData("abcdef")]
    [InlineData("")]
    public void Totp_RejeitaFormatoInvalido(string codigo)
        => Assert.False(_totp.Validar(_totp.GerarSegredoBase32(), codigo, DateTimeOffset.UtcNow));

    [Fact]
    public void Totp_SegredoTem160Bits()
    {
        var segredo = _totp.GerarSegredoBase32();
        Assert.Equal(20, TotpService.Base32Decodificar(segredo).Length);
    }

    [Fact]
    public void Totp_OtpauthContemSegredoEEmissor()
    {
        var url = _totp.MontarOtpauthUrl("ABC234", "maria@teologia.local");
        Assert.Contains("secret=ABC234", url);
        Assert.Contains("Pequenos", url);
        Assert.StartsWith("otpauth://totp/", url);
    }

    [Fact]
    public void Base32_RoundTrip()
    {
        var dados = new byte[] { 1, 2, 3, 250, 251, 252, 0, 99 };
        Assert.Equal(dados, TotpService.Base32Decodificar(TotpService.Base32Codificar(dados)));
    }
}

public class CriptografiaTests
{
    private static CriptografiaService Criar(string? chave = null)
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Jwt:Secret"] = "segredo-de-teste-com-mais-de-32-caracteres!",
            ["APP_ENCRYPTION_KEY"] = chave,
        }).Build();
        return new CriptografiaService(config);
    }

    [Fact]
    public void Cripto_RoundTrip()
    {
        var c = Criar();
        var cifrado = c.Criptografar("JBSWY3DPEHPK3PXP");
        Assert.StartsWith("v1:", cifrado);
        Assert.Equal("JBSWY3DPEHPK3PXP", c.Descriptografar(cifrado));
    }

    [Fact]
    public void Cripto_IvAleatorio_GeraTextosDiferentes()
    {
        var c = Criar();
        Assert.NotEqual(c.Criptografar("abc"), c.Criptografar("abc"));
    }

    [Fact]
    public void Cripto_ComChaveDedicada_RoundTrip()
    {
        var chave = Convert.ToBase64String(new byte[32]);
        var c = Criar(chave);
        Assert.Equal("segredo", c.Descriptografar(c.Criptografar("segredo")));
    }

    [Fact]
    public void Cripto_ChaveInvalida_Lanca()
        => Assert.ThrowsAny<Exception>(() => Criar(Convert.ToBase64String(new byte[10])));

    [Fact]
    public void Cripto_TextoAdulterado_Lanca()
    {
        var c = Criar();
        var cifrado = c.Criptografar("segredo");
        var adulterado = cifrado[..^4] + "AAAA";
        Assert.ThrowsAny<Exception>(() => c.Descriptografar(adulterado));
    }
}

public class JwtTests
{
    private static JwtService Criar()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        { ["Jwt:Secret"] = "segredo-de-teste-com-mais-de-32-caracteres!" }).Build();
        return new JwtService(config);
    }

    [Fact]
    public void Desafio_Valido_RetornaUsuarioEJti()
    {
        var jwt = Criar();
        var token = jwt.GerarTokenDesafio2fa(new Usuario { Id = 42 });
        var v = jwt.ValidarDesafio(token);
        Assert.NotNull(v);
        Assert.Equal(42, v!.Value.UsuarioId);
        Assert.NotEmpty(v.Value.Jti);
    }

    [Fact]
    public void TokenDeAcesso_NaoServeComoDesafio()
    {
        var jwt = Criar();
        var acesso = jwt.GerarTokenAcesso(new Usuario { Id = 1, Nome = "A", Email = "a@a.local", Papel = Papel.Admin });
        Assert.Null(jwt.ValidarDesafio(acesso));
    }

    [Fact]
    public void TokenAdulterado_Invalido()
    {
        var jwt = Criar();
        var token = jwt.GerarTokenDesafio2fa(new Usuario { Id = 1 });
        Assert.Null(jwt.ValidarDesafio(token + "x"));
    }
}

public class RateLimitTests
{
    [Fact]
    public void RateLimit_BloqueiaApos5Erros()
    {
        var rl = new Desafio2faRateLimit();
        for (var i = 0; i < 5; i++) Assert.False(rl.RegistrarErro("jti1"));
        Assert.True(rl.RegistrarErro("jti1"));
        Assert.True(rl.Bloqueado("jti1"));
    }

    [Fact]
    public void RateLimit_DesafiosIndependentes()
    {
        var rl = new Desafio2faRateLimit();
        for (var i = 0; i < 6; i++) rl.RegistrarErro("a");
        Assert.False(rl.Bloqueado("b"));
    }

    [Fact]
    public void RateLimit_LimparReseta()
    {
        var rl = new Desafio2faRateLimit();
        for (var i = 0; i < 6; i++) rl.RegistrarErro("a");
        rl.Limpar("a");
        Assert.False(rl.Bloqueado("a"));
        Assert.Equal(0, rl.Erros("a"));
    }
}

public class StatusMensalidadeTests
{
    [Fact]
    public void PendenteVencida_ViraVencida()
    {
        var m = new Mensalidade { Status = StatusMensalidade.Pendente, Vencimento = new DateOnly(2026, 1, 10) };
        Assert.Equal(StatusMensalidade.Vencida, MensalidadeService.StatusEfetivo(m, new DateOnly(2026, 1, 11)));
    }

    [Fact]
    public void PendenteNoVencimento_ContinuaPendente()
    {
        var m = new Mensalidade { Status = StatusMensalidade.Pendente, Vencimento = new DateOnly(2026, 1, 10) };
        Assert.Equal(StatusMensalidade.Pendente, MensalidadeService.StatusEfetivo(m, new DateOnly(2026, 1, 10)));
    }

    [Fact]
    public void Paga_NuncaViraVencida()
    {
        var m = new Mensalidade { Status = StatusMensalidade.Paga, Vencimento = new DateOnly(2020, 1, 1) };
        Assert.Equal(StatusMensalidade.Paga, MensalidadeService.StatusEfetivo(m, new DateOnly(2026, 1, 1)));
    }
}

public class BoletoDocumentoTests
{
    [Fact]
    public void Boleto_ContemDadosEAvisoDeDocumentoInterno()
    {
        var m = new Mensalidade
        {
            CompetenciaAno = 2026, CompetenciaMes = 3, Valor = 180m, Vencimento = new DateOnly(2026, 3, 10),
            Matricula = new Matricula { Aluno = new Aluno { Nome = "Maria Clara Santos", Cpf = "52998224725" }, Turma = new Turma { Curso = new Curso { Nome = "Teologia Ministerial" } } },
        };
        var html = BoletoDocumento.GerarHtml(m);
        Assert.Contains("Maria Clara Santos", html);
        Assert.Contains("documento interno", html);
        Assert.Contains("sem integração bancária", html);
        Assert.Contains("03/2026", html);
    }
}
