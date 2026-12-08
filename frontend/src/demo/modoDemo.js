// Modo de demonstração (GitHub Pages): ativo apenas quando a build é feita
// com VITE_DEMO_MODE=1. Sem essa variável, o frontend usa a API real.
export function modoDemoAtivo() {
  const valor = import.meta.env?.VITE_DEMO_MODE;
  return valor === '1' || valor === 'true' || valor === true;
}

export const TEXTO_BANNER_DEMO = 'Versão de demonstração — dados fictícios';
export const TEXTO_2FA_DEMO = 'Demonstração — código aceito para fins de teste';

// Contas públicas da demonstração (as mesmas do seed do backend e do README).
export const CONTAS_DEMO = [
  { rotulo: 'Família (Maria Clara)', email: 'maria@teologia.local', senha: 'aluno123' },
  { rotulo: 'Professor (Pr. Daniel)', email: 'professor@teologia.local', senha: 'prof123' },
  { rotulo: 'Secretaria (Admin, com 2FA demo)', email: 'admin@teologia.local', senha: 'admin123' },
];
