using System.Text;
using GestaoTeologia.Api.Infra;
using GestaoTeologia.Api.Servicos;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// Banco: PostgreSQL se DATABASE_URL/ConnectionStrings:Postgres existir; senão SQLite local.
var pg = builder.Configuration["DATABASE_URL"] ?? builder.Configuration.GetConnectionString("Postgres");
builder.Services.AddDbContext<AppDbContext>(opt =>
{
    if (!string.IsNullOrWhiteSpace(pg)) opt.UseNpgsql(pg);
    else opt.UseSqlite(builder.Configuration.GetConnectionString("Sqlite") ?? "Data Source=gestao-teologia.db");
});

builder.Services.AddScoped<JwtService>();
builder.Services.AddScoped<TotpService>();
builder.Services.AddScoped<CriptografiaService>();
builder.Services.AddSingleton<Desafio2faRateLimit>();
builder.Services.AddSingleton<LoginRateLimit>();
builder.Services.AddSingleton<LimiteRegistroPorIp>();
builder.Services.AddSingleton<LimiteMonitoramentoPorIp>();
builder.Services.AddScoped<Recuperacao2faService>();
builder.Services.AddScoped<AuditoriaAcessoService>();
builder.Services.AddScoped<IPagamentoService, PagamentoManualService>();
builder.Services.AddScoped<MensalidadeService>();
builder.Services.AddSingleton<DevocionalService>();
builder.Services.AddSingleton<ConquistaService>();

// Segredo do JWT: fora de desenvolvimento/teste, ele é obrigatório e
// forte. O fallback antigo era público no repositório: se a variável de
// ambiente faltasse em produção, qualquer pessoa forjaria um token de
// secretaria com o segredo conhecido. Agora a aplicação nem sobe.
const string SegredoDev = "segredo-dev-apenas-para-desenvolvimento-local-123456";
var jwtSecret = builder.Configuration["Jwt:Secret"];
var ambienteLivre = builder.Environment.IsDevelopment() || builder.Environment.IsEnvironment("Testing");
if (string.IsNullOrWhiteSpace(jwtSecret))
{
    if (!ambienteLivre)
        throw new InvalidOperationException("Jwt:Secret não configurado. Defina a variável Jwt__Secret (32+ caracteres) no ambiente de produção.");
    jwtSecret = SegredoDev;
}
else if (!ambienteLivre && (jwtSecret.Length < 32 || jwtSecret == SegredoDev))
{
    throw new InvalidOperationException("Jwt:Secret fraco ou igual ao segredo de desenvolvimento. Defina Jwt__Secret com 32+ caracteres aleatórios.");
}
builder.Configuration["Jwt:Secret"] = jwtSecret;
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(opt =>
    {
        opt.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(5),
        };
        opt.Events = new JwtBearerEvents
        {
            OnTokenValidated = async ctx =>
            {
                // Token de desafio 2FA nunca serve como acesso.
                if (ctx.Principal?.FindFirst("proposito")?.Value != "acesso")
                {
                    ctx.Fail("Token sem propósito de acesso.");
                    return;
                }
                // Versão do token: trocar a senha ou sair sobe a versão no
                // banco e os tokens antigos param de valer imediatamente.
                var sub = ctx.Principal.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
                    ?? ctx.Principal.FindFirst("sub")?.Value;
                if (!int.TryParse(sub, out var usuarioId))
                {
                    ctx.Fail("Token sem usuário.");
                    return;
                }
                var tvToken = int.TryParse(ctx.Principal.FindFirst("tv")?.Value, out var tv) ? tv : 0;
                var db = ctx.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var tvBanco = await db.Usuarios.Where(u => u.Id == usuarioId)
                    .Select(u => (int?)u.TokenVersao).FirstOrDefaultAsync();
                if (tvBanco is null || tvBanco.Value != tvToken)
                    ctx.Fail("Token revogado. Faça login novamente.");
            }
        };
    });
builder.Services.AddAuthorization();
builder.Services.AddControllers().ConfigureApiBehaviorOptions(o =>
{
    o.InvalidModelStateResponseFactory = ctx =>
    {
        var erros = ctx.ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
        return new BadRequestObjectResult(new { erro = string.Join(" ", erros) });
    };
});
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(o => o.SwaggerDoc("v1", new Microsoft.OpenApi.Models.OpenApiInfo { Title = "Pequenos Discípulos — API", Version = "v1" }));
builder.Services.AddProblemDetails();
// CORS só para as origens do próprio site (configurável por
// Cors:Origens, separadas por ';'). Antes era qualquer origem.
var origensCors = (builder.Configuration["Cors:Origens"] ?? "https://pequenos-discipulos-pi.vercel.app")
    .Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
    .ToList();
if (ambienteLivre)
{
    origensCors.Add("http://localhost:5173");
    origensCors.Add("http://127.0.0.1:5173");
}
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(origensCors.ToArray()).AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await BancoSetup.InicializarAsync(db);
    if (app.Environment.IsDevelopment() || builder.Configuration.GetValue<bool>("Seed:Enabled"))
        await Seed.AplicarAsync(db, builder.Configuration, app.Environment.IsProduction());
}

app.UseExceptionHandler();
// Cabeçalhos de segurança em tudo; respostas da API sem cache (são dados
// de crianças e famílias: nada de proxy ou navegador guardando cópia).
app.Use(async (ctx, next) =>
{
    ctx.Response.OnStarting(() =>
    {
        ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
        ctx.Response.Headers["X-Frame-Options"] = "DENY";
        ctx.Response.Headers["Referrer-Policy"] = "no-referrer";
        ctx.Response.Headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'";
        if (ctx.Request.Path.StartsWithSegments("/api"))
            ctx.Response.Headers["Cache-Control"] = "no-store";
        return Task.CompletedTask;
    });
    await next();
});
// Swagger expõe o mapa completo da API: só em desenvolvimento.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapGet("/saude", () => Results.Ok(new { status = "ok" }));

app.Run();

public partial class Program { }
