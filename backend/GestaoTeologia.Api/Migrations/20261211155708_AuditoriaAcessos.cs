using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace GestaoTeologia.Api.Migrations
{
    /// <inheritdoc />
    public partial class AuditoriaAcessos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Mesmo padrão das migrations anteriores: tipos escolhidos pelo
            // ActiveProvider para não vazar tipos do PostgreSQL para o SQLite.
            var npgsql = migrationBuilder.ActiveProvider == "Npgsql.EntityFrameworkCore.PostgreSQL";
            var tipoInteiro = npgsql ? "integer" : "INTEGER";
            var tipoTexto = npgsql ? "text" : "TEXT";
            var tipoBooleano = npgsql ? "boolean" : "INTEGER";
            var tipoDataHora = npgsql ? "timestamp with time zone" : "TEXT";

            migrationBuilder.CreateTable(
                name: "RegistrosAcesso",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    UsuarioId = table.Column<int>(type: tipoInteiro, nullable: true),
                    Email = table.Column<string>(type: tipoTexto, nullable: false),
                    Papel = table.Column<string>(type: tipoTexto, nullable: false),
                    Tipo = table.Column<string>(type: tipoTexto, nullable: false),
                    Sucesso = table.Column<bool>(type: tipoBooleano, nullable: false),
                    Ip = table.Column<string>(type: tipoTexto, nullable: false),
                    AgenteUsuario = table.Column<string>(type: tipoTexto, nullable: false),
                    CriadoEm = table.Column<DateTime>(type: tipoDataHora, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RegistrosAcesso", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RegistrosAcesso_Usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "Usuarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RegistrosAcesso_CriadoEm",
                table: "RegistrosAcesso",
                column: "CriadoEm");

            migrationBuilder.CreateIndex(
                name: "IX_RegistrosAcesso_Email_CriadoEm",
                table: "RegistrosAcesso",
                columns: new[] { "Email", "CriadoEm" });

            migrationBuilder.CreateIndex(
                name: "IX_RegistrosAcesso_UsuarioId",
                table: "RegistrosAcesso",
                column: "UsuarioId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RegistrosAcesso");
        }
    }
}
