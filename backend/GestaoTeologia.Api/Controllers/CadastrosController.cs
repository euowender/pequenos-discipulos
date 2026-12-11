using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Dtos;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Controllers;

[ApiController]
[Route("api/alunos")]
[Authorize(Roles = "Admin")]
public class AlunosController : BaseController
{
    private readonly AppDbContext _db;
    public AlunosController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] string? busca, [FromQuery] int pagina = 1, [FromQuery] int tamanho = 20)
    {
        var (p, t) = Paginacao(pagina, tamanho);
        var q = _db.Alunos.AsQueryable();
        if (!string.IsNullOrWhiteSpace(busca)) q = q.Where(a => a.Nome.Contains(busca) || a.Cpf.Contains(busca));
        var total = await q.CountAsync();
        var itens = await q.OrderBy(a => a.Nome).Skip((p - 1) * t).Take(t).ToListAsync();
        return Ok(new PaginaResponse<Aluno>(itens, total, p, t));
    }

    [HttpPost]
    public async Task<IActionResult> Criar(AlunoRequest req)
    {
        if (!CpfValidator.Valido(req.Cpf)) return BadRequest(new { erro = "CPF inválido." });
        var cpf = CpfValidator.SomenteDigitos(req.Cpf);
        if (await _db.Alunos.AnyAsync(a => a.Cpf == cpf)) return Conflict(new { erro = "Já existe aluno com este CPF." });
        var aluno = new Aluno { Nome = req.Nome, Cpf = cpf, Email = req.Email.ToLowerInvariant(), Telefone = req.Telefone, DataNascimento = req.DataNascimento };
        _db.Alunos.Add(aluno);
        await _db.SaveChangesAsync();
        return StatusCode(201, aluno);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Atualizar(int id, AlunoRequest req)
    {
        var aluno = await _db.Alunos.FindAsync(id);
        if (aluno is null) return NotFound(new { erro = "Aluno não encontrado." });
        if (!CpfValidator.Valido(req.Cpf)) return BadRequest(new { erro = "CPF inválido." });
        var cpfNovo = CpfValidator.SomenteDigitos(req.Cpf);
        if (await _db.Alunos.AnyAsync(a => a.Cpf == cpfNovo && a.Id != id))
            return Conflict(new { erro = "Já existe aluno com este CPF." });
        aluno.Nome = req.Nome; aluno.Cpf = cpfNovo;
        aluno.Email = req.Email.ToLowerInvariant(); aluno.Telefone = req.Telefone; aluno.DataNascimento = req.DataNascimento;
        await _db.SaveChangesAsync();
        return Ok(aluno);
    }
}

[ApiController]
[Route("api/professores")]
[Authorize(Roles = "Admin")]
public class ProfessoresController : BaseController
{
    private readonly AppDbContext _db;
    public ProfessoresController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Listar() => Ok(await _db.Professores.OrderBy(p => p.Nome).ToListAsync());

    [HttpPost]
    public async Task<IActionResult> Criar(ProfessorRequest req)
    {
        var email = req.Email.ToLowerInvariant();
        if (await _db.Professores.AnyAsync(p => p.Email == email)) return Conflict(new { erro = "Já existe professor com este e-mail." });
        var professor = new Professor { Nome = req.Nome, Email = email };
        _db.Professores.Add(professor);
        await _db.SaveChangesAsync();
        if (!string.IsNullOrWhiteSpace(req.Senha))
        {
            if (req.Senha.Length < 8) return BadRequest(new { erro = "A senha deve ter ao menos 8 caracteres." });
            _db.Usuarios.Add(new Usuario { Nome = req.Nome, Email = email, SenhaHash = BCrypt.Net.BCrypt.HashPassword(req.Senha), Papel = Papel.Professor, ProfessorId = professor.Id });
            await _db.SaveChangesAsync();
        }
        return StatusCode(201, professor);
    }
}

[ApiController]
[Route("api/cursos")]
[Authorize(Roles = "Admin,Professor")]
public class CursosController : BaseController
{
    private readonly AppDbContext _db;
    public CursosController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Listar() => Ok(await _db.Cursos.OrderBy(c => c.Nome).ToListAsync());

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Criar(CursoRequest req)
    {
        var curso = new Curso { Nome = req.Nome, Descricao = req.Descricao, CargaHoraria = req.CargaHoraria, ValorMensalidade = req.ValorMensalidade };
        _db.Cursos.Add(curso);
        await _db.SaveChangesAsync();
        return StatusCode(201, curso);
    }

    [HttpPut("{id}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Atualizar(int id, CursoRequest req)
    {
        var curso = await _db.Cursos.FindAsync(id);
        if (curso is null) return NotFound(new { erro = "Curso não encontrado." });
        curso.Nome = req.Nome; curso.Descricao = req.Descricao; curso.CargaHoraria = req.CargaHoraria; curso.ValorMensalidade = req.ValorMensalidade;
        await _db.SaveChangesAsync();
        return Ok(curso);
    }
}

[ApiController]
[Route("api/turmas")]
[Authorize(Roles = "Admin,Professor")]
public class TurmasController : BaseController
{
    private readonly AppDbContext _db;
    public TurmasController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Listar()
    {
        var q = _db.Turmas.Include(t => t.Curso).Include(t => t.Professor).AsQueryable();
        if (PapelAtual == "Professor") q = q.Where(t => t.ProfessorId == ProfessorIdAtual);
        var turmas = await q.OrderBy(t => t.Nome).ToListAsync();
        return Ok(turmas.Select(t => new { t.Id, t.Nome, t.Periodo, t.CursoId, CursoNome = t.Curso!.Nome, t.ProfessorId, ProfessorNome = t.Professor!.Nome }));
    }

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Criar(TurmaRequest req)
    {
        if (!await _db.Cursos.AnyAsync(c => c.Id == req.CursoId)) return BadRequest(new { erro = "Curso não encontrado." });
        if (!await _db.Professores.AnyAsync(p => p.Id == req.ProfessorId)) return BadRequest(new { erro = "Professor não encontrado." });
        var turma = new Turma { Nome = req.Nome, Periodo = req.Periodo, CursoId = req.CursoId, ProfessorId = req.ProfessorId };
        _db.Turmas.Add(turma);
        await _db.SaveChangesAsync();
        return StatusCode(201, turma);
    }

    [HttpGet("{id}/alunos")]
    public async Task<IActionResult> AlunosDaTurma(int id)
    {
        var turma = await _db.Turmas.FindAsync(id);
        if (turma is null) return NotFound(new { erro = "Turma não encontrada." });
        if (PapelAtual == "Professor" && turma.ProfessorId != ProfessorIdAtual) return Forbid();
        var alunos = await _db.Matriculas.Include(m => m.Aluno)
            .Where(m => m.TurmaId == id && m.Status == StatusMatricula.Ativa)
            .Select(m => new { m.Aluno!.Id, m.Aluno.Nome, MatriculaId = m.Id }).ToListAsync();
        return Ok(alunos);
    }

    /// Resumo da turma para o professor: médias, frequência e alunos que precisam de atenção.
    [HttpGet("{id}/resumo")]
    public async Task<IActionResult> Resumo(int id)
    {
        var turma = await _db.Turmas.FindAsync(id);
        if (turma is null) return NotFound(new { erro = "Turma não encontrada." });
        if (PapelAtual == "Professor" && turma.ProfessorId != ProfessorIdAtual) return Forbid();

        var alunos = await _db.Matriculas.Include(m => m.Aluno)
            .Where(m => m.TurmaId == id && m.Status == StatusMatricula.Ativa)
            .Select(m => m.Aluno!).OrderBy(a => a.Nome).ToListAsync();
        var disciplinaIds = await _db.Disciplinas.Where(d => d.TurmaId == id).Select(d => d.Id).ToListAsync();
        var notas = await _db.Notas.Where(n => disciplinaIds.Contains(n.DisciplinaId)).ToListAsync();
        var frequencias = await _db.Frequencias.Where(f => disciplinaIds.Contains(f.DisciplinaId)).ToListAsync();

        var ptBr = new System.Globalization.CultureInfo("pt-BR");
        var medias = new List<decimal>();
        var atencao = new List<object>();
        foreach (var aluno in alunos)
        {
            var media = MediaService.Calcular(notas.Where(n => n.AlunoId == aluno.Id).Select(n => (n.Tipo, n.Valor)));
            if (media is decimal m) medias.Add(m);
            var freqAluno = frequencias.Where(f => f.AlunoId == aluno.Id).ToList();
            decimal? faltasPercentual = freqAluno.Count > 0
                ? Math.Round((decimal)freqAluno.Count(f => !f.Presente) / freqAluno.Count * 100, 1)
                : null;

            var motivos = new List<string>();
            if (media is decimal mm && mm < 6) motivos.Add($"Média {mm.ToString("0.0", ptBr)} abaixo de 6");
            if (faltasPercentual is decimal fp && fp > 25) motivos.Add($"Faltas em {fp.ToString("0.0", ptBr)}% das aulas");
            if (motivos.Count > 0)
                atencao.Add(new { alunoId = aluno.Id, nome = aluno.Nome, media, faltasPercentual, motivo = string.Join(" e ", motivos) });
        }

        return Ok(new
        {
            turmaId = turma.Id,
            turmaNome = turma.Nome,
            totalAlunos = alunos.Count,
            mediaGeral = medias.Count > 0 ? Math.Round(medias.Average(), 2) : (decimal?)null,
            frequenciaMedia = frequencias.Count > 0
                ? Math.Round((decimal)frequencias.Count(f => f.Presente) / frequencias.Count * 100, 1)
                : (decimal?)null,
            atencao,
        });
    }
}

[ApiController]
[Route("api/disciplinas")]
[Authorize(Roles = "Admin,Professor")]
public class DisciplinasController : BaseController
{
    private readonly AppDbContext _db;
    public DisciplinasController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] int? turmaId)
    {
        var q = _db.Disciplinas.Include(d => d.Turma).AsQueryable();
        if (turmaId is int tid) q = q.Where(d => d.TurmaId == tid);
        if (PapelAtual == "Professor") q = q.Where(d => d.Turma!.ProfessorId == ProfessorIdAtual);
        var lista = await q.OrderBy(d => d.Nome).ToListAsync();
        return Ok(lista.Select(d => new { d.Id, d.Nome, d.TurmaId, TurmaNome = d.Turma!.Nome }));
    }

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Criar(DisciplinaRequest req)
    {
        if (!await _db.Turmas.AnyAsync(t => t.Id == req.TurmaId)) return BadRequest(new { erro = "Turma não encontrada." });
        var d = new Disciplina { Nome = req.Nome, TurmaId = req.TurmaId };
        _db.Disciplinas.Add(d);
        await _db.SaveChangesAsync();
        return StatusCode(201, d);
    }
}

[ApiController]
[Route("api/matriculas")]
[Authorize(Roles = "Admin")]
public class MatriculasController : BaseController
{
    private readonly AppDbContext _db;
    public MatriculasController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] int? turmaId, [FromQuery] int pagina = 1, [FromQuery] int tamanho = 20)
    {
        var (p, t) = Paginacao(pagina, tamanho);
        var q = _db.Matriculas.Include(m => m.Aluno).Include(m => m.Turma).AsQueryable();
        if (turmaId is int tid) q = q.Where(m => m.TurmaId == tid);
        var total = await q.CountAsync();
        var itens = await q.OrderBy(m => m.Aluno!.Nome).Skip((p - 1) * t).Take(t)
            .Select(m => new { m.Id, m.AlunoId, AlunoNome = m.Aluno!.Nome, m.TurmaId, TurmaNome = m.Turma!.Nome, Status = m.Status.ToString(), m.DataMatricula, m.DiaVencimento }).ToListAsync();
        return Ok(new PaginaResponse<object>(itens.Cast<object>().ToList(), total, p, t));
    }

    [HttpPost]
    public async Task<IActionResult> Criar(MatriculaRequest req)
    {
        if (!await _db.Alunos.AnyAsync(a => a.Id == req.AlunoId)) return BadRequest(new { erro = "Aluno não encontrado." });
        if (!await _db.Turmas.AnyAsync(t => t.Id == req.TurmaId)) return BadRequest(new { erro = "Turma não encontrada." });
        var duplicada = await _db.Matriculas.AnyAsync(m => m.AlunoId == req.AlunoId && m.TurmaId == req.TurmaId && m.Status == StatusMatricula.Ativa);
        if (duplicada) return Conflict(new { erro = "O aluno já possui matrícula ativa nesta turma." });
        var matricula = new Matricula { AlunoId = req.AlunoId, TurmaId = req.TurmaId, DataMatricula = DateOnly.FromDateTime(DateTime.UtcNow), DiaVencimento = req.DiaVencimento };
        _db.Matriculas.Add(matricula);
        await _db.SaveChangesAsync();
        return StatusCode(201, matricula);
    }

    [HttpPatch("{id}/status")]
    public async Task<IActionResult> AlterarStatus(int id, [FromBody] StatusRequest req)
    {
        var m = await _db.Matriculas.FindAsync(id);
        if (m is null) return NotFound(new { erro = "Matrícula não encontrada." });
        if (!Enum.TryParse<StatusMatricula>(req.Status, true, out var status)) return BadRequest(new { erro = "Status inválido." });
        m.Status = status;
        await _db.SaveChangesAsync();
        return Ok(new { m.Id, Status = m.Status.ToString() });
    }

    public record StatusRequest(string Status);
}
