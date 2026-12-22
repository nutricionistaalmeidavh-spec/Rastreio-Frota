import type { Env } from './base.ts';
import { Falha } from './base.ts';

const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const aleatorio = (bytes = 32) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

export async function hashSenha(env: Env, sal: string, derivada: string) {
  if (!env.SEGREDO_SENHAS || env.SEGREDO_SENHAS.length < 32) throw new Falha(503, 'O sistema ainda não terminou de ser configurado.');
  const k = await crypto.subtle.importKey('raw', enc.encode(env.SEGREDO_SENHAS), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(`${sal}:${derivada}`)));
}

/** Comparação sem atalho: compara os resumos, que têm sempre o mesmo tamanho. */
export async function iguais(a: string, b: string) {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
