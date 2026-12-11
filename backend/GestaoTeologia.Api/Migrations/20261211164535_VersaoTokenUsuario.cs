using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace GestaoTeologia.Api.Migrations
{
    /// <inheritdoc />
    public partial class VersaoTokenUsuario : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Mesmo padrão das migrations anteriores: tipo pelo ActiveProvider
            // para não vazar tipo do PostgreSQL para o SQLite.
            var tipoInteiro = migrationBuilder.ActiveProvider == "Npgsql.EntityFrameworkCore.PostgreSQL" ? "integer" : "INTEGER";

            migrationBuilder.AddColumn<int>(
                name: "TokenVersao",
                table: "Usuarios",
                type: tipoInteiro,
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "TokenVersao",
                table: "Usuarios");
        }
    }
}
