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

/** Busca com descarte de resposta atrasada: vale sempre a última pergunta. */
export function useDados<T = any>(rota: string | null) {
  const [dados, setDados] = useState<T | null>(null), [erro, setErro] = useState<string | null>(null), [carregando, setCarregando] = useState(!!rota);
  const vez = useRef(0);
  const recarregar = useCallback(async () => {
    if (!rota) return;
    const minha = ++vez.current; setCarregando(true);
    try { const d = await api<T>(rota); if (minha === vez.current) { setDados(d); setErro(null); } }
    catch (e) { if (minha === vez.current) setErro((e as Error).message); }
    finally { if (minha === vez.current) setCarregando(false); }
  }, [rota]);
  useEffect(() => { void recarregar(); return () => { vez.current++; }; }, [recarregar]);
  return { dados, erro, carregando, recarregar };
}

export function useAtraso<T>(v: T, ms = 300) {
  const [x, setX] = useState(v);
  useEffect(() => { const t = setTimeout(() => setX(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return x;
}

export const navegar = (para: string) => { if (para !== location.pathname) { history.pushState(null, '', para); window.dispatchEvent(new PopStateEvent('popstate')); window.scrollTo(0, 0); } };
export function useCaminho() {
  const [c, setC] = useState(location.pathname);
  useEffect(() => { const f = () => setC(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, []);
  return c;
}

export const dataHora = (iso?: string | null) => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
export const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
/** Valor para <input type="datetime-local">, no fuso do aparelho. */
export const paraCampo = (iso?: string | null) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); };
