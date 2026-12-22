import versao from '../gerado/versao.json';
import arquivo from '../gerado/config.json';
import { agora, type Env } from './base.ts';
import { gravarEstado, lerEstado, type EstadoBackup } from './backup.ts';

export type LigacaoCentral = { chave: string; url: string; ligada_em: string; ultimo_envio?: string; erro?: string | null };
export const CHAVE_CENTRAL = /^campo_[0-9a-f]{32}_[0-9a-f]{48}$/;
export const versaoAtual = versao.versao;

/** Só números técnicos. Nunca vai nome de cliente, OS, foto, posição, e-mail ou telefone. */
export async function sinal(env: Env, url: string) {
  const ontem = new Date(Date.now() - 864e5).toISOString(), db = env.DB;
  const r = await db.batch<any>([
    db.prepare('SELECT COUNT(*) n FROM usuarios WHERE ativo = 1 AND senha_hash <> \'sem-senha\''), db.prepare('SELECT COUNT(*) n FROM dispositivos WHERE ativo = 1'),
    db.prepare('SELECT COUNT(*) n FROM posicoes WHERE em > ?').bind(ontem), db.prepare('SELECT COUNT(*) n FROM ordens WHERE criado_em > ?').bind(new Date(Date.now() - 30 * 864e5).toISOString()),
    db.prepare('SELECT COALESCE(SUM(tamanho), 0) n FROM anexos'),
  ]);
  const n = (i: number) => Number(r[i]!.results[0]?.n ?? 0), b = await lerEstado<EstadoBackup>(db, 'backup');
  return { versao: versaoAtual, nicho: arquivo.nicho, url, em: agora(), usuarios: n(0), aparelhos: n(1), posicoes24h: n(2), ordens30d: n(3), bancoBytes: r[0]!.meta.size_after ?? 0, arquivosBytes: n(4), backupEm: b?.pronto ? b.fim : null };
}

export async function enviarSinal(env: Env): Promise<LigacaoCentral | null> {
  const l = await lerEstado<LigacaoCentral>(env.DB, 'central');
  if (!l) return null;
  let erro: string | null = null;
  try {
    const r = await fetch(`${env.CENTRAL_URL || 'https://artisys.dev'}/api/public/campo/sinal`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${l.chave}` }, body: JSON.stringify(await sinal(env, l.url)), signal: AbortSignal.timeout(15_000), redirect: 'manual' });
    if (!r.ok) erro = r.status === 401 ? 'A Central não reconheceu a chave. Peça uma nova.' : `A Central respondeu com erro ${r.status}.`;
  } catch { erro = 'Não foi possível falar com a Central agora.'; }
  const novo = { ...l, erro, ...(erro ? {} : { ultimo_envio: agora() }) };
  await gravarEstado(env.DB, 'central', novo);
  return novo;
}
