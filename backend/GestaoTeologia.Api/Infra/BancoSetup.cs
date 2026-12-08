using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace GestaoTeologia.Api.Infra;

/// Inicialização do banco: migrations em bancos relacionais (SQLite/PostgreSQL),
/// com baseline seguro para bancos antigos criados via EnsureCreated (sem histórico
/// de migrations): registra a migration Inicial como aplicada e então migra.
/// Provedores não relacionais (InMemory dos testes) usam EnsureCreated.
public static class BancoSetup
{
    public static async Task InicializarAsync(AppDbContext db)
    {
        if (!db.Database.IsRelational())
        {
            db.Database.EnsureCreated();
            return;
        }

        var aplicadas = await db.Database.GetAppliedMigrationsAsync();
        if (!aplicadas.Any() && await TabelaExisteAsync(db, "Usuarios"))
        {
            var historico = db.GetService<IHistoryRepository>();
            await db.Database.ExecuteSqlRawAsync(historico.GetCreateIfNotExistsScript());
            var inicial = db.Database.GetMigrations().First(m => m.EndsWith("_Inicial"));
            await db.Database.ExecuteSqlRawAsync(historico.GetInsertScript(new HistoryRow(inicial, ProductInfo.GetVersion())));
        }
        await db.Database.MigrateAsync();
    }

    private static async Task<bool> TabelaExisteAsync(AppDbContext db, string tabela)
    {
        var conexao = db.Database.GetDbConnection();
        var abrir = conexao.State != ConnectionState.Open;
        if (abrir) await conexao.OpenAsync();
        try
        {
            await using var comando = conexao.CreateCommand();
            comando.CommandText = $"SELECT COUNT(*) FROM \"{tabela}\"";
            await comando.ExecuteScalarAsync();
            return true;
        }
        catch
        {
            return false;
        }
        finally
        {
            if (abrir) await conexao.CloseAsync();
        }
    }
}
