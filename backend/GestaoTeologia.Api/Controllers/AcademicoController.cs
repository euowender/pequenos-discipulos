using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Dtos;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Controllers;

[ApiController]
[Route("api/notas")]
[Authorize(Roles = "Admin,Professor")]
public class NotasController : BaseController
{
    private readonly AppDbContext _db;
    public NotasController(AppDbContext db) => _db = db;

    private async Task<bool> PodeAcessarDisciplina(int disciplinaId)
    {
        if (PapelAtual == "Admin") return true;
        return await _db.Disciplinas.AnyAsync(d => d.Id == disciplinaId && d.Turma!.ProfessorId == ProfessorIdAtual);
    }

    [HttpPost]
    public async Task<IActionResult> Lancar(NotaRequest req)
    {
        if (!Enum.TryParse<TipoNota>(req.Tipo, true, out var tipo)) return BadRequest(new { erro = "Tipo de nota inválido (Prova ou Trabalho)." });
        if (!await PodeAcessarDisciplina(req.DisciplinaId)) return Forbid();
        var matriculado = await _db.Matriculas.AnyAsync(m => m.AlunoId == req.AlunoId && m.Status == StatusMatricula.Ativa &&
            _db.Disciplinas.Any(d => d.Id == req.DisciplinaId && d.TurmaId == m.TurmaId));
        if (!matriculado) return BadRequest(new { erro = "O aluno não está matriculado na turma desta disciplina." });
        var nota = new Nota { DisciplinaId = req.DisciplinaId, AlunoId = req.AlunoId, Tipo = tipo, Valor = req.Valor, Data = req.Data };
        _db.Notas.Add(nota);
        await _db.SaveChangesAsync();
        return StatusCode(201, nota);
    }

    /// Lança várias notas de uma vez (grade da turma): salva as válidas e reporta as inválidas.
    [HttpPost("lote")]
    public async Task<IActionResult> LancarLote(NotasLoteRequest req)
    {
        if (!Enum.TryParse<TipoNota>(req.Tipo, true, out var tipo)) return BadRequest(new { erro = "Tipo de nota inválido (Prova ou Trabalho)." });
        var disciplina = await _db.Disciplinas.FindAsync(req.DisciplinaId);
        if (disciplina is null) return BadRequest(new { erro = "Disciplina não encontrada." });
        if (!await PodeAcessarDisciplina(req.DisciplinaId)) return Forbid();

        var matriculados = await _db.Matriculas
            .Where(m => m.TurmaId == disciplina.TurmaId && m.Status == StatusMatricula.Ativa)
            .Select(m => m.AlunoId).ToListAsync();
        var matriculadosSet = matriculados.ToHashSet();

        var lancadas = 0;
        var erros = new List<object>();
        foreach (var item in req.Itens)
        {
            if (item.Valor < 0 || item.Valor > 10)
            {
                erros.Add(new { alunoId = item.AlunoId, erro = "A nota deve estar entre 0 e 10." });
                continue;
            }
            if (!matriculadosSet.Contains(item.AlunoId))
            {
                erros.Add(new { alunoId = item.AlunoId, erro = "O aluno não está matriculado na turma desta disciplina." });
                continue;
            }
            _db.Notas.Add(new Nota { DisciplinaId = req.DisciplinaId, AlunoId = item.AlunoId, Tipo = tipo, Valor = item.Valor, Data = req.Data });
            lancadas++;
        }
        await _db.SaveChangesAsync();
        return Ok(new { lancadas, erros });
    }

    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] int disciplinaId)
    {
        if (!await PodeAcessarDisciplina(disciplinaId)) return Forbid();
        var notas = await _db.Notas.Include(n => n.Aluno).Where(n => n.DisciplinaId == disciplinaId)
            .OrderBy(n => n.Aluno!.Nome).ThenBy(n => n.Data)
            .Select(n => new { n.Id, n.AlunoId, AlunoNome = n.Aluno!.Nome, Tipo = n.Tipo.ToString(), n.Valor, n.Data }).ToListAsync();
        return Ok(notas);
    }
}

[ApiController]
[Route("api/frequencias")]
[Authorize(Roles = "Admin,Professor")]
public class FrequenciasController : BaseController
{
    private readonly AppDbContext _db;
    public FrequenciasController(AppDbContext db) => _db = db;

    [HttpPost]
    public async Task<IActionResult> Chamada(FrequenciaRequest req)
    {
        var disciplina = await _db.Disciplinas.Include(d => d.Turma).FirstOrDefaultAsync(d => d.Id == req.DisciplinaId);
        if (disciplina is null) return BadRequest(new { erro = "Disciplina não encontrada." });
        if (PapelAtual == "Professor" && disciplina.Turma!.ProfessorId != ProfessorIdAtual) return Forbid();

        // Só registra frequência de alunos com matrícula ativa na turma (mesma regra das notas).
        var matriculados = (await _db.Matriculas
            .Where(m => m.TurmaId == disciplina.TurmaId && m.Status == StatusMatricula.Ativa)
            .Select(m => m.AlunoId).ToListAsync()).ToHashSet();

        var registradas = 0;
        var ignoradas = new List<object>();
        foreach (var item in req.Itens)
        {
            if (!matriculados.Contains(item.AlunoId))
            {
                ignoradas.Add(new { alunoId = item.AlunoId, erro = "O aluno não está matriculado na turma desta disciplina." });
                continue;
            }
            var existente = await _db.Frequencias.FirstOrDefaultAsync(f => f.DisciplinaId == req.DisciplinaId && f.AlunoId == item.AlunoId && f.Data == req.Data);
            if (existente is null)
                _db.Frequencias.Add(new Frequencia { DisciplinaId = req.DisciplinaId, AlunoId = item.AlunoId, Data = req.Data, Presente = item.Presente });
            else
                existente.Presente = item.Presente;
            registradas++;
        }
        await _db.SaveChangesAsync();
        return Ok(new { registradas, ignoradas });
    }

    /// Registros existentes de uma disciplina/data, para pré-preencher a chamada.
    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] int disciplinaId, [FromQuery] DateOnly data)
    {
        var disciplina = await _db.Disciplinas.Include(d => d.Turma).FirstOrDefaultAsync(d => d.Id == disciplinaId);
        if (disciplina is null) return BadRequest(new { erro = "Disciplina não encontrada." });
        if (PapelAtual == "Professor" && disciplina.Turma!.ProfessorId != ProfessorIdAtual) return Forbid();
        var registros = await _db.Frequencias
            .Where(f => f.DisciplinaId == disciplinaId && f.Data == data)
            .OrderBy(f => f.AlunoId)
            .Select(f => new { f.AlunoId, f.Presente }).ToListAsync();
        return Ok(registros);
    }
}

[ApiController]
[Route("api/aluno")]
[Authorize(Roles = "Aluno")]
public class AlunoAreaController : BaseController
{
    private readonly AppDbContext _db;
    private readonly IPagamentoService _pagamento;
    private readonly DevocionalService _devocional;
    private readonly ConquistaService _conquistas;
    public AlunoAreaController(AppDbContext db, IPagamentoService pagamento, DevocionalService devocional, ConquistaService conquistas)
    { _db = db; _pagamento = pagamento; _devocional = devocional; _conquistas = conquistas; }

    /// Tela inicial da família: versículo da semana, conquistas, evolução,
    /// próximos eventos e avisos recentes (sempre respeitando a visibilidade por turma).
    [HttpGet("inicio")]
    public async Task<IActionResult> Inicio()
    {
        var alunoId = AlunoIdAtual!.Value;
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var visiveis = await Visibilidade.TurmasVisiveisAsync(_db, PapelAtual, ProfessorIdAtual, AlunoIdAtual);

        var disciplinas = await _db.Matriculas.Where(m => m.AlunoId == alunoId && m.Status == StatusMatricula.Ativa)
            .SelectMany(m => _db.Disciplinas.Where(d => d.TurmaId == m.TurmaId)).Distinct().ToListAsync();
        var evolucao = new List<object>();
        foreach (var d in disciplinas)
        {
            var notas = await _db.Notas.Where(n => n.DisciplinaId == d.Id && n.AlunoId == alunoId).ToListAsync();
            evolucao.Add(new
            {
                disciplinaId = d.Id,
                disciplina = d.Nome,
                pontos = EvolucaoService.Agrupar(notas).Select(p => new { ano = p.Ano, mes = p.Mes, media = p.Media }),
            });
        }

        var eventos = await _db.Eventos.Include(e => e.Turma)
            .Where(e => e.Data >= hoje)
            .OrderBy(e => e.Data).ThenBy(e => e.Hora).ThenBy(e => e.Id).ToListAsync();
        var avisos = await _db.Avisos.Include(a => a.Turma)
            .OrderByDescending(a => a.CriadoEm).ThenByDescending(a => a.Id).ToListAsync();

        var versiculo = _devocional.DaSemana(hoje);
        return Ok(new
        {
            versiculoSemana = new { referencia = versiculo.Referencia, texto = versiculo.Texto, devocional = versiculo.Devocional, semana = versiculo.Semana },
            conquistas = await _conquistas.CalcularAsync(_db, alunoId, hoje),
            evolucao,
            proximosEventos = eventos.Where(e => Visibilidade.Visivel(e.TurmaId, visiveis)).Take(3)
                .Select(e => new { e.Id, e.Titulo, e.Descricao, e.Data, e.Hora, e.Local, Tipo = e.Tipo.ToString(), e.TurmaId, TurmaNome = e.Turma?.Nome }),
            avisosRecentes = avisos.Where(a => Visibilidade.Visivel(a.TurmaId, visiveis)).Take(3)
                .Select(a => new { a.Id, a.Titulo, a.Texto, a.AutorNome, a.AutorPapel, a.TurmaId, TurmaNome = a.Turma?.Nome, a.CriadoEm }),
        });
    }

    [HttpGet("boletim")]
    public async Task<IActionResult> Boletim()
    {
        var alunoId = AlunoIdAtual!.Value;
        var disciplinas = await _db.Matriculas.Where(m => m.AlunoId == alunoId && m.Status == StatusMatricula.Ativa)
            .SelectMany(m => _db.Disciplinas.Where(d => d.TurmaId == m.TurmaId)).Distinct().ToListAsync();
        var resultado = new List<object>();
        foreach (var d in disciplinas)
        {
            var notas = await _db.Notas.Where(n => n.DisciplinaId == d.Id && n.AlunoId == alunoId).OrderBy(n => n.Data).ToListAsync();
            var freq = await _db.Frequencias.Where(f => f.DisciplinaId == d.Id && f.AlunoId == alunoId).ToListAsync();
            resultado.Add(new
            {
                disciplinaId = d.Id,
                disciplina = d.Nome,
                notas = notas.Select(n => new { tipo = n.Tipo.ToString(), valor = n.Valor, data = n.Data }),
                media = MediaService.Calcular(notas.Select(n => (n.Tipo, n.Valor))),
                presencas = freq.Count(f => f.Presente),
                faltas = freq.Count(f => !f.Presente),
            });
        }
        return Ok(resultado);
    }

    [HttpGet("mensalidades")]
    public async Task<IActionResult> Mensalidades()
    {
        var alunoId = AlunoIdAtual!.Value;
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var lista = await _db.Mensalidades.Include(m => m.Matricula)
            .Where(m => m.Matricula!.AlunoId == alunoId)
            .OrderByDescending(m => m.CompetenciaAno).ThenByDescending(m => m.CompetenciaMes).ToListAsync();
        return Ok(lista.Select(m => new
        {
            m.Id, m.CompetenciaAno, m.CompetenciaMes, m.Valor, m.Vencimento,
            Status = MensalidadeService.StatusEfetivo(m, hoje).ToString(),
            DiasAtraso = m.Status == StatusMensalidade.Pendente && m.Vencimento < hoje ? hoje.DayNumber - m.Vencimento.DayNumber : 0,
            DiasParaVencer = m.Status == StatusMensalidade.Pendente && m.Vencimento >= hoje ? m.Vencimento.DayNumber - hoje.DayNumber : (int?)null,
            m.DataPagamento,
            FormaPagamento = m.FormaPagamento?.ToString(),
        }));
    }

    /// Resumo financeiro da família: o que está vencido, o que está em aberto e o próximo vencimento.
    [HttpGet("mensalidades/resumo")]
    public async Task<IActionResult> MensalidadesResumo()
    {
        var alunoId = AlunoIdAtual!.Value;
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var lista = await _db.Mensalidades.Include(m => m.Matricula)
            .Where(m => m.Matricula!.AlunoId == alunoId && m.Status != StatusMensalidade.Cancelada)
            .ToListAsync();

        var vencidas = lista.Where(m => MensalidadeService.StatusEfetivo(m, hoje) == StatusMensalidade.Vencida).ToList();
        var abertas = lista.Where(m => MensalidadeService.StatusEfetivo(m, hoje) == StatusMensalidade.Pendente).ToList();
        var proxima = abertas.OrderBy(m => m.Vencimento).FirstOrDefault();
        var ultimaPaga = lista.Where(m => m.Status == StatusMensalidade.Paga && m.DataPagamento != null)
            .OrderByDescending(m => m.DataPagamento).FirstOrDefault();

        return Ok(new
        {
            totalVencido = vencidas.Sum(m => m.Valor),
            quantidadeVencidas = vencidas.Count,
            totalAberto = abertas.Sum(m => m.Valor) + vencidas.Sum(m => m.Valor),
            proximaAVencer = proxima is null ? null : new
            {
                proxima.Id, proxima.Valor, proxima.Vencimento,
                diasParaVencer = proxima.Vencimento.DayNumber - hoje.DayNumber,
                competenciaAno = proxima.CompetenciaAno, competenciaMes = proxima.CompetenciaMes,
            },
            ultimaPaga = ultimaPaga is null ? null : new
            {
                ultimaPaga.Id, ultimaPaga.Valor, ultimaPaga.DataPagamento,
                competenciaAno = ultimaPaga.CompetenciaAno, competenciaMes = ultimaPaga.CompetenciaMes,
            },
        });
    }

    [HttpGet("mensalidades/{id}/boleto")]
    public async Task<IActionResult> Boleto(int id)
    {
        var alunoId = AlunoIdAtual!.Value;
        var m = await _db.Mensalidades.Include(x => x.Matricula).FirstOrDefaultAsync(x => x.Id == id && x.Matricula!.AlunoId == alunoId);
        if (m is null) return NotFound(new { erro = "Mensalidade não encontrada." });
        var html = await _pagamento.GerarDocumentoCobrancaAsync(m);
        return Content(html, "text/html");
    }

    [HttpGet("perfil")]
    public async Task<IActionResult> Perfil()
    {
        var aluno = await _db.Alunos.FindAsync(AlunoIdAtual!.Value);
        return aluno is null ? NotFound() : Ok(aluno);
    }

    /// A família atualiza o próprio contato (e-mail de acesso e telefone/WhatsApp).
    /// Nome, CPF e nascimento continuam só pela secretaria. A senha atual é
    /// exigida: trocar o e-mail de acesso é trocar o dono da conta.
    [HttpPut("perfil")]
    public async Task<IActionResult> AtualizarPerfil(AtualizarPerfilAlunoRequest req)
    {
        var aluno = await _db.Alunos.FindAsync(AlunoIdAtual!.Value);
        if (aluno is null) return NotFound(new { erro = "Aluno não encontrado." });

        var usuarioSenha = await _db.Usuarios.FirstOrDefaultAsync(u => u.AlunoId == aluno.Id);
        if (usuarioSenha is null || !BCrypt.Net.BCrypt.Verify(req.SenhaAtual, usuarioSenha.SenhaHash))
            return Unauthorized(new { erro = "A senha atual não confere. Confira e tente de novo." });

        var email = req.Email.Trim().ToLowerInvariant();
        var telefone = new string((req.Telefone ?? "").Where(char.IsDigit).ToArray());
        if (telefone.Length is not (0 or 10 or 11))
            return BadRequest(new { erro = "Confira o telefone: DDD + número, com 10 ou 11 dígitos." });

        var usuario = await _db.Usuarios.FirstOrDefaultAsync(u => u.AlunoId == aluno.Id);
        if (usuario is not null && usuario.Email != email &&
            await _db.Usuarios.AnyAsync(u => u.Email == email && u.Id != usuario.Id))
            return Conflict(new { erro = "Este e-mail já está em uso por outra conta." });
        if (await _db.Alunos.AnyAsync(a => a.Email == email && a.Id != aluno.Id))
            return Conflict(new { erro = "Este e-mail já está em uso por outra conta." });

        aluno.Email = email;
        aluno.Telefone = telefone;
        if (usuario is not null) usuario.Email = email;
        await _db.SaveChangesAsync();
        return Ok(aluno);
    }
}
