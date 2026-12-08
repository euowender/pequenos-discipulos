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
    public partial class AvisosEventosMateriais : Migration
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
                name: "Avisos",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    Titulo = table.Column<string>(type: tipoTexto, nullable: false),
                    Texto = table.Column<string>(type: tipoTexto, nullable: false),
                    AutorUsuarioId = table.Column<int>(type: tipoInteiro, nullable: false),
                    AutorNome = table.Column<string>(type: tipoTexto, nullable: false),
                    AutorPapel = table.Column<string>(type: tipoTexto, nullable: false),
                    TurmaId = table.Column<int>(type: tipoInteiro, nullable: true),
                    CriadoEm = table.Column<DateTime>(type: tipoDataHora, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Avisos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Avisos_Turmas_TurmaId",
                        column: x => x.TurmaId,
                        principalTable: "Turmas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "Eventos",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    Titulo = table.Column<string>(type: tipoTexto, nullable: false),
                    Descricao = table.Column<string>(type: tipoTexto, nullable: false),
                    Data = table.Column<DateOnly>(type: tipoData, nullable: false),
                    Hora = table.Column<string>(type: tipoTexto, nullable: false),
                    Local = table.Column<string>(type: tipoTexto, nullable: false),
                    Tipo = table.Column<int>(type: tipoInteiro, nullable: false),
                    TurmaId = table.Column<int>(type: tipoInteiro, nullable: true),
                    CriadoEm = table.Column<DateTime>(type: tipoDataHora, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Eventos", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Eventos_Turmas_TurmaId",
                        column: x => x.TurmaId,
                        principalTable: "Turmas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "Materiais",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    Titulo = table.Column<string>(type: tipoTexto, nullable: false),
                    Descricao = table.Column<string>(type: tipoTexto, nullable: false),
                    Tipo = table.Column<int>(type: tipoInteiro, nullable: false),
                    Url = table.Column<string>(type: tipoTexto, nullable: false),
                    TurmaId = table.Column<int>(type: tipoInteiro, nullable: true),
                    CriadoEm = table.Column<DateTime>(type: tipoDataHora, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Materiais", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Materiais_Turmas_TurmaId",
                        column: x => x.TurmaId,
                        principalTable: "Turmas",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Avisos_TurmaId",
                table: "Avisos",
                column: "TurmaId");

            migrationBuilder.CreateIndex(
                name: "IX_Eventos_TurmaId",
                table: "Eventos",
                column: "TurmaId");

            migrationBuilder.CreateIndex(
                name: "IX_Materiais_TurmaId",
                table: "Materiais",
                column: "TurmaId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Avisos");

            migrationBuilder.DropTable(
                name: "Eventos");

            migrationBuilder.DropTable(
                name: "Materiais");
        }
    }
}
