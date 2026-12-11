using System.ComponentModel.DataAnnotations;

namespace GestaoTeologia.Api.Dtos;

public record LoginRequest([Required] string Email, [Required] string Senha);
public record RegistroAlunoRequest(
    [Required(ErrorMessage = "Nome é obrigatório.")] string Nome,
    [Required(ErrorMessage = "CPF é obrigatório.")] string Cpf,
    [Required(ErrorMessage = "E-mail é obrigatório.")] [EmailAddress(ErrorMessage = "E-mail inválido.")] string Email,
    string Telefone,
    DateOnly DataNascimento,
    [Required(ErrorMessage = "Senha é obrigatória.")] [MinLength(8, ErrorMessage = "A senha deve ter ao menos 8 caracteres.")] string Senha);
public record Verificar2faRequest([Required] string DesafioToken, [Required] string Codigo);
public record Recuperar2faRequest([Required] string DesafioToken, [Required] string CodigoRecuperacao);
public record RegenerarCodigosRequest([Required] string Codigo);
public record Ativar2faRequest([Required] string Codigo);

public record AlunoRequest(
    [Required(ErrorMessage = "Nome é obrigatório.")] string Nome,
    [Required(ErrorMessage = "CPF é obrigatório.")] string Cpf,
    [Required] [EmailAddress(ErrorMessage = "E-mail inválido.")] string Email,
    string Telefone, DateOnly DataNascimento);
public record ProfessorRequest([Required] string Nome, [Required] [EmailAddress] string Email,
    [MinLength(8, ErrorMessage = "A senha deve ter ao menos 8 caracteres.")] string? Senha);
public record CursoRequest([Required] string Nome, string Descricao, [Range(1, 10000)] int CargaHoraria, [Range(0, 100000)] decimal ValorMensalidade);
public record TurmaRequest([Required] string Nome, [Required] string Periodo, int CursoId, int ProfessorId);
public record DisciplinaRequest([Required] string Nome, int TurmaId);
public record MatriculaRequest(int AlunoId, int TurmaId, [Range(1, 28)] int DiaVencimento = 10);
public record NotaRequest(int DisciplinaId, int AlunoId, string Tipo, [Range(0, 10, ErrorMessage = "A nota deve estar entre 0 e 10.")] decimal Valor, DateOnly Data);
public record FrequenciaRequest(int DisciplinaId, DateOnly Data, List<FrequenciaItem> Itens);
public record FrequenciaItem(int AlunoId, bool Presente);
public record GerarMensalidadesRequest(int MatriculaId, int AnoInicio, [Range(1, 12)] int MesInicio, [Range(1, 24)] int Quantidade);
public record RegistrarPagamentoRequest(string Forma, DateOnly DataPagamento, string? Observacao);
public record LembreteRequest(string? Canal);
public record AtualizarPerfilAlunoRequest(
    [Required(ErrorMessage = "Confira o e-mail: falta o @ ou o final (ex.: familia@email.com).")]
    [EmailAddress(ErrorMessage = "Confira o e-mail: falta o @ ou o final (ex.: familia@email.com).")] string Email,
    string? Telefone,
    // Trocar o e-mail de acesso exige a senha atual: uma sessão aberta
    // esquecida não pode virar troca de dono da conta.
    [Required(ErrorMessage = "Informe sua senha atual para salvar o contato.")] string SenhaAtual);
public record TrocarSenhaRequest(
    [Required(ErrorMessage = "Informe a senha atual.")] string SenhaAtual,
    [Required(ErrorMessage = "Informe a nova senha.")] [MinLength(8, ErrorMessage = "A nova senha deve ter ao menos 8 caracteres.")] string NovaSenha);

public record AvisoRequest(
    [Required(ErrorMessage = "Título é obrigatório.")] string Titulo,
    [Required(ErrorMessage = "Texto é obrigatório.")] string Texto,
    int? TurmaId);
public record EventoRequest(
    [Required(ErrorMessage = "Título é obrigatório.")] string Titulo,
    string? Descricao, DateOnly Data, string? Hora, string? Local,
    [Required(ErrorMessage = "Tipo é obrigatório.")] string Tipo, int? TurmaId);
public record MaterialRequest(
    [Required(ErrorMessage = "Título é obrigatório.")] string Titulo,
    string? Descricao,
    [Required(ErrorMessage = "Tipo é obrigatório.")] string Tipo,
    [Required(ErrorMessage = "URL é obrigatória.")] string Url, int? TurmaId);
public record NotasLoteRequest(int DisciplinaId, [Required] string Tipo, DateOnly Data, List<NotaLoteItem> Itens);
public record NotaLoteItem(int AlunoId, decimal Valor);

public record PaginaResponse<T>(List<T> Itens, int Total, int Pagina, int Tamanho);
