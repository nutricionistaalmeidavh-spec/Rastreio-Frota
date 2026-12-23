import { getCookie, setCookie } from 'hono/cookie';
import { agora, Falha, type C } from './base.ts';
import { aleatorio, sha256 } from './seguranca.ts';

const COOKIE = '__Host-aparelho';
/** Nome que a pessoa reconhece na lista. */
export function nomeDoAparelho(ua: string) {
  const so = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Computador Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Computador Linux' : 'Aparelho';
  const nav = /Edg/.test(ua) ? 'Edge' : /OPR|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return nav ? `${so}, ${nav}` : so;
}
/** Reconhece o aparelho ou cadastra um novo. Bloqueado não passa, mesmo com a senha certa. */
export async function identificar(c: C, usuarioId: string): Promise<string> {
  const db = c.env.DB, t = agora(), chave = getCookie(c, COOKIE), nome = nomeDoAparelho(c.req.header('user-agent') ?? '');
  const a = chave ? await db.prepare('SELECT id, bloqueado_em FROM aparelhos WHERE chave_hash = ?').bind(await sha256(chave)).first<{ id: string; bloqueado_em: string | null }>() : null;
  if (a?.bloqueado_em) throw new Falha(403, 'Este aparelho foi bloqueado. Fale com o administrador.');
  const guardar = (v: string) => setCookie(c, COOKIE, v, { path: '/', secure: true, httpOnly: true, sameSite: 'Strict', maxAge: 390 * 86400 });
  if (a) { guardar(chave!); await db.prepare('UPDATE aparelhos SET usuario_id = ?, nome = ?, visto_em = ? WHERE id = ?').bind(usuarioId, nome, t, a.id).run(); return a.id; }
  const nova = aleatorio(), id = crypto.randomUUID();
  await db.prepare('INSERT INTO aparelhos (id, chave_hash, usuario_id, nome, criado_em, visto_em) VALUES (?,?,?,?,?,?)').bind(id, await sha256(nova), usuarioId, nome, t, t).run();
  guardar(nova); return id;
}
