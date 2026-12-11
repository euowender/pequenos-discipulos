// Modo de demonstração (GitHub Pages): ativo apenas quando a build é feita
// com VITE_DEMO_MODE=1. Sem essa variável, o frontend usa a API real.
export function modoDemoAtivo() {
  const valor = import.meta.env?.VITE_DEMO_MODE;
  return valor === '1' || valor === 'true' || valor === true;
}

export const TEXTO_BANNER_DEMO = 'Versão de demonstração — dados fictícios';
export const TEXTO_2FA_DEMO = 'Demonstração — código aceito para fins de teste';
