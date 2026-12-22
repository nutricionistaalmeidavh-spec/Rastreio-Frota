import { useCallback, useEffect, useRef, useState } from 'react';

export class ErroApi extends Error {
  status: number; campos: Record<string, string>; codigo?: string; conflitos?: any[];
  constructor(status: number, c: any) { super(c?.erro ?? 'Sem conexão. Confira a internet e tente de novo.'); this.status = status; this.campos = c?.campos ?? {}; this.codigo = c?.codigo; this.conflitos = c?.conflitos; }
}
export async function api<T = any>(rota: string, metodo = 'GET', corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${rota}`, { method: metodo, headers: corpo && !(corpo instanceof Blob) ? { 'content-type': 'application/json' } : {}, signal: AbortSignal.timeout(corpo instanceof Blob ? 90_000 : rota === '/eu' ? 8_000 : 25_000), body: corpo instanceof Blob ? corpo : corpo ? JSON.stringify(corpo) : undefined });
  } catch { throw new ErroApi(0, null); }
  const c = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401 && !['/entrar', '/eu'].includes(rota)) window.dispatchEvent(new Event('sessao-terminou'));
    throw new ErroApi(r.status, c ?? { erro: 'O sistema não respondeu como esperado. Tente de novo.' });
  }
  return c as T;
}

/** O que já foi visto aparece na hora; a versão nova chega por trás. Vale só enquanto o app está aberto. */
const vistos = new Map<string, unknown>();
const lembrar = (rota: string, d: unknown) => { vistos.delete(rota); vistos.set(rota, d); if (vistos.size > 60) vistos.delete(vistos.keys().next().value!); };
export const esquecerVistos = () => vistos.clear();

/** Busca com descarte de resposta atrasada: vale sempre a última pergunta. */
export function useDados<T = any>(rota: string | null) {
  const [r, setR] = useState<{ rota: string | null; dados: T | null; erro: string | null }>({ rota: null, dados: null, erro: null }), [carregando, setCarregando] = useState(!!rota);
  const vez = useRef(0);
  const recarregar = useCallback(async () => {
    if (!rota) return;
    const minha = ++vez.current; setCarregando(true);
    try { const d = await api<T>(rota); lembrar(rota, d); if (minha === vez.current) setR({ rota, dados: d, erro: null }); }
    catch (e) { if (minha === vez.current) setR((x) => ({ rota, dados: x.rota === rota ? x.dados : (vistos.get(rota) as T) ?? null, erro: (e as Error).message })); }
    finally { if (minha === vez.current) setCarregando(false); }
  }, [rota]);
  useEffect(() => { void recarregar(); return () => { vez.current++; }; }, [recarregar]);
  const mesma = r.rota === rota, dados = mesma ? r.dados : ((rota ? vistos.get(rota) as T | undefined : undefined) ?? r.dados);
  return { dados, erro: mesma ? r.erro : null, carregando: carregando && !mesma && !(rota && vistos.has(rota)), recarregar };
}

export function useAtraso<T>(v: T, ms = 300) {
  const [x, setX] = useState(v);
  useEffect(() => { const t = setTimeout(() => setX(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return x;
}

export { navegar, useCaminho, useGuardado, useVigia, voltarPara } from './rota.ts';

export const dataHora = (iso?: string | null) => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
/** Data como a pessoa fala, para o meio da frase: "hoje, 10:00", "amanhã, 08:00", "qui, 24/12, 14:00". Em PDF e planilha vale a data completa (dataHora). */
export const quandoFoi = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso), h = new Date(), dias = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(h.getFullYear(), h.getMonth(), h.getDate()).getTime()) / 864e5);
  const dia = dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : dias === -1 ? 'ontem' : Math.abs(dias) < 7 ? `${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}, ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(d.getFullYear() === h.getFullYear() ? {} : { year: '2-digit' }) });
  return `${dia}, ${hora(iso)}`;
};
/** A mesma data quando ela abre a linha. */
export const dataFalada = (iso?: string | null) => quandoFoi(iso).replace(/^\p{L}/u, (x) => x.toUpperCase());
export const intervalo = (a: string, b: string) => `${dataFalada(a)} às ${new Date(a).toDateString() === new Date(b).toDateString() ? hora(b) : quandoFoi(b)}`;
export const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
/** Valor para <input type="datetime-local">, no fuso do aparelho. */
export const paraCampo = (iso?: string | null) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); };
