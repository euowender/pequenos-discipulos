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
builder.Services.AddScoped<Recuperacao2faService>();
builder.Services.AddScoped<AuditoriaAcessoService>();
builder.Services.AddScoped<IPagamentoService, PagamentoManualService>();
builder.Services.AddScoped<MensalidadeService>();
builder.Services.AddSingleton<DevocionalService>();
builder.Services.AddSingleton<ConquistaService>();

var jwtSecret = builder.Configuration["Jwt:Secret"] ?? "segredo-dev-apenas-para-desenvolvimento-local-123456";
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
            OnTokenValidated = ctx =>
            {
                // Token de desafio 2FA nunca serve como acesso.
                if (ctx.Principal?.FindFirst("proposito")?.Value != "acesso") ctx.Fail("Token sem propósito de acesso.");
                return Task.CompletedTask;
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
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await BancoSetup.InicializarAsync(db);
    if (app.Environment.IsDevelopment() || builder.Configuration.GetValue<bool>("Seed:Enabled"))
        await Seed.AplicarAsync(db);
}

app.UseExceptionHandler();
app.UseSwagger();
app.UseSwaggerUI();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapGet("/saude", () => Results.Ok(new { status = "ok" }));

app.Run();

public partial class Program { }
