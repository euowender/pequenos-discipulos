using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace GestaoTeologia.Api.Infra;

/// Factory de design-time (dotnet ef). O banco de produção é PostgreSQL (Neon),
/// então as migrations são geradas com o provider Npgsql — tipos corretos
/// (timestamp with time zone, date, identity). Sem esta factory, o EF usava o
/// SQLite do fallback local e gerava colunas TEXT/INTEGER que quebravam no
/// PostgreSQL. Defina EF_DESIGN_PROVIDER=sqlite apenas para inspecionar o
/// script SQLite (dev local); as migrations em si são agnósticas de provider.
public class AppDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var opcoes = new DbContextOptionsBuilder<AppDbContext>();
        if (string.Equals(Environment.GetEnvironmentVariable("EF_DESIGN_PROVIDER"), "sqlite", StringComparison.OrdinalIgnoreCase))
            opcoes.UseSqlite("Data Source=design-time.db");
        else
            opcoes.UseNpgsql(Environment.GetEnvironmentVariable("DATABASE_URL")
                ?? "Host=localhost;Database=design-time;Username=design;Password=design");
        return new AppDbContext(opcoes.Options);
    }
}
