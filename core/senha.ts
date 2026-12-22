// O esforço pesado da senha roda no aparelho da pessoa. O servidor guarda só um HMAC do resultado:
// quem roubar o banco ainda paga as 600 mil rodadas por tentativa, e o Worker responde dentro dos 10 ms do plano gratuito.
const RODADAS = 600_000;
const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const normalizarEmail = (e: string) => e.trim().toLowerCase();

export async function derivarSenha(email: string, senha: string): Promise<string> {
  const enc = new TextEncoder();
  const chave = await crypto.subtle.importKey('raw', enc.encode(senha.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const sal = enc.encode(`artisys-campo:v1:${normalizarEmail(email)}`);
  return b64url(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: RODADAS }, chave, 256));
}

export const SENHA_MINIMA = 12;
