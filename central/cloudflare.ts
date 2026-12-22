import { Falha } from './falha.ts';

/** Chamadas à API da Cloudflare com o acesso guardado no cofre. */
export class Nuvem {
  token: string; base: string;
  constructor(token: string, base = 'https://api.cloudflare.com/client/v4') { this.token = token; this.base = base; }
  async cru(metodo: string, rota: string, corpo?: unknown, token = this.token) {
    const forma = corpo instanceof FormData;
    let r: Response;
    try { r = await fetch(`${this.base}${rota}`, { method: metodo, headers: { authorization: `Bearer ${token}`, ...(corpo && !forma ? { 'content-type': 'application/json' } : {}) }, body: forma ? corpo : corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(60_000) }); }
    catch { throw new Falha(502, 'A Cloudflare não respondeu. Tente de novo; o que já foi feito não se perde.'); }
    const j = await r.json().catch(() => null) as { success?: boolean; result?: any; errors?: { code: number; message: string }[] } | null;
    return { status: r.status, ok: r.ok && j?.success !== false, result: j?.result, erros: j?.errors ?? [] };
  }
  async pedir<T = any>(o_que: string, metodo: string, rota: string, corpo?: unknown, token?: string): Promise<T> {
    const r = await this.cru(metodo, rota, corpo, token);
    if (r.ok) return r.result as T;
    const e = r.erros[0];
    if (r.status === 401 || r.status === 403) throw new Falha(409, `A Cloudflare não deu permissão para ${o_que}. Confira se o acesso tem todas as permissões e se você ainda é membro da conta.`);
    throw new Falha(502, `Não consegui ${o_que}. A Cloudflare respondeu: ${e ? `${e.message} (${e.code})` : `erro ${r.status}`}`);
  }
}
