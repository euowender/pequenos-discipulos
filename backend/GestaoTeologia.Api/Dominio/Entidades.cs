namespace GestaoTeologia.Api.Dominio;

public enum Papel { Admin, Professor, Aluno }
public enum StatusMatricula { Ativa, Trancada, Concluida }
public enum TipoNota { Prova, Trabalho }
public enum StatusMensalidade { Pendente, Paga, Vencida, Cancelada }
public enum FormaPagamento { Pix, Dinheiro, Transferencia, Outro }
public enum TipoEvento { AulaEspecial, Apresentacao, Cultinho, ReuniaoPais, Outro }
public enum TipoMaterial { Pdf, Link, Video, Outro }

public class Usuario
{
    public int Id { get; set; }
    public string Nome { get; set; } = "";
    public string Email { get; set; } = "";
    public string SenhaHash { get; set; } = "";
    public Papel Papel { get; set; }
    public int? AlunoId { get; set; }
    public Aluno? Aluno { get; set; }
    public int? ProfessorId { get; set; }
    public Professor? Professor { get; set; }
    public string? TotpSecretCriptografado { get; set; }
    public bool TotpAtivado { get; set; }
    /// Versão do token: sobe a cada troca de senha/logout e invalida os
    /// tokens emitidos antes (o claim "tv" precisa bater com este valor).
    public int TokenVersao { get; set; }
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
}

/// Registro de auditoria de acesso: cada login bem-sucedido e cada tentativa
/// falha viram uma linha, para o monitoramento avisar o dono quando uma das
/// contas entrar. Guarda o IP de origem (primeiro endereço do
/// X-Forwarded-For, para enxergar o visitante atrás do proxy da Vercel) e o
/// navegador resumido; nenhum dado sensível além disso.
public class RegistroAcesso
{
    public int Id { get; set; }
    public int? UsuarioId { get; set; }
    public Usuario? Usuario { get; set; }
    public string Email { get; set; } = "";
    public string Papel { get; set; } = "";
    /// login, login_falha, 2fa_verificar, 2fa_ativar, 2fa_recuperar, 2fa_falha, registro
    public string Tipo { get; set; } = "";
    public bool Sucesso { get; set; }
    public string Ip { get; set; } = "";
    public string AgenteUsuario { get; set; } = "";
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
}

/// Código de recuperação do 2FA (apenas secretaria): guardado como hash SHA-256,
/// de uso único. Permite entrar se o aplicativo autenticador for perdido.
public class CodigoRecuperacao2fa
{
    public int Id { get; set; }
    public int UsuarioId { get; set; }
    public Usuario? Usuario { get; set; }
    public string Hash { get; set; } = "";
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
    public DateTime? UsadoEm { get; set; }
}

public class Aluno
{
    public int Id { get; set; }
    public string Nome { get; set; } = "";
    public string Cpf { get; set; } = "";
    public string Email { get; set; } = "";
    public string Telefone { get; set; } = "";
    public DateOnly DataNascimento { get; set; }
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
}

public class Professor
{
    public int Id { get; set; }
    public string Nome { get; set; } = "";
    public string Email { get; set; } = "";
}

public class Curso
{
    public int Id { get; set; }
    public string Nome { get; set; } = "";
    public string Descricao { get; set; } = "";
    public int CargaHoraria { get; set; }
    public decimal ValorMensalidade { get; set; }
}

public class Turma
{
    public int Id { get; set; }
    public string Nome { get; set; } = "";
    public string Periodo { get; set; } = "";
    public int CursoId { get; set; }
    public Curso? Curso { get; set; }
    public int ProfessorId { get; set; }
    public Professor? Professor { get; set; }
}

public class Disciplina
{
    public int Id { get; set; }
    public string Nome { get; set; } = "";
    public int TurmaId { get; set; }
    public Turma? Turma { get; set; }
}

public class Matricula
{
    public int Id { get; set; }
    public int AlunoId { get; set; }
    public Aluno? Aluno { get; set; }
    public int TurmaId { get; set; }
    public Turma? Turma { get; set; }
    public StatusMatricula Status { get; set; } = StatusMatricula.Ativa;
    public DateOnly DataMatricula { get; set; }
    public int DiaVencimento { get; set; } = 10;
}

public class Nota
{
    public int Id { get; set; }
    public int DisciplinaId { get; set; }
    public Disciplina? Disciplina { get; set; }
    public int AlunoId { get; set; }
    public Aluno? Aluno { get; set; }
    public TipoNota Tipo { get; set; }
    public decimal Valor { get; set; }
    public DateOnly Data { get; set; }
}

public class Frequencia
{
    public int Id { get; set; }
    public int DisciplinaId { get; set; }
    public Disciplina? Disciplina { get; set; }
    public int AlunoId { get; set; }
    public Aluno? Aluno { get; set; }
    public DateOnly Data { get; set; }
    public bool Presente { get; set; }
}

public class Mensalidade
{
    public int Id { get; set; }
    public int MatriculaId { get; set; }
    public Matricula? Matricula { get; set; }
    public int CompetenciaAno { get; set; }
    public int CompetenciaMes { get; set; }
    public decimal Valor { get; set; }
    public DateOnly Vencimento { get; set; }
    public StatusMensalidade Status { get; set; } = StatusMensalidade.Pendente;
    public FormaPagamento? FormaPagamento { get; set; }
    public DateOnly? DataPagamento { get; set; }
    public string? Observacao { get; set; }
}

/// Lembrete de cobrança registrado pela secretaria (ex.: texto copiado para o WhatsApp da família).
public class LembreteCobranca
{
    public int Id { get; set; }
    public int MensalidadeId { get; set; }
    public Mensalidade? Mensalidade { get; set; }
    public string Canal { get; set; } = "WhatsApp";
    public DateTime RegistradoEm { get; set; } = DateTime.UtcNow;
    public int RegistradoPorUsuarioId { get; set; }
}

/// Aviso do mural. TurmaId nulo = aviso geral (todas as turmas).
public class Aviso
{
    public int Id { get; set; }
    public string Titulo { get; set; } = "";
    public string Texto { get; set; } = "";
    public int AutorUsuarioId { get; set; }
    public string AutorNome { get; set; } = "";
    public string AutorPapel { get; set; } = "";
    public int? TurmaId { get; set; }
    public Turma? Turma { get; set; }
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
}

/// Evento do calendário. TurmaId nulo = evento geral.
public class Evento
{
    public int Id { get; set; }
    public string Titulo { get; set; } = "";
    public string Descricao { get; set; } = "";
    public DateOnly Data { get; set; }
    public string Hora { get; set; } = "";
    public string Local { get; set; } = "";
    public TipoEvento Tipo { get; set; } = TipoEvento.Outro;
    public int? TurmaId { get; set; }
    public Turma? Turma { get; set; }
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
}

/// Material de apoio (PDF, link, vídeo). TurmaId nulo = material geral.
public class Material
{
    public int Id { get; set; }
    public string Titulo { get; set; } = "";
    public string Descricao { get; set; } = "";
    public TipoMaterial Tipo { get; set; } = TipoMaterial.Outro;
    public string Url { get; set; } = "";
    public int? TurmaId { get; set; }
    public Turma? Turma { get; set; }
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
}
