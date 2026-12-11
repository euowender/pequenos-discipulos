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
    private readonly LimiteRegistroPorIp _limiteRegistro;

    public AuthController(AppDbContext db, JwtService jwt, TotpService totp, CriptografiaService cripto, Desafio2faRateLimit rateLimit, LoginRateLimit loginRateLimit, Recuperacao2faService recuperacao, AuditoriaAcessoService auditoria, LimiteRegistroPorIp limiteRegistro)
    { _db = db; _jwt = jwt; _totp = totp; _cripto = cripto; _rateLimit = rateLimit; _loginRateLimit = loginRateLimit; _recuperacao = recuperacao; _auditoria = auditoria; _limiteRegistro = limiteRegistro; }

    private const string Erro2faSomenteAdmin = "A verificação em duas etapas é apenas para contas da secretaria.";

    /// Hash fictício para gastar o mesmo tempo de BCrypt quando o e-mail
    /// não existe: sem isso, a resposta rápida denuncia que a conta não
    /// existe (enumeração de usuários pelo tempo de resposta).
    private static readonly string HashFicticio = BCrypt.Net.BCrypt.HashPassword("senha-ficticia-apenas-para-tempo-de-resposta");

    private string IpAtual => AuditoriaAcessoService.ExtrairIp(
        Request.Headers["X-Forwarded-For"].ToString(),
        Request.HttpContext.Connection.RemoteIpAddress?.ToString());

    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginRequest req)
    {
        var email = req.Email.ToLowerInvariant();
        var ip = IpAtual;
        if (_loginRateLimit.Bloqueado(email) || _loginRateLimit.BloqueadoIp(ip))
            return StatusCode(429, new { erro = "Muitas tentativas de entrada. Aguarde alguns minutos e tente novamente." });

        var usuario = await _db.Usuarios.FirstOrDefaultAsync(u => u.Email == email);
        var senhaConfere = usuario is not null
            ? BCrypt.Net.BCrypt.Verify(req.Senha, usuario.SenhaHash)
            : BCrypt.Net.BCrypt.Verify(req.Senha, HashFicticio) && false;
        if (usuario is null || !senhaConfere)
        {
            await _auditoria.RegistrarAsync(Request, email, usuario?.Papel.ToString() ?? "", "login_falha", false, usuario?.Id);
            var bloqueou = _loginRateLimit.RegistrarFalha(email) | _loginRateLimit.RegistrarFalhaIp(ip);
            if (bloqueou)
                return StatusCode(429, new { erro = "Muitas tentativas de entrada. Aguarde alguns minutos e tente novamente." });
            return Unauthorized(new { erro = "E-mail ou senha inválidos." });
        }
        _loginRateLimit.Limpar(email);
        _loginRateLimit.LimparIp(ip);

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
        // Cadastro público com teto por IP: sem isso, qualquer pessoa cria
        // contas em massa e usa o cadastro como oráculo de CPF/e-mail.
        if (_limiteRegistro.Bloqueado(IpAtual) || _limiteRegistro.Registrar(IpAtual))
            return StatusCode(429, new { erro = "Muitos cadastros seguidos. Aguarde um pouco e tente novamente, ou fale com a secretaria." });

        if (!CpfValidator.Valido(req.Cpf))
            return BadRequest(new { erro = "CPF inválido." });
        var cpf = CpfValidator.SomenteDigitos(req.Cpf);
        var email = req.Email.ToLowerInvariant();
        // Mensagem única para e-mail ou CPF já usados: dizer qual dos dois
        // existe transforma o cadastro em consulta pública de "esta criança
        // estuda aqui?" pelo CPF.
        if (await _db.Usuarios.AnyAsync(u => u.Email == email) || await _db.Alunos.AnyAsync(a => a.Cpf == cpf))
        {
            await _auditoria.RegistrarAsync(Request, email, "Aluno", "registro_falha", false);
            return Conflict(new { erro = "Não foi possível concluir o cadastro com esses dados. Confira as informações ou fale com a secretaria." });
        }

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
        var (usuarioId, _) = validado.Value;
        var chaveLimite = usuarioId.ToString();
        if (_rateLimit.Bloqueado(chaveLimite)) return StatusCode(429, new { erro = "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
        var usuario = await _db.Usuarios.FindAsync(usuarioId);
        if (usuario is not null && usuario.Papel != Papel.Admin) return StatusCode(403, new { erro = Erro2faSomenteAdmin });
        if (usuario is null || usuario.TotpSecretCriptografado is null)
            return BadRequest(new { erro = "Configure o 2FA antes de ativar." });
        if (usuario.TotpAtivado) return Conflict(new { erro = "O 2FA já está ativado." });

        var segredo = _cripto.Descriptografar(usuario.TotpSecretCriptografado);
        if (!_totp.Validar(segredo, req.Codigo, DateTimeOffset.UtcNow))
        {
            await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_falha", false, usuario.Id);
            if (_rateLimit.RegistrarErro(chaveLimite)) return StatusCode(429, new { erro = "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
            return Unauthorized(new { erro = "Código inválido." });
        }
        usuario.TotpAtivado = true;
        await _db.SaveChangesAsync();
        _rateLimit.Limpar(chaveLimite);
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
        var (usuarioId, _) = validado.Value;
        var chaveLimite = usuarioId.ToString();
        if (_rateLimit.Bloqueado(chaveLimite)) return StatusCode(429, new { erro = "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
        var usuario = await _db.Usuarios.FindAsync(usuarioId);
        if (usuario is not null && usuario.Papel != Papel.Admin) return StatusCode(403, new { erro = Erro2faSomenteAdmin });
        if (usuario is null || !usuario.TotpAtivado || usuario.TotpSecretCriptografado is null)
            return BadRequest(new { erro = "2FA não configurado para esta conta." });

        var segredo = _cripto.Descriptografar(usuario.TotpSecretCriptografado);
        if (!_totp.Validar(segredo, req.Codigo, DateTimeOffset.UtcNow))
        {
            await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_falha", false, usuario.Id);
            if (_rateLimit.RegistrarErro(chaveLimite)) return StatusCode(429, new { erro = "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
            return Unauthorized(new { erro = "Código inválido." });
        }
        _rateLimit.Limpar(chaveLimite);
        await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_verificar", true, usuario.Id);
        return Ok(new { token = _jwt.GerarTokenAcesso(usuario), nome = usuario.Nome, papel = usuario.Papel.ToString() });
    }

    /// Entra com um código de recuperação (uso único) quando o autenticador foi perdido.
    [HttpPost("2fa/recuperar")]
    public async Task<IActionResult> Recuperar2fa(Recuperar2faRequest req)
    {
        var validado = _jwt.ValidarDesafio(req.DesafioToken);
        if (validado is null) return Unauthorized(new { erro = "Desafio expirado ou inválido. Faça login novamente." });
        var (usuarioId, _) = validado.Value;
        var chaveLimite = usuarioId.ToString();
        if (_rateLimit.Bloqueado(chaveLimite)) return StatusCode(429, new { erro = "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
        var usuario = await _db.Usuarios.FindAsync(usuarioId);
        if (usuario is not null && usuario.Papel != Papel.Admin) return StatusCode(403, new { erro = Erro2faSomenteAdmin });
        if (usuario is null || !usuario.TotpAtivado)
            return BadRequest(new { erro = "2FA não configurado para esta conta." });

        if (!await _recuperacao.ConsumirAsync(usuario.Id, req.CodigoRecuperacao))
        {
            await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "2fa_falha", false, usuario.Id);
            if (_rateLimit.RegistrarErro(chaveLimite)) return StatusCode(429, new { erro = "Muitas tentativas. Aguarde alguns minutos e tente novamente." });
            return Unauthorized(new { erro = "Código de recuperação inválido ou já utilizado." });
        }
        _rateLimit.Limpar(chaveLimite);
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

    /// Troca a própria senha confirmando a atual. Sobe a versão do token:
    /// sessões abertas com a senha antiga param de valer na hora.
    [Authorize]
    [HttpPost("trocar-senha")]
    public async Task<IActionResult> TrocarSenha(TrocarSenhaRequest req)
    {
        var id = int.Parse(User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")!.Value);
        var usuario = await _db.Usuarios.FindAsync(id);
        if (usuario is null) return NotFound(new { erro = "Usuário não encontrado." });
        if (!BCrypt.Net.BCrypt.Verify(req.SenhaAtual, usuario.SenhaHash))
        {
            await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "trocar_senha_falha", false, usuario.Id);
            return Unauthorized(new { erro = "A senha atual não confere." });
        }
        if (BCrypt.Net.BCrypt.Verify(req.NovaSenha, usuario.SenhaHash))
            return BadRequest(new { erro = "A nova senha precisa ser diferente da atual." });
        usuario.SenhaHash = BCrypt.Net.BCrypt.HashPassword(req.NovaSenha);
        usuario.TokenVersao++;
        await _db.SaveChangesAsync();
        await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "trocar_senha", true, usuario.Id);
        return Ok(new { token = _jwt.GerarTokenAcesso(usuario), nome = usuario.Nome, papel = usuario.Papel.ToString() });
    }

    /// Sair de verdade: invalida os tokens já emitidos para esta conta
    /// (a versão sobe), em vez de só apagar o token do navegador.
    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var id = int.Parse(User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value ?? User.FindFirst("sub")!.Value);
        var usuario = await _db.Usuarios.FindAsync(id);
        if (usuario is null) return NotFound(new { erro = "Usuário não encontrado." });
        usuario.TokenVersao++;
        await _db.SaveChangesAsync();
        await _auditoria.RegistrarAsync(Request, usuario.Email, usuario.Papel.ToString(), "logout", true, usuario.Id);
        return Ok(new { ok = true });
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
