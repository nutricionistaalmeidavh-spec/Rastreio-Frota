import { ErroApi } from '../web/src/api.ts';
import type { Config } from '../core/config.ts';

export const PAINEL = '/api/owner/campo', BASE = `${PAINEL}/montador`;
/** Publicar envia as telas inteiras: o prazo é maior que o do resto do sistema. */
export async function pedir<T = any>(rota: string, metodo = 'GET', corpo?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(rota, { method: metodo, headers: corpo ? { 'content-type': 'application/json' } : {}, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(120_000) }); } catch { throw new ErroApi(0, null); }
  const j = await r.json().catch(() => null) as any;
  if (!r.ok) throw new ErroApi(r.status, { erro: r.status === 401 || r.status === 403 ? 'Seu acesso ao painel terminou. Volte ao painel de licenças e entre de novo.' : j?.erro ?? j?.error ?? 'O painel não respondeu como esperado. Tente de novo.' });
  return j as T;
}
export const dados = <T = any>(rota: string, metodo = 'GET', corpo?: unknown) => pedir<T>(`${BASE}/dados${rota}`, metodo, corpo);

export type Cliente = { id: string; nicho: string; nome: string; plano: string; contato: string; cor: string; conta_id: string | null; conta_nome: string | null; url: string | null; versao: string | null; publicado_em: string | null; com_fotos: boolean; instalacao_id: string | null; modo: 'artisys' | 'cliente'; fila: 'pedido' | 'fazendo' | null; pedido_em: string | null; etapa: number; falha: string | null; codigo: string | null; situacao: 'rascunho' | 'mudou' | 'versao_nova' | 'em_dia' };
export type Ficha = Cliente & { revisao: number; versaoNova: string; config: Config };
export type Lista = { clientes: Cliente[]; nichos: string[]; planos: string[]; versao: string; ligado_em: string | null };
