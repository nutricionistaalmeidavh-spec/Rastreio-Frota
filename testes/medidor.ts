// Worker de teste: o mesmo sistema, contando as linhas que cada pedido lê e grava no banco.
import app from '../api/index.ts';

type Medida = { lidas: number; gravadas: number };
function medir(db: any, m: Medida) {
  const somar = (r: any) => { m.lidas += r.meta.rows_read ?? 0; m.gravadas += r.meta.rows_written ?? 0; return r; };
  const envolver = (s: any): any => ({ puro: s, bind: (...a: unknown[]) => envolver(s.bind(...a)), all: async () => somar(await s.all()), run: async () => somar(await s.run()), first: async (k?: string) => { const l = somar(await s.all()).results[0] ?? null; return k && l ? l[k] : l; } });
  return { prepare: (q: string) => envolver(db.prepare(q)), batch: async (l: any[]) => (await db.batch(l.map((x) => x.puro))).map(somar) };
}
export default {
  async fetch(r: Request, env: any, c: any) {
    const m: Medida = { lidas: 0, gravadas: 0 }, x = await app.fetch(r, { ...env, DB: medir(env.DB, m) }, c), h = new Headers(x.headers);
    h.set('x-lidas', String(m.lidas)); h.set('x-gravadas', String(m.gravadas));
    return new Response(x.body, { status: x.status, headers: h });
  },
  scheduled: (e: any, env: any, c: any) => app.scheduled!(e, env, c),
};
