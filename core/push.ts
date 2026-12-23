/** Regras puras do Web Push: para onde pode ir e como o envio é assinado (VAPID). */
const enc = new TextEncoder();
export const b64 = (b: ArrayBuffer | Uint8Array | string) => btoa(typeof b === 'string' ? unescape(encodeURIComponent(b)) : String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Só os serviços dos navegadores: o endereço vem do celular e não pode virar chamada para outro lugar. */
const SERVICOS = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;
export const enderecoValido = (s: string) => { try { const u = new URL(s); return u.protocol === 'https:' && !u.port && SERVICOS.test(u.hostname); } catch { return false; } };

export async function autorizacao(endpoint: string, publica: string, privada: CryptoKey, agora = Date.now()) {
  const corpo = `${b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(agora / 1000) + 12 * 3600, sub: 'https://artisys.dev' }))}`;
  return `vapid t=${corpo}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privada, enc.encode(corpo)))}, k=${publica}`;
}
