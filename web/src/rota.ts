import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

// Cada passo do histórico tem um nome próprio. Com ele, voltar devolve filtro, página e rolagem de onde a pessoa estava,
// e o botão voltar do celular fecha a janela aberta em vez de sair da tela.
type Passo = { k: string; de?: string; dlg?: boolean };
const novo = () => Math.random().toString(36).slice(2), passo = () => (history.state ?? {}) as Passo;
const guardado = new Map<string, unknown>(), rolagem = new Map<string, number>();
const janelas: { pedirFechar: () => void }[] = [];
const fundo = (c: string) => c.split('/').filter(Boolean).length;
let onde = location.pathname;
/** Entrar num item avança, sair dele recua; entre telas do menu, só troca. */
const sentidoDe = (para: string) => { const d = Math.max(1, fundo(para)) - Math.max(1, fundo(onde)); onde = para; return d > 0 ? 'ida' as const : d < 0 ? 'volta' as const : 'lado' as const; };
let atual = '', restaurando = false, vigia: (() => boolean) | null = null;

history.scrollRestoration = 'manual';
history.replaceState({ ...passo(), k: passo().k ?? novo(), dlg: false }, '');
atual = passo().k;
addEventListener('scroll', () => { if (!restaurando && !janelas.length) rolagem.set(atual, scrollY); }, { passive: true });

/** A tela nova ainda pode estar montando: tenta por alguns quadros até caber. */
function rolarPara(y: number) {
  restaurando = true; let n = 0;
  const f = () => { scrollTo(0, y); if (Math.abs(scrollY - y) > 2 && n++ < 60) requestAnimationFrame(f); else restaurando = false; };
  requestAnimationFrame(f);
}
const telas = new Set<() => void>();
/** Troca a tela com o navegador animando de uma para a outra. Onde não há suporte, ou com movimento reduzido, troca direto. */
function trocar(sentido: 'ida' | 'volta' | 'lado', depois: () => void) {
  const f = () => { document.documentElement.dataset.sentido = sentido; flushSync(() => telas.forEach((t) => t())); depois(); };
  if (!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return f();
  // O sentido entra junto com a tela nova: antes disso, quem andaria seria a antiga.
  document.startViewTransition(f).ready.catch(() => { /* interrompida por outra troca */ });
}

addEventListener('popstate', () => {
  const p = passo();
  if (janelas.length && !p.dlg) {
    janelas.at(-1)!.pedirFechar();
    // Ainda há janela (outra por baixo, ou a pessoa quis continuar): a próxima volta também precisa fechar janela.
    setTimeout(() => { if (janelas.length && !passo().dlg) history.pushState({ ...passo(), dlg: true }, ''); }, 0);
    if (p.k === atual) return;
  }
  if (p.k === atual) { telas.forEach((t) => t()); return; }
  atual = p.k ?? novo(); restaurando = true; const y = rolagem.get(atual) ?? 0; trocar(sentidoDe(location.pathname), () => { scrollTo(0, y); rolarPara(y); });
});

export function abrirJanela(j: { pedirFechar: () => void }) {
  janelas.push(j);
  if (!passo().dlg) history.pushState({ ...passo(), dlg: true }, '');
  return () => { janelas.splice(janelas.indexOf(j), 1); setTimeout(() => { if (!janelas.length && passo().dlg) history.back(); }, 0); };
}

/** Pergunta antes de sair de uma tela com mudanças não salvas. */
export function useVigia(ativo: boolean) {
  useEffect(() => {
    if (!ativo) return;
    const f = () => window.confirm('Há mudanças que não foram salvas. Sair mesmo assim?'), g = (e: BeforeUnloadEvent) => e.preventDefault();
    vigia = f; addEventListener('beforeunload', g);
    return () => { if (vigia === f) vigia = null; removeEventListener('beforeunload', g); };
  }, [ativo]);
}

/** `valores` já deixa a tela de destino com o filtro escolhido. */
export function navegar(para: string, valores?: Record<string, unknown>) {
  if (para === location.pathname && !valores) return;
  if (vigia && !vigia()) return;
  const p: Passo = { k: novo(), de: location.pathname };
  if (!janelas.length) rolagem.set(atual, scrollY);
  for (const [n, v] of Object.entries(valores ?? {})) guardado.set(`${p.k}:${n}`, v);
  if (passo().dlg) history.replaceState(p, '', para); else history.pushState(p, '', para);
  atual = p.k; restaurando = true; trocar(sentidoDe(para), () => { scrollTo(0, 0); requestAnimationFrame(() => { restaurando = false; }); });
}
/** Volta de verdade quando a pessoa veio de lá; assim o filtro continua. */
export const voltarPara = (para: string) => { if (passo().de === para) history.back(); else navegar(para); };

export function useCaminho() {
  const [c, setC] = useState(location.pathname);
  useEffect(() => { const f = () => setC(location.pathname); telas.add(f); f(); return () => { telas.delete(f); }; }, []);
  return c;
}
/** Estado que sobrevive a sair da tela e voltar. */
export function useGuardado<T>(nome: string, inicial: T) {
  const [chave] = useState(() => `${passo().k}:${nome}`), [v, setV] = useState<T>(() => (guardado.has(chave) ? guardado.get(chave) as T : inicial));
  return [v, (x: T) => { guardado.set(chave, x); setV(x); }] as const;
}
export const esquecerTelas = () => { guardado.clear(); rolagem.clear(); };
