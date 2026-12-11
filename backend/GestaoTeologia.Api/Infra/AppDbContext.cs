using GestaoTeologia.Api.Dominio;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Infra;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<Aluno> Alunos => Set<Aluno>();
    public DbSet<Professor> Professores => Set<Professor>();
    public DbSet<Curso> Cursos => Set<Curso>();
    public DbSet<Turma> Turmas => Set<Turma>();
    public DbSet<Disciplina> Disciplinas => Set<Disciplina>();
    public DbSet<Matricula> Matriculas => Set<Matricula>();
    public DbSet<Nota> Notas => Set<Nota>();
    public DbSet<Frequencia> Frequencias => Set<Frequencia>();
    public DbSet<Mensalidade> Mensalidades => Set<Mensalidade>();
    public DbSet<Aviso> Avisos => Set<Aviso>();
    public DbSet<Evento> Eventos => Set<Evento>();
    public DbSet<Material> Materiais => Set<Material>();
    public DbSet<CodigoRecuperacao2fa> CodigosRecuperacao2fa => Set<CodigoRecuperacao2fa>();
    public DbSet<LembreteCobranca> LembretesCobranca => Set<LembreteCobranca>();
    public DbSet<RegistroAcesso> RegistrosAcesso => Set<RegistroAcesso>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Usuario>().HasIndex(u => u.Email).IsUnique();
        b.Entity<Aluno>().HasIndex(a => a.Cpf).IsUnique();
        b.Entity<Matricula>().HasIndex(m => new { m.AlunoId, m.TurmaId });
        b.Entity<Mensalidade>().HasIndex(m => new { m.MatriculaId, m.CompetenciaAno, m.CompetenciaMes }).IsUnique();
        b.Entity<Frequencia>().HasIndex(f => new { f.DisciplinaId, f.AlunoId, f.Data }).IsUnique();
        b.Entity<CodigoRecuperacao2fa>().HasIndex(c => new { c.UsuarioId, c.Hash });
        b.Entity<CodigoRecuperacao2fa>().HasOne(c => c.Usuario).WithMany().HasForeignKey(c => c.UsuarioId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<LembreteCobranca>().HasIndex(l => new { l.MensalidadeId, l.RegistradoEm });
        b.Entity<LembreteCobranca>().HasOne(l => l.Mensalidade).WithMany().HasForeignKey(l => l.MensalidadeId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<RegistroAcesso>().HasIndex(r => r.CriadoEm);
        b.Entity<RegistroAcesso>().HasIndex(r => new { r.Email, r.CriadoEm });
        b.Entity<RegistroAcesso>().HasOne(r => r.Usuario).WithMany().HasForeignKey(r => r.UsuarioId).OnDelete(DeleteBehavior.SetNull);
        b.Entity<Curso>().Property(c => c.ValorMensalidade).HasPrecision(10, 2);
        b.Entity<Nota>().Property(n => n.Valor).HasPrecision(4, 2);
        b.Entity<Mensalidade>().Property(m => m.Valor).HasPrecision(10, 2);
        b.Entity<Usuario>().HasOne(u => u.Aluno).WithMany().HasForeignKey(u => u.AlunoId).OnDelete(DeleteBehavior.SetNull);
        b.Entity<Usuario>().HasOne(u => u.Professor).WithMany().HasForeignKey(u => u.ProfessorId).OnDelete(DeleteBehavior.SetNull);
        // Apagar a turma não apaga avisos/eventos/materiais: eles viram gerais.
        b.Entity<Aviso>().HasOne(a => a.Turma).WithMany().HasForeignKey(a => a.TurmaId).OnDelete(DeleteBehavior.SetNull);
        b.Entity<Evento>().HasOne(e => e.Turma).WithMany().HasForeignKey(e => e.TurmaId).OnDelete(DeleteBehavior.SetNull);
        b.Entity<Material>().HasOne(m => m.Turma).WithMany().HasForeignKey(m => m.TurmaId).OnDelete(DeleteBehavior.SetNull);

    }
}
