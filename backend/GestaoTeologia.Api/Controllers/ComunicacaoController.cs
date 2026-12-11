using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Dtos;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Controllers;

[ApiController]
[Route("api/avisos")]
[Authorize]
public class AvisosController : BaseController
{
    private readonly AppDbContext _db;
    public AvisosController(AppDbContext db) => _db = db;

    private static object Mapear(Aviso a) => new
    {
        a.Id, a.Titulo, a.Texto, AutorId = a.AutorUsuarioId, a.AutorNome, a.AutorPapel, a.TurmaId,
        TurmaNome = a.Turma?.Nome, a.CriadoEm,
    };

    [HttpGet]
    public async Task<IActionResult> Listar()
    {
        var visiveis = await Visibilidade.TurmasVisiveisAsync(_db, PapelAtual, ProfessorIdAtual, AlunoIdAtual);
        var avisos = await _db.Avisos.Include(a => a.Turma)
            .OrderByDescending(a => a.CriadoEm).ThenByDescending(a => a.Id).ToListAsync();
        return Ok(avisos.Where(a => Visibilidade.Visivel(a.TurmaId, visiveis)).Select(Mapear));
    }

    [HttpPost]
    [Authorize(Roles = "Admin,Professor")]
    public async Task<IActionResult> Criar(AvisoRequest req)
    {
        Turma? turma = null;
        if (req.TurmaId is int turmaId)
        {
            turma = await _db.Turmas.FindAsync(turmaId);
            if (turma is null) return BadRequest(new { erro = "Turma não encontrada." });
        }
        if (PapelAtual == "Professor" && (turma is null || turma.ProfessorId != ProfessorIdAtual))
            return StatusCode(403, new { erro = "O professor só pode publicar avisos nas suas turmas." });

        var autor = await _db.Usuarios.FindAsync(UsuarioId);
        var aviso = new Aviso
        {
            Titulo = req.Titulo, Texto = req.Texto,
            AutorUsuarioId = UsuarioId, AutorNome = autor?.Nome ?? "", AutorPapel = PapelAtual,
            TurmaId = req.TurmaId, CriadoEm = DateTime.UtcNow,
        };
        _db.Avisos.Add(aviso);
        await _db.SaveChangesAsync();
        aviso.Turma = turma;
        return StatusCode(201, Mapear(aviso));
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "Admin,Professor")]
    public async Task<IActionResult> Apagar(int id)
    {
        var aviso = await _db.Avisos.FindAsync(id);
        if (aviso is null) return NotFound(new { erro = "Aviso não encontrado." });
        if (PapelAtual == "Professor" && aviso.AutorUsuarioId != UsuarioId)
            return StatusCode(403, new { erro = "O professor só pode apagar os próprios avisos." });
        _db.Avisos.Remove(aviso);
        await _db.SaveChangesAsync();
        return NoContent();
    }
}

[ApiController]
[Route("api/eventos")]
[Authorize]
public class EventosController : BaseController
{
    private readonly AppDbContext _db;
    public EventosController(AppDbContext db) => _db = db;

    private static object Mapear(Evento e) => new
    {
        e.Id, e.Titulo, e.Descricao, e.Data, e.Hora, e.Local,
        Tipo = e.Tipo.ToString(), e.TurmaId, TurmaNome = e.Turma?.Nome,
    };

    [HttpGet]
    public async Task<IActionResult> Listar([FromQuery] DateOnly? de, [FromQuery] DateOnly? ate)
    {
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var inicio = de ?? hoje;
        var fim = ate ?? inicio.AddDays(90);
        var visiveis = await Visibilidade.TurmasVisiveisAsync(_db, PapelAtual, ProfessorIdAtual, AlunoIdAtual);
        var eventos = await _db.Eventos.Include(e => e.Turma)
            .Where(e => e.Data >= inicio && e.Data <= fim)
            .OrderBy(e => e.Data).ThenBy(e => e.Hora).ThenBy(e => e.Id).ToListAsync();
        return Ok(eventos.Where(e => Visibilidade.Visivel(e.TurmaId, visiveis)).Select(Mapear));
    }

    private async Task<(Evento? Evento, IActionResult? Erro)> Montar(EventoRequest req, Evento? existente = null)
    {
        if (!Enum.TryParse<TipoEvento>(req.Tipo, true, out var tipo))
            return (null, BadRequest(new { erro = "Tipo de evento inválido (AulaEspecial, Apresentacao, Cultinho, ReuniaoPais ou Outro)." }));
        Turma? turma = null;
        if (req.TurmaId is int turmaId)
        {
            turma = await _db.Turmas.FindAsync(turmaId);
            if (turma is null) return (null, BadRequest(new { erro = "Turma não encontrada." }));
        }
        var evento = existente ?? new Evento { CriadoEm = DateTime.UtcNow };
        evento.Titulo = req.Titulo;
        evento.Descricao = req.Descricao ?? "";
        evento.Data = req.Data;
        evento.Hora = req.Hora ?? "";
        evento.Local = req.Local ?? "";
        evento.Tipo = tipo;
        evento.TurmaId = req.TurmaId;
        evento.Turma = turma;
        return (evento, null);
    }

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Criar(EventoRequest req)
    {
        var (evento, erro) = await Montar(req);
        if (erro is not null) return erro;
        _db.Eventos.Add(evento!);
        await _db.SaveChangesAsync();
        return StatusCode(201, Mapear(evento!));
    }

    [HttpPut("{id}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Atualizar(int id, EventoRequest req)
    {
        var existente = await _db.Eventos.FindAsync(id);
        if (existente is null) return NotFound(new { erro = "Evento não encontrado." });
        var (evento, erro) = await Montar(req, existente);
        if (erro is not null) return erro;
        await _db.SaveChangesAsync();
        return Ok(Mapear(evento!));
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Apagar(int id)
    {
        var evento = await _db.Eventos.FindAsync(id);
        if (evento is null) return NotFound(new { erro = "Evento não encontrado." });
        _db.Eventos.Remove(evento);
        await _db.SaveChangesAsync();
        return NoContent();
    }
}

[ApiController]
[Route("api/materiais")]
[Authorize]
public class MateriaisController : BaseController
{
    private readonly AppDbContext _db;
    public MateriaisController(AppDbContext db) => _db = db;

    private static object Mapear(Material m) => new
    {
        m.Id, m.Titulo, m.Descricao, Tipo = m.Tipo.ToString(), m.Url, m.TurmaId,
        TurmaNome = m.Turma?.Nome, m.CriadoEm,
    };

    [HttpGet]
    public async Task<IActionResult> Listar()
    {
        var visiveis = await Visibilidade.TurmasVisiveisAsync(_db, PapelAtual, ProfessorIdAtual, AlunoIdAtual);
        var materiais = await _db.Materiais.Include(m => m.Turma)
            .OrderByDescending(m => m.CriadoEm).ThenByDescending(m => m.Id).ToListAsync();
        return Ok(materiais.Where(m => Visibilidade.Visivel(m.TurmaId, visiveis)).Select(Mapear));
    }

    private async Task<(Material? Material, IActionResult? Erro)> Montar(MaterialRequest req, Material? existente = null)
    {
        if (!Enum.TryParse<TipoMaterial>(req.Tipo, true, out var tipo))
            return (null, BadRequest(new { erro = "Tipo de material inválido (Pdf, Link, Video ou Outro)." }));
        // Só endereço http/https ou caminho interno: "javascript:..." e
        // afins viram link clicável na tela das famílias.
        var url = req.Url.Trim();
        var urlInterna = url.StartsWith('/') && !url.StartsWith("//");
        var urlExterna = Uri.TryCreate(url, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
        if (!urlInterna && !urlExterna)
            return (null, BadRequest(new { erro = "URL inválida: use um endereço começando com http:// ou https://, ou um caminho interno começando com /." }));
        Turma? turma = null;
        if (req.TurmaId is int turmaId)
        {
            turma = await _db.Turmas.FindAsync(turmaId);
            if (turma is null) return (null, BadRequest(new { erro = "Turma não encontrada." }));
        }
        var material = existente ?? new Material { CriadoEm = DateTime.UtcNow };
        material.Titulo = req.Titulo;
        material.Descricao = req.Descricao ?? "";
        material.Tipo = tipo;
        material.Url = url;
        material.TurmaId = req.TurmaId;
        material.Turma = turma;
        return (material, null);
    }

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Criar(MaterialRequest req)
    {
        var (material, erro) = await Montar(req);
        if (erro is not null) return erro;
        _db.Materiais.Add(material!);
        await _db.SaveChangesAsync();
        return StatusCode(201, Mapear(material!));
    }

    [HttpPut("{id}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Atualizar(int id, MaterialRequest req)
    {
        var existente = await _db.Materiais.FindAsync(id);
        if (existente is null) return NotFound(new { erro = "Material não encontrado." });
        var (material, erro) = await Montar(req, existente);
        if (erro is not null) return erro;
        await _db.SaveChangesAsync();
        return Ok(Mapear(material!));
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Apagar(int id)
    {
        var material = await _db.Materiais.FindAsync(id);
        if (material is null) return NotFound(new { erro = "Material não encontrado." });
        _db.Materiais.Remove(material);
        await _db.SaveChangesAsync();
        return NoContent();
    }
}
