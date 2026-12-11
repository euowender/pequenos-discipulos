using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Dtos;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly JwtService _jwt;
    private readonly TotpService _totp;
    private readonly CriptografiaService _cripto;
    private readonly Desafio2faRateLimit _rateLimit;
    private readonly LoginRateLimit _loginRateLimit;
    private readonly Recuperacao2faService _recuperacao;
    private readonly AuditoriaAcessoService _auditoria;

    public AuthController(AppDbContext db, JwtService jwt, TotpService totp, CriptografiaService cripto, Desafio2faRateLimit rateLimit, LoginRateLimit loginRateLimit, Recuperacao2faService recuperacao, AuditoriaAcessoService auditoria)
    { _db = db; _jwt = jwt; _totp = totp; _cripto = cripto; _rateLimit = rateLimit; _loginRateLimit = loginRateLimit; _recuperacao = recuperacao; _auditoria = auditoria; }

    private const string Erro2faSomenteAdmin = "A verificação em duas etapas é apenas para contas da secretaria.";

    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginRequest req)
    {
        var email = req.Email.ToLowerInvariant();
        if (_loginRateLimit.Bloqueado(email))
            return StatusCode(429, new { erro = "Muitas tentativas de entrada. Aguarde alguns minutos e tente novamente." });

        var usuario = await _db.Usuarios.FirstOrDefaultAsync(u => u.Email == email);
        if (usuario is null || !BCrypt.Net.BCrypt.Verify(req.Senha, usuario.SenhaHash))
        {
            await _auditoria.RegistrarAsync(Request, email, usuario?.Papel.ToString() ?? "", "login_falha", false, usuario?.Id);
            if (_loginRateLimit.RegistrarFalha(email))
                return StatusCode(429, new { erro = "Muitas tentativas de entrada. Aguarde alguns minutos e tente novamente." });
            return Unauthorized(new { erro = "E-mail ou senha inválidos." });
        }
        _loginRateLimit.Limpar(email);

        // 2FA é apenas para a secretaria (Admin). Professor e Aluno entram direto.
        if (usuario.Papel != Papel.Admin)
        {
            await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "login", true, usuario.Id);
            return Ok(new { token = _jwt.GerarTokenAcesso(usuario), nome = usuario.Nome, papel = usuario.Papel.ToString() });
        }

        var desafio = _jwt.GerarTokenDesafio2fa(usuario);
        if (!usuario.TotpAtivado)
            return Ok(new { requerConfigurar2fa = true, desafioToken = desafio });
        return Ok(new { requer2fa = true, desafioToken = desafio });
    }

    [HttpPost("registro-aluno")]
    public async Task<IActionResult> RegistroAluno(RegistroAlunoRequest req)
    {
        if (!CpfValidator.Valido(req.Cpf))
            return BadRequest(new { erro = "CPF inválido." });
        var cpf = CpfValidator.SomenteDigitos(req.Cpf);
        var email = req.Email.ToLowerInvariant();
        if (await _db.Usuarios.AnyAsync(u => u.Email == email))
            return Conflict(new { erro = "Já existe uma conta com este e-mail." });
        if (await _db.Alunos.AnyAsync(a => a.Cpf == cpf))
            return Conflict(new { erro = "Já existe um aluno com este CPF." });

        var aluno = new Aluno { Nome = req.Nome, Cpf = cpf, Email = email, Telefone = req.Telefone, DataNascimento = req.DataNascimento };
        _db.Alunos.Add(aluno);
        await _db.SaveChangesAsync();
        var usuario = new Usuario { Nome = req.Nome, Email = email, SenhaHash = BCrypt.Net.BCrypt.HashPassword(req.Senha), Papel = Papel.Aluno, AlunoId = aluno.Id };
        _db.Usuarios.Add(usuario);
        await _db.SaveChangesAsync();
        await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "registro", true, usuario.Id);
        return StatusCode(201, new { alunoId = aluno.Id, token = _jwt.GerarTokenAcesso(usuario), nome = usuario.Nome, papel = usuario.Papel.ToString() });
    }

    /// Gera um novo segredo TOTP (ainda não ativado) e devolve QR (otpauth) + chave manual.
    [HttpPost("2fa/configurar")]
    public async Task<IActionResult> Configurar2fa(Verificar2faRequest req)
    {
        var validado = _jwt.ValidarDesafio(req.DesafioToken);
        if (validado is null) return Unauthorized(new { erro = "Desafio expirado ou inválido. Faça login novamente." });
        var usuario = await _db.Usuarios.FindAsync(validado.Value.UsuarioId);
        if (usuario is null) return Unauthorized(new { erro = "Usuário não encontrado." });
        if (usuario.Papel != Papel.Admin) return StatusCode(403, new { erro = Erro2faSomenteAdmin });
        if (usuario.TotpAtivado) return Conflict(new { erro = "O 2FA já está ativado para esta conta." });

        var segredo = _totp.GerarSegredoBase32();
        usuario.TotpSecretCriptografado = _cripto.Criptografar(segredo);
        await _db.SaveChangesAsync();
        return Ok(new { segredoManual = segredo, otpauthUrl = _totp.MontarOtpauthUrl(segredo, usuario.Email) });
    }

    /// Ativa o 2FA após confirmar um código válido.
    [HttpPost("2fa/ativar")]
    public async Task<IActionResult> Ativar2fa(Verificar2faRequest req)
    {
        var validado = _jwt.ValidarDesafio(req.DesafioToken);
        if (validado is null) return Unauthorized(new { erro = "Desafio expirado ou inválido. Faça login novamente." });
        var (usuarioId, jti) = validado.Value;
        if (_rateLimit.Bloqueado(jti)) return StatusCode(429, new { erro = "Muitas tentativas. Faça login novamente." });
        var usuario = await _db.Usuarios.FindAsync(usuarioId);
        if (usuario is not null && usuario.Papel != Papel.Admin) return StatusCode(403, new { erro = Erro2faSomenteAdmin });
        if (usuario is null || usuario.TotpSecretCriptografado is null)
            return BadRequest(new { erro = "Configure o 2FA antes de ativar." });
        if (usuario.TotpAtivado) return Conflict(new { erro = "O 2FA já está ativado." });

        var segredo = _cripto.Descriptografar(usuario.TotpSecretCriptografado);
        if (!_totp.Validar(segredo, req.Codigo, DateTimeOffset.UtcNow))
        {
            await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_falha", false, usuario.Id);
            if (_rateLimit.RegistrarErro(jti)) return StatusCode(429, new { erro = "Muitas tentativas. Faça login novamente." });
            return Unauthorized(new { erro = "Código inválido." });
        }
        usuario.TotpAtivado = true;
        await _db.SaveChangesAsync();
        _rateLimit.Limpar(jti);
        await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_ativar", true, usuario.Id);
        // Códigos de recuperação: mostrados uma única vez, para o caso de perder o autenticador.
        var codigosRecuperacao = await _recuperacao.GerarNovosAsync(usuario.Id);
        return Ok(new { token = _jwt.GerarTokenAcesso(usuario), nome = usuario.Nome, papel = usuario.Papel.ToString(), codigosRecuperacao });
    }

    /// Verifica o código nos logins seguintes.
    [HttpPost("2fa/verificar")]
    public async Task<IActionResult> Verificar2fa(Verificar2faRequest req)
    {
        var validado = _jwt.ValidarDesafio(req.DesafioToken);
        if (validado is null) return Unauthorized(new { erro = "Desafio expirado ou inválido. Faça login novamente." });
        var (usuarioId, jti) = validado.Value;
        if (_rateLimit.Bloqueado(jti)) return StatusCode(429, new { erro = "Muitas tentativas. Faça login novamente." });
        var usuario = await _db.Usuarios.FindAsync(usuarioId);
        if (usuario is not null && usuario.Papel != Papel.Admin) return StatusCode(403, new { erro = Erro2faSomenteAdmin });
        if (usuario is null || !usuario.TotpAtivado || usuario.TotpSecretCriptografado is null)
            return BadRequest(new { erro = "2FA não configurado para esta conta." });

        var segredo = _cripto.Descriptografar(usuario.TotpSecretCriptografado);
        if (!_totp.Validar(segredo, req.Codigo, DateTimeOffset.UtcNow))
        {
            await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_falha", false, usuario.Id);
            if (_rateLimit.RegistrarErro(jti)) return StatusCode(429, new { erro = "Muitas tentativas. Faça login novamente." });
            return Unauthorized(new { erro = "Código inválido." });
        }
        _rateLimit.Limpar(jti);
        await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_verificar", true, usuario.Id);
        return Ok(new { token = _jwt.GerarTokenAcesso(usuario), nome = usuario.Nome, papel = usuario.Papel.ToString() });
    }

    /// Entra com um código de recuperação (uso único) quando o autenticador foi perdido.
    [HttpPost("2fa/recuperar")]
    public async Task<IActionResult> Recuperar2fa(Recuperar2faRequest req)
    {
        var validado = _jwt.ValidarDesafio(req.DesafioToken);
        if (validado is null) return Unauthorized(new { erro = "Desafio expirado ou inválido. Faça login novamente." });
        var (usuarioId, jti) = validado.Value;
        if (_rateLimit.Bloqueado(jti)) return StatusCode(429, new { erro = "Muitas tentativas. Faça login novamente." });
        var usuario = await _db.Usuarios.FindAsync(usuarioId);
        if (usuario is not null && usuario.Papel != Papel.Admin) return StatusCode(403, new { erro = Erro2faSomenteAdmin });
        if (usuario is null || !usuario.TotpAtivado)
            return BadRequest(new { erro = "2FA não configurado para esta conta." });

        if (!await _recuperacao.ConsumirAsync(usuario.Id, req.CodigoRecuperacao))
        {
            await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_falha", false, usuario.Id);
            if (_rateLimit.RegistrarErro(jti)) return StatusCode(429, new { erro = "Muitas tentativas. Faça login novamente." });
            return Unauthorized(new { erro = "Código de recuperação inválido ou já utilizado." });
        }
        _rateLimit.Limpar(jti);
        await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_recuperar", true, usuario.Id);
        return Ok(new
        {
            token = _jwt.GerarTokenAcesso(usuario),
            nome = usuario.Nome,
            papel = usuario.Papel.ToString(),
            codigosRestantes = await _recuperacao.RestantesAsync(usuario.Id),
        });
    }

    /// Quantos códigos de recuperação ainda não foram usados.
    [Authorize(Roles = "Admin")]
    [HttpGet("2fa/codigos-restantes")]
    public async Task<IActionResult> CodigosRestantes()
    {
        var id = int.Parse(User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")!.Value);
        return Ok(new { restantes = await _recuperacao.RestantesAsync(id) });
    }

    /// Gera um conjunto novo de códigos (invalida os anteriores), confirmando com o código do autenticador.
    [Authorize(Roles = "Admin")]
    [HttpPost("2fa/codigos-regenerar")]
    public async Task<IActionResult> RegenerarCodigos(RegenerarCodigosRequest req)
    {
        var id = int.Parse(User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")!.Value);
        var usuario = await _db.Usuarios.FindAsync(id);
        if (usuario is null || !usuario.TotpAtivado || usuario.TotpSecretCriptografado is null)
            return BadRequest(new { erro = "2FA não configurado para esta conta." });
        var segredo = _cripto.Descriptografar(usuario.TotpSecretCriptografado);
        if (!_totp.Validar(segredo, req.Codigo, DateTimeOffset.UtcNow))
            return Unauthorized(new { erro = "Código inválido." });
        var codigosRecuperacao = await _recuperacao.GerarNovosAsync(usuario.Id);
        return Ok(new { codigosRecuperacao });
    }

    [Authorize]
    [HttpGet("eu")]
    public async Task<IActionResult> Eu()
    {
        var id = int.Parse(User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")!.Value);
        var u = await _db.Usuarios.FindAsync(id);
        if (u is null) return NotFound();
        return Ok(new { id = u.Id, nome = u.Nome, email = u.Email, papel = u.Papel.ToString(), alunoId = u.AlunoId, professorId = u.ProfessorId, totpAtivado = u.TotpAtivado });
    }
}
