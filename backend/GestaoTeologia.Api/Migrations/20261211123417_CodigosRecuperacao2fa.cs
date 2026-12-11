using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace GestaoTeologia.Api.Migrations
{
    /// <inheritdoc />
    public partial class CodigosRecuperacao2fa : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Mesmo padrão das migrations anteriores: tipos escolhidos pelo
            // ActiveProvider para não vazar tipos do PostgreSQL para o SQLite.
            var npgsql = migrationBuilder.ActiveProvider == "Npgsql.EntityFrameworkCore.PostgreSQL";
            var tipoInteiro = npgsql ? "integer" : "INTEGER";
            var tipoTexto = npgsql ? "text" : "TEXT";
            var tipoDataHora = npgsql ? "timestamp with time zone" : "TEXT";

            migrationBuilder.CreateTable(
                name: "CodigosRecuperacao2fa",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    UsuarioId = table.Column<int>(type: tipoInteiro, nullable: false),
                    Hash = table.Column<string>(type: tipoTexto, nullable: false),
                    CriadoEm = table.Column<DateTime>(type: tipoDataHora, nullable: false),
                    UsadoEm = table.Column<DateTime>(type: tipoDataHora, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CodigosRecuperacao2fa", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CodigosRecuperacao2fa_Usuarios_UsuarioId",
                        column: x => x.UsuarioId,
                        principalTable: "Usuarios",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CodigosRecuperacao2fa_UsuarioId_Hash",
                table: "CodigosRecuperacao2fa",
                columns: new[] { "UsuarioId", "Hash" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CodigosRecuperacao2fa");
        }
    }
}
