using System.Text;

namespace GestaoTeologia.Api.Servicos;

/// Geração de CSV no padrão esperado pelo Excel em pt-BR:
/// separador ';', BOM UTF-8 no início e campos escapados com aspas quando necessário.
public static class CsvService
{
    public static string Escapar(string? campo)
    {
        var valor = campo ?? "";
        if (valor.Contains(';') || valor.Contains('"') || valor.Contains('\n') || valor.Contains('\r'))
            return "\"" + valor.Replace("\"", "\"\"") + "\"";
        return valor;
    }

    public static byte[] Gerar(IEnumerable<IEnumerable<string?>> linhas)
    {
        var sb = new StringBuilder();
        foreach (var linha in linhas)
            sb.Append(string.Join(";", linha.Select(Escapar))).Append("\r\n");
        var conteudo = Encoding.UTF8.GetBytes(sb.ToString());
        var bom = Encoding.UTF8.GetPreamble();
        var resultado = new byte[bom.Length + conteudo.Length];
        bom.CopyTo(resultado, 0);
        conteudo.CopyTo(resultado, bom.Length);
        return resultado;
    }
}
