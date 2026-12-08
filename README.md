# Pequenos Discípulos

Sistema de gestão para um curso de teologia infantil/juvenil: cadastro das crianças, cursos e turmas, lançamento de notas e frequência, boletim para as famílias e controle de mensalidades com baixa manual. Construído em C# (ASP.NET Core) e React, a pedido de um curso real conduzido por um pastor de jovens. O nome fica centralizado em um único ponto de configuração no frontend (`frontend/src/marca.js`) e no título da API.

## Visão geral

O sistema atende três perfis:

- **Secretaria (Admin):** cadastra alunos, professores, cursos, turmas e disciplinas; faz matrículas; gera mensalidades; registra pagamentos; acompanha inadimplência, o resumo financeiro e os gráficos do painel (recebido/a receber por mês, alunos por turma); publica avisos, eventos e materiais; exporta alunos, mensalidades e notas em CSV.
- **Professor:** acessa apenas as próprias turmas para lançar notas (individual ou em lote, na grade da turma), fazer a chamada (com pré-preenchimento dos registros existentes), publicar avisos nas suas turmas e acompanhar o resumo da turma (médias, frequência e alunos que precisam de atenção).
- **Família (acesso do aluno):** os pais ou responsáveis veem a tela inicial com o versículo da semana e um devocional familiar, as conquistas (medalhas) da criança, o gráfico de evolução das médias por mês, os próximos eventos e os avisos recentes; consultam o boletim (notas por disciplina, média ponderada e frequência), os materiais de apoio e as mensalidades, gerando o documento de cobrança para imprimir. A linguagem e o visual são acolhedores para crianças e claros para os pais, com ilustrações bíblicas em tons suaves (arca de Noé, pombinha com ramo de oliveira, cordeirinho) e transições leves de tela.

**Mural, calendário e materiais:** avisos, eventos e materiais podem ser gerais ou de uma turma. A visibilidade segue o perfil: a secretaria vê tudo; o professor vê os gerais e os das suas turmas; a família vê os gerais e os das turmas com matrícula ativa da criança. O professor publica avisos apenas nas próprias turmas e apaga apenas os próprios; eventos e materiais são gerenciados pela secretaria.

Nesta etapa **não há integração com gateway de pagamento**. A baixa é registrada manualmente pela secretaria (Pix, dinheiro ou transferência), e o "boleto" gerado pelo aluno é um documento interno de cobrança, sem validade bancária. A arquitetura já prevê a entrada de um gateway depois (interface `IPagamentoService`), sem mudar o domínio.

## Arquitetura

```mermaid
flowchart LR
    subgraph Cliente
        FE[React + Vite<br/>JavaScript puro]
    end
    subgraph Servidor
        API[ASP.NET Core 8<br/>Web API + JWT + 2FA TOTP]
        DB[(SQLite em dev<br/>PostgreSQL em produção)]
    end
    FE -->|/api| API
    API --> DB
```

- **Backend:** ASP.NET Core 8, Entity Framework Core, autenticação JWT com BCrypt, Swagger/OpenAPI, ProblemDetails.
- **Frontend:** React + Vite em JavaScript puro (.jsx, sem TypeScript), responsivo e acessível.
- **Banco:** SQLite para desenvolvimento e testes; PostgreSQL em produção via variável de ambiente (`DATABASE_URL`).

## Autenticação e segurança

- Senhas com hash BCrypt (custo padrão da biblioteca).
- **Verificação em duas etapas (2FA TOTP) apenas para a secretaria (Admin):** professor e família entram direto com e-mail e senha, sem segundo fator. Para a conta da secretaria, no primeiro acesso, após a senha, o usuário escaneia um QR code (otpauth) ou digita a chave manual em um aplicativo autenticador (Google Authenticator, Authy) e confirma com um código de 6 dígitos. Nos acessos seguintes, a senha gera um desafio de curta duração (5 minutos) que não serve como token de acesso; só o código válido libera a sessão. Os endpoints de 2FA recusam contas que não sejam da secretaria (403).
- TOTP padrão RFC 6238/4226 (HMAC-SHA1, janela de ±1 passo de 30 segundos), com comparação em tempo constante.
- O segredo TOTP é armazenado **criptografado** com AES-256-GCM. A chave vem da variável `APP_ENCRYPTION_KEY` (Base64 de 32 bytes); sem ela, é derivada do segredo JWT via SHA-256.
- Limite de 5 códigos errados por desafio; depois disso, o desafio é bloqueado (HTTP 429) e é preciso entrar novamente.
- O token de desafio fica apenas em memória no navegador (nunca em `localStorage`).
- Isolamento por perfil: o aluno só enxerga os próprios dados e o professor só atua nas próprias turmas; ambos cobertos por testes.

**Limitação honesta:** não há códigos de recuperação nesta etapa. Se a secretaria perder o aplicativo autenticador, o acesso exige reset assistido (limpar o segredo TOTP no banco).

## Regras de negócio

- CPF validado por dígito verificador; CPF duplicado é recusado (409).
- Matrícula ativa duplicada do mesmo aluno na mesma turma é recusada (409).
- Notas de 0 a 10, tipos prova e trabalho. **Média ponderada: prova 60% e trabalho 40%**; sem um dos tipos, usa-se a média simples do tipo presente.
- Mensalidades geradas por competência (mês/ano) a partir do valor do curso, com dia de vencimento da matrícula; a geração é idempotente (não duplica competências).
- Mensalidade pendente com vencimento passado é tratada como vencida e entra na lista de inadimplentes.
- Pagamento registrado manualmente muda o status para paga; mensalidade paga não pode ser paga de novo nem cancelada.
- **Conquistas da criança** (calculadas dos dados, sem tabela própria): *Primeiros passos* (primeira nota lançada), *Estrela nas notas* (média 9+ em alguma disciplina), *Presença fiel* (100% de presença no mês, com pelo menos 2 aulas) e *Crescendo* (média do mês maior que a do mês passado). Cada medalha mostra progresso, meta e uma frase de incentivo em linguagem simples.
- **Versículo da semana:** lista fixa de 8 versículos com devocional familiar; o da semana é escolhido pela semana ISO do ano, igual para todas as famílias.
- **Evolução:** média ponderada por disciplina agrupada por mês, para a família acompanhar o crescimento da criança.
- **Resumo da turma:** média geral (média das médias dos alunos), frequência média e lista de atenção (média abaixo de 6 ou faltas acima de 25%), com o motivo em linguagem clara.
- **Exportações CSV** (secretaria): alunos, mensalidades e notas em CSV pt-BR (separador `;`, BOM UTF-8, valores como `180,00`, datas `dd/MM/yyyy`), prontos para abrir no Excel.

## Como rodar

Pré-requisitos: .NET SDK 8 e Node 20+.

Backend:

```bash
cd backend
dotnet run --project GestaoTeologia.Api --urls http://localhost:5080
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Acesse `http://localhost:5173`. Em desenvolvimento, o banco SQLite é criado automaticamente e populado com dados de demonstração:

| Perfil | E-mail | Senha |
|---|---|---|
| Secretaria | admin@teologia.local | admin123 |
| Professor | professor@teologia.local | prof123 |
| Aluno | maria@teologia.local | aluno123 |

No primeiro acesso da conta da secretaria, o sistema pede a configuração do 2FA; professor e aluno entram direto.

Testes:

```bash
cd backend && dotnet test
cd frontend && npm test && npm run build
```

Docker (backend + PostgreSQL):

```bash
docker compose up --build
```

## Hospedagem

- **Frontend:** Vercel (pasta `frontend/`). O arquivo `frontend/api/proxy.js` encaminha `/api/*` para o backend; defina `BACKEND_URL` nas variáveis da Vercel com a URL pública do backend.
- **Backend:** qualquer hospedagem que rode .NET 8 ou Docker (Render, Azure App Service, Fly.io, VPS). A Vercel não executa o backend C# nem hospeda o banco.
- **Banco:** PostgreSQL gerenciado (Neon, Supabase, Render Postgres) via `DATABASE_URL`.
- Variáveis do backend: `JWT_SECRET` (obrigatória em produção), `APP_ENCRYPTION_KEY` (recomendada), `DATABASE_URL`, `Seed__Enabled` (somente para demonstração).

## Decisões técnicas

- `IPagamentoService` separa o domínio financeiro do meio de pagamento: hoje a implementação é manual; um gateway futuro (ex.: Asaas) entra como nova implementação.
- Status "vencida" é calculado na leitura, sem job de atualização: o dado gravado continua "pendente" e a exibição reflete o atraso.
- Listagens com paginação (`pagina`, `tamanho`) e mensagens de erro em pt-BR.
- Seed apenas em desenvolvimento ou com `Seed__Enabled=true`; em produção o banco nasce vazio e a primeira conta administrativa deve ser criada por script/seed controlado. O seed de demonstração inclui avisos, eventos futuros, materiais em PDF e notas/frequências em dois meses para uma aluna, para as conquistas e a evolução aparecerem de imediato.
- **Migrations do EF Core** (`Inicial` e `AvisosEventosMateriais`) são aplicadas na inicialização em bancos relacionais. Bancos antigos criados sem histórico de migrations (via `EnsureCreated`) recebem um baseline seguro: a migration `Inicial` é registrada como aplicada e as seguintes rodam normalmente, sem perda de dados. Em testes (provedor InMemory), o schema é criado com `EnsureCreated`.

## Limitações

- Sem gateway de pagamento: o documento gerado pelo aluno não é boleto bancário e não pode ser pago em banco; o pagamento é combinado com a secretaria e baixado manualmente.
- Sem códigos de recuperação de 2FA (reset assistido).
- Sem envio de e-mails ou mensagens automáticas (lembretes de vencimento ficam para uma etapa futura).
- O limite de tentativas do 2FA é em memória (instância única); em escala, migrar para armazenamento compartilhado.
- Dockerfile e compose foram revisados; o build da imagem não foi executado no ambiente de desenvolvimento (sem Docker), apenas os comandos equivalentes.
