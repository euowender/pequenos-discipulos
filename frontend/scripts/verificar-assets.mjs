import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(process.cwd(), 'dist');
const assets = join(dist, 'assets');
const falhas = [];

function assinaturaWebp(bytes) {
  return bytes.length > 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}
function assinaturaPng(bytes) {
  return bytes.length > 8 && bytes[0] === 0x89 && bytes.toString('ascii', 1, 4) === 'PNG';
}
function assinaturaIco(bytes) {
  return bytes.length > 4 && bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00;
}

if (!existsSync(assets)) falhas.push('dist/assets não existe');
else {
  const webps = readdirSync(assets).filter((nome) => nome.endsWith('.webp'));
  if (!webps.some((nome) => nome.startsWith('arca-noe-faixa-960-'))) falhas.push('asset da arca não foi emitido');
  for (const nome of webps) {
    const bytes = readFileSync(join(assets, nome));
    if (!assinaturaWebp(bytes)) falhas.push(`${nome} não é WebP binário válido`);
  }
}

for (const [nome, validar] of [['favicon.ico', assinaturaIco], ['apple-touch-icon.png', assinaturaPng], ['favicon-32.png', assinaturaPng], ['icone-512.png', assinaturaPng]]) {
  const caminho = join(dist, nome);
  if (!existsSync(caminho)) falhas.push(`${nome} não foi emitido`);
  else if (!validar(readFileSync(caminho))) falhas.push(`${nome} não tem assinatura binária válida`);
}

if (falhas.length) {
  console.error(`Verificação de assets falhou:\n- ${falhas.join('\n- ')}`);
  process.exit(1);
}
console.log('Assets binários verificados: WebP e ícones válidos.');
