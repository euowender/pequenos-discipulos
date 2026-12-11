# Pequenos Discípulos

Sistema de gestão para um curso de teologia infantil/juvenil: cadastro das crianças, cursos e turmas, lançamento de notas e frequência, boletim para as famílias e controle de mensalidades com baixa manual. Construído em C# (ASP.NET Core) e React, a pedido de um curso real conduzido por um pastor de jovens. O nome fica centralizado em um único ponto de configuração no frontend (`frontend/src/marca.js`) e no título da API.

## Demonstração interativa (GitHub Pages)

**[https://euowender.github.io/pequenos-discipulos/](https://euowender.github.io/pequenos-discipulos/)**

É uma **demonstração interativa com dados fictícios**: o frontend roda 100% no navegador, sem backend no ar. Uma camada de dados mock em JavaScript (`frontend/src/demo/demoApi.js`) reproduz as regras da API real (média ponderada, visibilidade por turma, conquistas, evolução, mensalidades vencidas, exportações CSV geradas no navegador) com um conjunto de dados de exemplo — 9 crianças, 3 turmas, notas, frequências, avisos, eventos e os PDFs de materiais. Criar, editar e excluir funciona durante a visita; ao recarregar a página, os dados voltam ao estado inicial. Todas as telas exibem o banner "Versão de demonstração — dados fictícios".

Contas da demonstração do Pages (dados fictícios, sem backend; também disponíveis como botões na tela de entrada). **Estas senhas são públicas e só valem na demonstração e no ambiente local de desenvolvimento — nunca em produção:**

| Perfil | E-mail | Senha |
|---|---|---|
| Família (Maria Clara) | maria@teologia.local | aluno123 |
| Professor (Pr. Daniel) | professor@teologia.local | prof123 |
| Secretaria (Admin) | admin@teologia.local | admin123 |

A regra do produto é mantida: **2FA apenas para a secretaria**. Na demonstração, o 2FA é simulado de forma honesta — a tela mostra um QR code e uma chave de demonstração e aceita qualquer código de 6 dígitos (por exemplo, `123456`), com o aviso "Demonstração — código aceito para fins de teste". Nenhuma segurança real está ativa na versão do Pages; a autenticação de verdade (JWT + TOTP com segredo criptografado) é a do backend C# neste repositório, descrita em [Autenticação e segurança](#autenticação-e-segurança).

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
- Limite de 5 códigos errados **por usuário** em 10 minutos (HTTP 429 por 10 minutos): fazer login de novo não zera o limite, para não abrir força bruta no código de 6 dígitos.
- Limite de tentativas de login: 5 senhas erradas em 10 minutos bloqueiam a conta por 10 minutos e 30 falhas do mesmo IP bloqueiam o IP (HTTP 429). A resposta para e-mail inexistente é idêntica à de senha errada, inclusive no tempo (verificação fictícia de hash), para não enumerar contas.
- **Troca de senha e saída com revogação:** cada conta troca a própria senha confirmando a atual (`POST /api/auth/trocar-senha`); trocar a senha ou sair (`POST /api/auth/logout`) sobe a versão do token no banco e invalida os tokens já emitidos. Trocar o e-mail de contato também exige a senha atual.
- **Cadastro público contido:** no máximo 10 cadastros por hora e IP, e a recusa por e-mail/CPF já usados usa uma mensagem única, sem revelar qual dado já existe (não vira consulta pública de CPF de criança).
- **Superfície reduzida em produção:** Swagger desligado fora de desenvolvimento, CORS restrito às origens do site, cabeçalhos de segurança (CSP, nosniff, anti-frame) e respostas da API sem cache. O build de produção do frontend não inclui o módulo de demonstração nem as contas públicas.
- Exportações CSV neutralizam injeção de fórmula (células começando com `=`, `+`, `-` ou `@` são prefixadas para o Excel tratar como texto) e materiais só aceitam URL `http(s)` ou caminho interno.
- **Códigos de recuperação do 2FA:** ao ativar o 2FA, a secretaria recebe 8 códigos de uso único (formato `XXXXX-XXXXX`), mostrados uma única vez e guardados apenas como hash SHA-256. Se o aplicativo autenticador for perdido, um código de recuperação libera a entrada (`POST /api/auth/2fa/recuperar`, também com limite de tentativas). A secretaria pode ver quantos restam (`GET /api/auth/2fa/codigos-restantes`) e gerar um conjunto novo confirmando com o código do autenticador (`POST /api/auth/2fa/codigos-regenerar`), o que invalida os anteriores.
- O token de desafio fica apenas em memória no navegador (nunca em `localStorage`).
- Isolamento por perfil: o aluno só enxerga os próprios dados e o professor só atua nas próprias turmas; ambos cobertos por testes.

**Limitação honesta:** se a secretaria perder o aplicativo autenticador **e** todos os códigos de recuperação, o acesso exige reset assistido (limpar o segredo TOTP no banco).

## Regras de negócio

- CPF validado por dígito verificador; CPF duplicado é recusado (409).
- Matrícula ativa duplicada do mesmo aluno na mesma turma é recusada (409).
- Notas de 0 a 10, tipos prova e trabalho. **Média ponderada: prova 60% e trabalho 40%**; sem um dos tipos, usa-se a média simples do tipo presente.
- Mensalidades geradas por competência (mês/ano) a partir do valor do curso, com dia de vencimento da matrícula; a geração é idempotente (não duplica competências).
- Mensalidade pendente com vencimento passado é tratada como vencida e entra na lista de inadimplentes. A secretaria tem a inadimplência agrupada por aluno (`GET /api/mensalidades/inadimplentes/resumo`: total devido, desde quando e telefone/e-mail para contato) e a lista de mensalidades aceita busca por nome do aluno.
- Pagamento registrado manualmente muda o status para paga; mensalidade paga não pode ser paga de novo nem cancelada. A data de pagamento não pode estar no futuro.
- A família tem um resumo financeiro (`GET /api/aluno/mensalidades/resumo`): total vencido, total em aberto, próximo vencimento com os dias restantes e última mensalidade paga. O documento de cobrança mostra a situação real (a vencer, vencida há X dias ou paga em tal data).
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

Acesse `http://localhost:5173`. Em desenvolvimento local, o banco SQLite é criado automaticamente e populado com dados de demonstração (senhas públicas, só para a máquina local):

| Perfil | E-mail | Senha |
|---|---|---|
| Secretaria | admin@teologia.local | admin123 |
| Professor | professor@teologia.local | prof123 |
| Aluno | maria@teologia.local | aluno123 |

No primeiro acesso da conta da secretaria, o sistema pede a configuração do 2FA; professor e aluno entram direto.

### Produção: senhas iniciais e rotação

Em produção o seed **se recusa** a criar contas com as senhas públicas acima. Para subir um banco novo em produção, defina `Seed__SenhaAdmin`, `Seed__SenhaProfessor` e `Seed__SenhaAluno` (8+ caracteres) junto de `Seed__Enabled=true`, além de `Jwt__Secret` (32+ caracteres; sem ele a API nem sobe fora de desenvolvimento) e `APP_ENCRYPTION_KEY`. Bancos já populados não são reseados: para trocar as senhas das contas existentes, cada pessoa usa **Minha conta — trocar senha** dentro do sistema (a troca invalida as outras sessões). Antes de cadastrar crianças reais, troque as senhas de todas as contas de demonstração e desative/remova as contas de exemplo que não forem usadas.

Testes:

```bash
cd backend && dotnet test
cd frontend && npm test && npm run build
```

Build da demonstração estática (a mesma publicada no GitHub Pages):

```bash
cd frontend
VITE_DEMO_MODE=1 VITE_BASE=/pequenos-discipulos/ npm run build
```

Com `VITE_DEMO_MODE=1`, o frontend usa a camada mock em memória em vez da API e navega com `HashRouter` (o GitHub Pages não tem fallback de SPA; o build também copia `index.html` para `404.html`). `VITE_BASE` define a subpasta dos assets. Sem essas variáveis, o build é o normal, ligado à API real. Para testar a demonstração localmente com o mesmo comportamento do Pages, sirva a pasta `dist/` em qualquer servidor estático respeitando a subpasta `/pequenos-discipulos/`.

Docker (backend + PostgreSQL):

```bash
docker compose up --build
```

## Hospedagem

- **Demonstração (vitrine):** GitHub Pages, em [https://euowender.github.io/pequenos-discipulos/](https://euowender.github.io/pequenos-discipulos/). O workflow `.github/workflows/pages.yml` roda os testes do frontend, gera o build com `VITE_DEMO_MODE=1` e `VITE_BASE=/pequenos-discipulos/` e publica a pasta `frontend/dist`. É só a demonstração estática com dados fictícios — **não há backend no ar**.
- **Sistema completo:** o backend C# e o banco não estão hospedados no momento. Para rodar o sistema de verdade, use as instruções de [Como rodar](#como-rodar) (local ou Docker) ou hospede o backend em qualquer serviço que rode .NET 8 ou Docker (Render, Azure App Service, Fly.io, VPS) e o frontend como site estático apontando `/api` para ele.
- **Banco:** PostgreSQL gerenciado (Neon, Supabase, Render Postgres) via `DATABASE_URL`.
- Variáveis do backend: `JWT_SECRET` (obrigatória em produção), `APP_ENCRYPTION_KEY` (recomendada), `DATABASE_URL`, `Seed__Enabled` (somente para demonstração).

## Decisões técnicas

- `IPagamentoService` separa o domínio financeiro do meio de pagamento: hoje a implementação é manual; um gateway futuro (ex.: Asaas) entra como nova implementação.
- Status "vencida" é calculado na leitura, sem job de atualização: o dado gravado continua "pendente" e a exibição reflete o atraso.
- Listagens com paginação (`pagina`, `tamanho`) e mensagens de erro em pt-BR.
- Seed apenas em desenvolvimento ou com `Seed__Enabled=true`; em produção o banco nasce vazio e a primeira conta administrativa deve ser criada por script/seed controlado. O seed de demonstração inclui avisos, eventos futuros, materiais em PDF e notas/frequências em dois meses para uma aluna, para as conquistas e a evolução aparecerem de imediato.
- **Migrations do EF Core** (`Inicial` e `AvisosEventosMateriais`) são aplicadas na inicialização em bancos relacionais. Bancos antigos criados sem histórico de migrations (via `EnsureCreated`) recebem um baseline seguro: a migration `Inicial` é registrada como aplicada e as seguintes rodam normalmente, sem perda de dados. Em testes (provedor InMemory), o schema é criado com `EnsureCreated`.
- **Modo demo do frontend:** a interceptação acontece em um único ponto (`frontend/src/api.js`): com `VITE_DEMO_MODE=1`, as chamadas `/api/*` são respondidas por `frontend/src/demo/demoApi.js`, que espelha os formatos e regras do backend (inclusive CSV pt-BR e o documento de cobrança) sobre dados em memória com datas relativas a hoje, como o `Seed.cs`. As telas React são exatamente as mesmas do modo real — nenhuma página conhece o modo demo, exceto o banner e os avisos honestos do 2FA simulado. Sem a variável, o comportamento com a API real permanece intacto.

## Limitações

- **Demonstração do GitHub Pages:** dados fictícios em memória (recarregar restaura o estado inicial), senhas públicas, 2FA simulado (aceita qualquer código de 6 dígitos) e nenhum dado sai do navegador. Ela serve para navegar pelas telas e regras do sistema, não para uso real.
- Sem gateway de pagamento: o documento gerado pelo aluno não é boleto bancário e não pode ser pago em banco; o pagamento é combinado com a secretaria e baixado manualmente.
- Sem códigos de recuperação de 2FA (reset assistido).
- Sem envio de e-mails ou mensagens automáticas (lembretes de vencimento ficam para uma etapa futura).
- O limite de tentativas do 2FA é em memória (instância única); em escala, migrar para armazenamento compartilhado.
- Dockerfile e compose foram revisados; o build da imagem não foi executado no ambiente de desenvolvimento (sem Docker), apenas os comandos equivalentes.
