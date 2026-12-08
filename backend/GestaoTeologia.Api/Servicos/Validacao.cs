namespace GestaoTeologia.Api.Servicos;

public static class CpfValidator
{
    public static string SomenteDigitos(string? valor) => new((valor ?? "").Where(char.IsDigit).ToArray());

    public static bool Valido(string? cpf)
    {
        var d = SomenteDigitos(cpf);
        if (d.Length != 11) return false;
        if (d.All(c => c == d[0])) return false;
        int Digito(int posicao)
        {
            var soma = 0;
            for (var i = 0; i < posicao; i++) soma += (d[i] - '0') * (posicao + 1 - i);
            var resto = soma % 11;
            return resto < 2 ? 0 : 11 - resto;
        }
        return Digito(9) == d[9] - '0' && Digito(10) == d[10] - '0';
    }
}

public static class MediaService
{
    public const decimal PesoProva = 0.6m;
    public const decimal PesoTrabalho = 0.4m;

    /// Média ponderada: prova 0,6 e trabalho 0,4. Sem um dos tipos, usa só o tipo presente.
    public static decimal? Calcular(IEnumerable<(Dominio.TipoNota Tipo, decimal Valor)> notas)
    {
        var lista = notas.ToList();
        if (lista.Count == 0) return null;
        var provas = lista.Where(n => n.Tipo == Dominio.TipoNota.Prova).Select(n => n.Valor).ToList();
        var trabalhos = lista.Where(n => n.Tipo == Dominio.TipoNota.Trabalho).Select(n => n.Valor).ToList();
        if (provas.Count > 0 && trabalhos.Count > 0)
            return Math.Round(provas.Average() * PesoProva + trabalhos.Average() * PesoTrabalho, 2);
        return Math.Round(lista.Average(n => n.Valor), 2);
    }
}
