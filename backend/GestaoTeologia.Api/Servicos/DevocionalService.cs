using System.Globalization;

namespace GestaoTeologia.Api.Servicos;

public record VersiculoSemana(string Referencia, string Texto, string Devocional, int Semana);

/// Versículo da semana: lista fixa de 8 itens em linguagem simples para crianças e famílias.
/// O item da semana é determinístico: semana ISO do ano % 8.
public class DevocionalService
{
    public static IReadOnlyList<(string Referencia, string Texto, string Devocional)> Itens { get; } = new[]
    {
        ("Salmo 118:24",
         "Este é o dia que o Senhor fez. Vamos ficar alegres e agradecer por ele!",
         "Cada manhã é um presente de Deus. Antes de sair de casa, a família pode dizer junta: \"Obrigado, Deus, por este dia!\" Depois, cada um conta uma coisa boa que espera viver hoje. Começar o dia agradecendo deixa o coração leve e cheio de alegria."),
        ("Filipenses 4:13",
         "Eu consigo fazer tudo com a ajuda de Cristo, que me dá força.",
         "Quando uma tarefa parece difícil, como uma prova ou aprender algo novo, lembre-se: você não está sozinho. Jesus dá força para continuar tentando. Em família, contem um momento em que precisaram de coragem e façam uma oração pedindo força para esta semana."),
        ("Salmo 23:1",
         "O Senhor é o meu pastor. Nada me falta.",
         "Um pastor cuida das ovelhas com carinho: leva para comer, protege do perigo e nunca abandona nenhuma. Deus cuida de nós do mesmo jeito. Antes de dormir, agradeçam por três cuidados de Deus na vida da família: comida, casa, saúde, amigos..."),
        ("Provérbios 3:5",
         "Confie no Senhor de todo o coração e não dependa só do seu próprio entendimento.",
         "Confiar em Deus é como segurar a mão de um pai ao atravessar a rua: nem sempre vemos tudo, mas sabemos que estamos seguros. Quando algo não sair como o esperado, respirem fundo e digam: \"Deus, eu confio em você.\" Conversem sobre uma situação em que confiaram e deu tudo certo."),
        ("Josué 1:9",
         "Seja forte e corajoso. Não tenha medo, porque o Senhor, o seu Deus, estará com você por onde você for.",
         "Deus falou isso para Josué antes de uma grande missão. O medo pode aparecer, mas Deus promete estar sempre perto. Desenhem juntos um escudo da coragem e escrevam nele situações em que precisam ser corajosos. Orem pedindo a presença de Deus em cada uma delas."),
        ("Salmo 136:1",
         "Agradeçam ao Senhor, porque ele é bom. O amor dele dura para sempre.",
         "O amor de Deus nunca acaba: nem quando erramos, nem quando o dia está difícil. Façam uma lista da gratidão em família: cada pessoa fala três motivos para agradecer. Guardem a lista num lugar visível e leiam de novo quando o coração estiver triste."),
        ("Mateus 5:16",
         "Deixem a luz de vocês brilhar diante das pessoas, para que elas vejam as boas coisas que vocês fazem e louvem o Pai de vocês que está no céu.",
         "Ser luz é fazer o bem com alegria: ajudar um colega, dividir o lanche, falar palavras gentis. Nesta semana, cada um escolhe uma boa ação para fazer por alguém. No fim do dia, contem como foi e percebam como a luz se espalha."),
        ("Gênesis 1:31",
         "Deus olhou para tudo o que tinha feito e viu que era muito bom.",
         "Deus fez o mundo com capricho: o céu, os animais, as plantas e cada pessoa. Isso inclui você! Saiam para observar a natureza juntos e apontem coisas bonitas que Deus criou. Agradeçam por fazer parte dessa criação tão especial."),
    };

    public VersiculoSemana DaSemana(DateOnly data)
    {
        var semana = ISOWeek.GetWeekOfYear(data.ToDateTime(TimeOnly.MinValue));
        var item = Itens[semana % Itens.Count];
        return new VersiculoSemana(item.Referencia, item.Texto, item.Devocional, semana);
    }
}
