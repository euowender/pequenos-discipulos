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

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Usuario>().HasIndex(u => u.Email).IsUnique();
        b.Entity<Aluno>().HasIndex(a => a.Cpf).IsUnique();
        b.Entity<Matricula>().HasIndex(m => new { m.AlunoId, m.TurmaId });
        b.Entity<Mensalidade>().HasIndex(m => new { m.MatriculaId, m.CompetenciaAno, m.CompetenciaMes }).IsUnique();
        b.Entity<Frequencia>().HasIndex(f => new { f.DisciplinaId, f.AlunoId, f.Data }).IsUnique();
        b.Entity<Curso>().Property(c => c.ValorMensalidade).HasPrecision(10, 2);
        b.Entity<Nota>().Property(n => n.Valor).HasPrecision(4, 2);
        b.Entity<Mensalidade>().Property(m => m.Valor).HasPrecision(10, 2);
        b.Entity<Usuario>().HasOne(u => u.Aluno).WithMany().HasForeignKey(u => u.AlunoId).OnDelete(DeleteBehavior.SetNull);
        b.Entity<Usuario>().HasOne(u => u.Professor).WithMany().HasForeignKey(u => u.ProfessorId).OnDelete(DeleteBehavior.SetNull);
    }
}
