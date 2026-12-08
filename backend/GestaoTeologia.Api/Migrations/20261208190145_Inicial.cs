using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace GestaoTeologia.Api.Migrations
{
    /// Migration gerada com o provider Npgsql (produção/Neon) via AppDbContextFactory
    /// e adaptada para os dois providers: os tipos de coluna são escolhidos pelo
    /// ActiveProvider (PostgreSQL: timestamp with time zone, date, numeric, boolean,
    /// identity; SQLite local: TEXT/INTEGER com autoincrement). O ID da migration é
    /// o original, já registrado no histórico dos bancos existentes.
    public partial class Inicial : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Tipos por provider: PostgreSQL (produção) usa timestamp with time zone,
            // date, numeric e boolean; SQLite (dev local) usa TEXT/INTEGER. Fixar o
            // tipo na operação evita que o model do snapshot (Npgsql) vaze tipos do
            // PostgreSQL para o SQLite e vice-versa.
            var npgsql = migrationBuilder.ActiveProvider == "Npgsql.EntityFrameworkCore.PostgreSQL";
            var tipoInteiro = npgsql ? "integer" : "INTEGER";
            var tipoTexto = npgsql ? "text" : "TEXT";
            var tipoDataHora = npgsql ? "timestamp with time zone" : "TEXT";
            var tipoData = npgsql ? "date" : "TEXT";
            var tipoBool = npgsql ? "boolean" : "INTEGER";
            var tipoDecimal102 = npgsql ? "numeric(10,2)" : "TEXT";
            var tipoDecimal42 = npgsql ? "numeric(4,2)" : "TEXT";
            migrationBuilder.CreateTable(
                name: "Alunos",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    Nome = table.Column<string>(type: tipoTexto, nullable: false),
                    Cpf = table.Column<string>(type: tipoTexto, nullable: false),
                    Email = table.Column<string>(type: tipoTexto, nullable: false),
                    Telefone = table.Column<string>(type: tipoTexto, nullable: false),
                    DataNascimento = table.Column<DateOnly>(type: tipoData, nullable: false),
                    CriadoEm = table.Column<DateTime>(type: tipoDataHora, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Alunos", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Cursos",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    Nome = table.Column<string>(type: tipoTexto, nullable: false),
                    Descricao = table.Column<string>(type: tipoTexto, nullable: false),
                    CargaHoraria = table.Column<int>(type: tipoInteiro, nullable: false),
                    ValorMensalidade = table.Column<decimal>(type: tipoDecimal102, precision: 10, scale: 2, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Cursos", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Professores",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    Nome = table.Column<string>(type: tipoTexto, nullable: false),
                    Email = table.Column<string>(type: tipoTexto, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Professores", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Turmas",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    Nome = table.Column<string>(type: tipoTexto, nullable: false),
                    Periodo = table.Column<string>(type: tipoTexto, nullable: false),
                    CursoId = table.Column<int>(type: tipoInteiro, nullable: false),
                    ProfessorId = table.Column<int>(type: tipoInteiro, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Turmas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Turmas_Cursos_CursoId",
                        column: x => x.CursoId,
                        principalTable: "Cursos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Turmas_Professores_ProfessorId",
                        column: x => x.ProfessorId,
                        principalTable: "Professores",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Usuarios",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    Nome = table.Column<string>(type: tipoTexto, nullable: false),
                    Email = table.Column<string>(type: tipoTexto, nullable: false),
                    SenhaHash = table.Column<string>(type: tipoTexto, nullable: false),
                    Papel = table.Column<int>(type: tipoInteiro, nullable: false),
                    AlunoId = table.Column<int>(type: tipoInteiro, nullable: true),
                    ProfessorId = table.Column<int>(type: tipoInteiro, nullable: true),
                    TotpSecretCriptografado = table.Column<string>(type: tipoTexto, nullable: true),
                    TotpAtivado = table.Column<bool>(type: tipoBool, nullable: false),
                    CriadoEm = table.Column<DateTime>(type: tipoDataHora, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Usuarios", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Usuarios_Alunos_AlunoId",
                        column: x => x.AlunoId,
                        principalTable: "Alunos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_Usuarios_Professores_ProfessorId",
                        column: x => x.ProfessorId,
                        principalTable: "Professores",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "Disciplinas",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    Nome = table.Column<string>(type: tipoTexto, nullable: false),
                    TurmaId = table.Column<int>(type: tipoInteiro, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Disciplinas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Disciplinas_Turmas_TurmaId",
                        column: x => x.TurmaId,
                        principalTable: "Turmas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Matriculas",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    AlunoId = table.Column<int>(type: tipoInteiro, nullable: false),
                    TurmaId = table.Column<int>(type: tipoInteiro, nullable: false),
                    Status = table.Column<int>(type: tipoInteiro, nullable: false),
                    DataMatricula = table.Column<DateOnly>(type: tipoData, nullable: false),
                    DiaVencimento = table.Column<int>(type: tipoInteiro, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Matriculas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Matriculas_Alunos_AlunoId",
                        column: x => x.AlunoId,
                        principalTable: "Alunos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Matriculas_Turmas_TurmaId",
                        column: x => x.TurmaId,
                        principalTable: "Turmas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Frequencias",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    DisciplinaId = table.Column<int>(type: tipoInteiro, nullable: false),
                    AlunoId = table.Column<int>(type: tipoInteiro, nullable: false),
                    Data = table.Column<DateOnly>(type: tipoData, nullable: false),
                    Presente = table.Column<bool>(type: tipoBool, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Frequencias", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Frequencias_Alunos_AlunoId",
                        column: x => x.AlunoId,
                        principalTable: "Alunos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Frequencias_Disciplinas_DisciplinaId",
                        column: x => x.DisciplinaId,
                        principalTable: "Disciplinas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Notas",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    DisciplinaId = table.Column<int>(type: tipoInteiro, nullable: false),
                    AlunoId = table.Column<int>(type: tipoInteiro, nullable: false),
                    Tipo = table.Column<int>(type: tipoInteiro, nullable: false),
                    Valor = table.Column<decimal>(type: tipoDecimal42, precision: 4, scale: 2, nullable: false),
                    Data = table.Column<DateOnly>(type: tipoData, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Notas", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Notas_Alunos_AlunoId",
                        column: x => x.AlunoId,
                        principalTable: "Alunos",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Notas_Disciplinas_DisciplinaId",
                        column: x => x.DisciplinaId,
                        principalTable: "Disciplinas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Mensalidades",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    MatriculaId = table.Column<int>(type: tipoInteiro, nullable: false),
                    CompetenciaAno = table.Column<int>(type: tipoInteiro, nullable: false),
                    CompetenciaMes = table.Column<int>(type: tipoInteiro, nullable: false),
                    Valor = table.Column<decimal>(type: tipoDecimal102, precision: 10, scale: 2, nullable: false),
                    Vencimento = table.Column<DateOnly>(type: tipoData, nullable: false),
                    Status = table.Column<int>(type: tipoInteiro, nullable: false),
                    FormaPagamento = table.Column<int>(type: tipoInteiro, nullable: true),
                    DataPagamento = table.Column<DateOnly>(type: tipoData, nullable: true),
                    Observacao = table.Column<string>(type: tipoTexto, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Mensalidades", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Mensalidades_Matriculas_MatriculaId",
                        column: x => x.MatriculaId,
                        principalTable: "Matriculas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Alunos_Cpf",
                table: "Alunos",
                column: "Cpf",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Disciplinas_TurmaId",
                table: "Disciplinas",
                column: "TurmaId");

            migrationBuilder.CreateIndex(
                name: "IX_Frequencias_AlunoId",
                table: "Frequencias",
                column: "AlunoId");

            migrationBuilder.CreateIndex(
                name: "IX_Frequencias_DisciplinaId_AlunoId_Data",
                table: "Frequencias",
                columns: new[] { "DisciplinaId", "AlunoId", "Data" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Matriculas_AlunoId_TurmaId",
                table: "Matriculas",
                columns: new[] { "AlunoId", "TurmaId" });

            migrationBuilder.CreateIndex(
                name: "IX_Matriculas_TurmaId",
                table: "Matriculas",
                column: "TurmaId");

            migrationBuilder.CreateIndex(
                name: "IX_Mensalidades_MatriculaId_CompetenciaAno_CompetenciaMes",
                table: "Mensalidades",
                columns: new[] { "MatriculaId", "CompetenciaAno", "CompetenciaMes" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Notas_AlunoId",
                table: "Notas",
                column: "AlunoId");

            migrationBuilder.CreateIndex(
                name: "IX_Notas_DisciplinaId",
                table: "Notas",
                column: "DisciplinaId");

            migrationBuilder.CreateIndex(
                name: "IX_Turmas_CursoId",
                table: "Turmas",
                column: "CursoId");

            migrationBuilder.CreateIndex(
                name: "IX_Turmas_ProfessorId",
                table: "Turmas",
                column: "ProfessorId");

            migrationBuilder.CreateIndex(
                name: "IX_Usuarios_AlunoId",
                table: "Usuarios",
                column: "AlunoId");

            migrationBuilder.CreateIndex(
                name: "IX_Usuarios_Email",
                table: "Usuarios",
                column: "Email",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Usuarios_ProfessorId",
                table: "Usuarios",
                column: "ProfessorId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Frequencias");

            migrationBuilder.DropTable(
                name: "Mensalidades");

            migrationBuilder.DropTable(
                name: "Notas");

            migrationBuilder.DropTable(
                name: "Usuarios");

            migrationBuilder.DropTable(
                name: "Matriculas");

            migrationBuilder.DropTable(
                name: "Disciplinas");

            migrationBuilder.DropTable(
                name: "Alunos");

            migrationBuilder.DropTable(
                name: "Turmas");

            migrationBuilder.DropTable(
                name: "Cursos");

            migrationBuilder.DropTable(
                name: "Professores");
        }
    }
}
