using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace GestaoTeologia.Api.Migrations
{
    /// <inheritdoc />
    public partial class LembretesCobranca : Migration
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
                name: "LembretesCobranca",
                columns: table => new
                {
                    Id = table.Column<int>(type: tipoInteiro, nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn)
                        .Annotation("Sqlite:Autoincrement", true),
                    MensalidadeId = table.Column<int>(type: tipoInteiro, nullable: false),
                    Canal = table.Column<string>(type: tipoTexto, nullable: false),
                    RegistradoEm = table.Column<DateTime>(type: tipoDataHora, nullable: false),
                    RegistradoPorUsuarioId = table.Column<int>(type: tipoInteiro, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LembretesCobranca", x => x.Id);
                    table.ForeignKey(
                        name: "FK_LembretesCobranca_Mensalidades_MensalidadeId",
                        column: x => x.MensalidadeId,
                        principalTable: "Mensalidades",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_LembretesCobranca_MensalidadeId_RegistradoEm",
                table: "LembretesCobranca",
                columns: new[] { "MensalidadeId", "RegistradoEm" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "LembretesCobranca");
        }
    }
}
