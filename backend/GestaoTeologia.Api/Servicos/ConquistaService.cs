using System.Globalization;
using GestaoTeologia.Api.Dominio;
using GestaoTeologia.Api.Infra;
using Microsoft.EntityFrameworkCore;

namespace GestaoTeologia.Api.Servicos;

public record ConquistaResultado(string Codigo, string Nome, string Descricao, bool Conquistada, decimal Progresso, decimal Meta, string Detalhe);

public record PontoEvolucao(int Ano, int Mes, decimal Media);

/// Conquistas (medalhas) calculadas a partir dos dados do aluno, sem tabela própria.
public class ConquistaService
{
    private static readonly CultureInfo PtBr = new("pt-BR");

    private static string Fmt(decimal valor) => valor.ToString("0.0", PtBr);

    public async Task<List<ConquistaResultado>> CalcularAsync(AppDbContext db, int alunoId, DateOnly hoje)
    {
        var notas = await db.Notas.Include(n => n.Disciplina)
            .Where(n => n.AlunoId == alunoId).ToListAsync();
        var frequencias = await db.Frequencias
            .Where(f => f.AlunoId == alunoId).ToListAsync();

        return new List<ConquistaResultado>
        {
            PrimeirosPassos(notas.Count),
            EstrelaNasNotas(notas),
            PresencaFiel(frequencias, hoje),
            Crescendo(notas, hoje),
        };
    }

    private static ConquistaResultado PrimeirosPassos(int totalNotas)
    {
        var conquistada = totalNotas >= 1;
        return new ConquistaResultado(
            "primeiros-passos", "Primeiros passos",
            "Receba a primeira nota lançada.",
            conquistada, Math.Min(totalNotas, 1), 1,
            conquistada
                ? $"Você já tem {totalNotas} {(totalNotas == 1 ? "nota lançada" : "notas lançadas")}. Muito bem!"
                : "Quando a primeira nota for lançada, esta conquista é sua.");
    }

    private static ConquistaResultado EstrelaNasNotas(List<Nota> notas)
    {
        string? melhorDisciplina = null;
        decimal melhorMedia = 0;
        foreach (var grupo in notas.GroupBy(n => n.DisciplinaId))
        {
            var media = MediaService.Calcular(grupo.Select(n => (n.Tipo, n.Valor)));
            if (media is decimal m && (melhorDisciplina is null || m > melhorMedia))
            {
                melhorMedia = m;
                melhorDisciplina = grupo.First().Disciplina?.Nome ?? "uma disciplina";
            }
        }
        var conquistada = melhorDisciplina is not null && melhorMedia >= 9;
        return new ConquistaResultado(
            "estrela-nas-notas", "Estrela nas notas",
            "Alcance média 9 ou mais em alguma disciplina.",
            conquistada, Math.Min(melhorMedia, 9), 9,
            melhorDisciplina is null
                ? "Lance notas para começar a brilhar."
                : conquistada
                    ? $"Média {Fmt(melhorMedia)} em {melhorDisciplina}. Você brilhou!"
                    : $"Média {Fmt(melhorMedia)} em {melhorDisciplina}. Falta pouco para a estrela!");
    }

    private static ConquistaResultado PresencaFiel(List<Frequencia> frequencias, DateOnly hoje)
    {
        const string nome = "Presença fiel";
        const string descricao = "Tenha 100% de presença em um mês, com pelo menos 2 aulas registradas.";
        if (frequencias.Count == 0)
            return new ConquistaResultado("presenca-fiel", nome, descricao, false, 0, 2,
                "Ainda não há registros de presença. Participe das aulas para conquistar esta medalha.");

        // Mês corrente; se ele não tiver registros, usa o último mês com registros.
        var doMesCorrente = frequencias.Where(f => f.Data.Year == hoje.Year && f.Data.Month == hoje.Month).ToList();
        List<Frequencia> doMes;
        if (doMesCorrente.Count > 0) doMes = doMesCorrente;
        else
        {
            var ultimo = frequencias.OrderByDescending(f => f.Data).First().Data;
            doMes = frequencias.Where(f => f.Data.Year == ultimo.Year && f.Data.Month == ultimo.Month).ToList();
        }

        var total = doMes.Count;
        var presencas = doMes.Count(f => f.Presente);
        var mesNome = PtBr.DateTimeFormat.GetMonthName(doMes[0].Data.Month);
        var conquistada = total >= 2 && presencas == total;
        var detalhe = conquistada
            ? $"{presencas} de {total} presenças em {mesNome}. Mês perfeito!"
            : total < 2
                ? $"{presencas} de {total} presença em {mesNome}. Mais uma aula presente e o mês fica perfeito."
                : $"{presencas} de {total} presenças em {mesNome}. Continue participando de todas as aulas!";
        return new ConquistaResultado("presenca-fiel", nome, descricao, conquistada, presencas, total, detalhe);
    }

    private static ConquistaResultado Crescendo(List<Nota> notas, DateOnly hoje)
    {
        const string nome = "Crescendo";
        const string descricao = "Tenha média maior neste mês do que no mês passado.";
        var anterior = hoje.AddMonths(-1);
        var mediaAtual = MediaDoMes(notas, hoje.Year, hoje.Month);
        var mediaAnterior = MediaDoMes(notas, anterior.Year, anterior.Month);

        if (mediaAtual is decimal atual && mediaAnterior is decimal passada)
        {
            var conquistada = atual > passada;
            return new ConquistaResultado("crescendo", nome, descricao, conquistada, atual, passada,
                conquistada
                    ? $"Média {Fmt(atual)} neste mês, contra {Fmt(passada)} no mês passado. Você está crescendo!"
                    : $"Média {Fmt(atual)} neste mês, contra {Fmt(passada)} no mês passado. Continue se esforçando!");
        }
        if (mediaAtual is decimal soAtual)
            return new ConquistaResultado("crescendo", nome, descricao, false, soAtual, soAtual,
                $"Média {Fmt(soAtual)} neste mês. No mês passado ainda não havia notas para comparar.");
        if (mediaAnterior is decimal soPassada)
            return new ConquistaResultado("crescendo", nome, descricao, false, 0, soPassada,
                $"Média {Fmt(soPassada)} no mês passado. Ainda não há notas neste mês.");
        return new ConquistaResultado("crescendo", nome, descricao, false, 0, 0,
            "Ainda não há notas para comparar os meses.");
    }

    private static decimal? MediaDoMes(List<Nota> notas, int ano, int mes)
        => MediaService.Calcular(notas.Where(n => n.Data.Year == ano && n.Data.Month == mes).Select(n => (n.Tipo, n.Valor)));
}

/// Evolução do aluno: média ponderada por disciplina, agrupada por ano/mês da nota.
public static class EvolucaoService
{
    public static List<PontoEvolucao> Agrupar(IEnumerable<Nota> notas)
        => notas
            .GroupBy(n => (n.Data.Year, n.Data.Month))
            .OrderBy(g => g.Key.Year).ThenBy(g => g.Key.Month)
            .Select(g => new PontoEvolucao(g.Key.Year, g.Key.Month, MediaService.Calcular(g.Select(n => (n.Tipo, n.Valor))) ?? 0))
            .ToList();
}
