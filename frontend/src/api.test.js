import { describe, it, expect, beforeEach } from 'vitest';
import { salvarToken, lerToken, limparToken } from './api.js';

describe('token de acesso', () => {
  beforeEach(() => localStorage.clear());
  it('salva e lê o token', () => { salvarToken('abc'); expect(lerToken()).toBe('abc'); });
  it('limpa o token', () => { salvarToken('abc'); limparToken(); expect(lerToken()).toBeNull(); });
  it('sem token retorna null', () => { expect(lerToken()).toBeNull(); });
});
