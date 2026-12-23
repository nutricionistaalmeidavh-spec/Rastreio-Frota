/** Aviso no celular (Web Push). O envio vai sem conteúdo: o app acorda e busca o texto com a própria sessão, então nada da loja passa pelo serviço do navegador. */
import { agora, type Env } from './base.ts';
import { lerEstado } from './backup.ts';
import { autorizacao, b64 } from '../core/push.ts';

const enc = new TextEncoder();
const de64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const CURVA = { name: 'ECDSA', namedCurve: 'P-256' };
type Guardada = { publica: string; iv: string; privada: string };

const cofre = async (env: Env) => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(`avisos:${env.SEGREDO_SENHAS}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function chaves(env: Env): Promise<{ publica: string; privada: CryptoKey }> {
  let g = await lerEstado<Guardada>(env.DB, 'avisos');
  if (!g) {
    const par = await crypto.subtle.generateKey(CURVA, true, ['sign', 'verify']) as CryptoKeyPair, iv = crypto.getRandomValues(new Uint8Array(12));
    const jwk = JSON.stringify(await crypto.subtle.exportKey('jwk', par.privateKey));
    const nova: Guardada = { publica: b64(await crypto.subtle.exportKey('raw', par.publicKey) as ArrayBuffer), iv: b64(iv), privada: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cofre(env), enc.encode(jwk))) };
    // Dois pedidos ao mesmo tempo: fica a primeira chave gravada.
    await env.DB.prepare("INSERT INTO manutencao (chave, json) VALUES ('avisos', ?) ON CONFLICT(chave) DO NOTHING").bind(JSON.stringify(nova)).run();
    g = (await lerEstado<Guardada>(env.DB, 'avisos'))!;
  }
  const jwk = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: de64(g.iv) }, await cofre(env), de64(g.privada))));
  return { publica: g.publica, privada: await crypto.subtle.importKey('jwk', jwk, CURVA, false, ['sign']) };
}
export const chavePublica = async (env: Env) => (await chaves(env)).publica;

export async function acordar(env: Env, soDinheiro: boolean) {
  const { results } = await env.DB.prepare(`SELECT a.endpoint FROM avisos_aparelhos a JOIN usuarios u ON u.id = a.usuario_id WHERE u.ativo = 1 AND u.perfil = 'admin' ${soDinheiro ? 'AND u.ve_dinheiro = 1' : ''} AND EXISTS (SELECT 1 FROM sessoes s WHERE s.aparelho_id = a.aparelho_id AND s.usuario_id = a.usuario_id AND s.expira_em > ?) LIMIT 30`).bind(agora()).all<{ endpoint: string }>();
  if (!results.length) return;
  const k = await chaves(env), mortos: string[] = [];
  await Promise.all(results.map(async ({ endpoint }) => {
    try {
      const r = await fetch(endpoint, { method: 'POST', redirect: 'manual', headers: { authorization: await autorizacao(endpoint, k.publica, k.privada), ttl: '43200', urgency: 'normal' } });
      if (r.status === 404 || r.status === 410) mortos.push(endpoint);
      else if (!r.ok) console.error(JSON.stringify({ nivel: 'erro', rotina: 'aviso', status: r.status, servico: new URL(endpoint).hostname }));
    } catch (e) { console.error(JSON.stringify({ nivel: 'erro', rotina: 'aviso', mensagem: (e as Error).message })); }
  }));
  if (mortos.length) await env.DB.prepare('DELETE FROM avisos_aparelhos WHERE endpoint IN (SELECT value FROM json_each(?))').bind(JSON.stringify(mortos)).run();
}
