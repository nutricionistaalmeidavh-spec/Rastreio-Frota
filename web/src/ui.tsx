import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, ImagePlus, Info as IconeInfo, LoaderCircle, X } from 'lucide-react';
import type { Config, Status } from '../../core/config.ts';
import { ErroApi, hora } from './api.ts';
import { abrirJanela } from './rota.ts';

export function Dialogo({ titulo, aoFechar, children, largo }: { titulo: string; aoFechar: () => void; children: ReactNode; largo?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), sujo = useRef(false), [perguntar, setPerguntar] = useState(false), pedir = useRef(() => {}), sair = useRef(() => {});
  sair.current = () => {
    const d = ref.current; if (!d || d.classList.contains('saindo')) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return aoFechar();
    d.classList.add('saindo'); setTimeout(aoFechar, 150);
  };
  // X, Esc e o botão voltar do celular passam por aqui: nada digitado some sem perguntar. Sem campos na tela, já foi salvo.
  pedir.current = () => { if (sujo.current && ref.current?.querySelector('input,textarea,select')) setPerguntar(true); else sair.current(); };
  // Antes dos efeitos dos filhos: quem mede a tela lá dentro precisa da janela já aberta.
  useLayoutEffect(() => {
    const d = ref.current!, mexeu = () => { sujo.current = true; }; d.showModal(); d.addEventListener('input', mexeu);
    const soltar = abrirJanela({ pedirFechar: () => pedir.current() });
    return () => { d.removeEventListener('input', mexeu); soltar(); };
  }, []);
  // Vai para o fim da página: um formulário aberto dentro de outro não fica aninhado no HTML.
  return createPortal(
    <dialog ref={ref} className={largo ? 'largo' : ''} aria-labelledby={id} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); pedir.current(); } }} onClose={(e) => { if (e.target === ref.current) aoFechar(); }}>
      <header className="dlg-topo"><h2 id={id}>{titulo}</h2><button type="button" className="icone" aria-label="Fechar" onClick={() => pedir.current()}><X size={20} /></button></header>
      {children}
      {perguntar && <div className="descartar" role="alertdialog" aria-label="Descartar o que você preencheu?"><strong>Descartar o que você preencheu?</strong><div className="acoes"><Botao tipo="leve" onClick={() => sair.current()}>Descartar</Botao><Botao autoFocus onClick={() => setPerguntar(false)}>Continuar aqui</Botao></div></div>}
    </dialog>, document.body);
}

/** Explicação guardada atrás de um ícone. Abre com toque, fecha tocando fora ou com Esc. */
export function Info({ sobre, children }: { sobre: string; children: ReactNode }) {
  const bt = useRef<HTMLButtonElement>(null), cx = useRef<HTMLDivElement>(null), id = useId(), [aberto, setAberto] = useState(false);
  const posicionar = () => {
    const b = bt.current!.getBoundingClientRect(), c = cx.current!, l = Math.min(300, innerWidth - 24); c.style.width = `${l}px`;
    c.style.left = `${Math.max(12, Math.min(innerWidth - l - 12, b.left + b.width / 2 - l / 2))}px`;
    const h = c.offsetHeight; c.style.top = `${b.bottom + 6 + h > innerHeight - 12 ? Math.max(12, b.top - h - 6) : b.bottom + 6}px`;
  };
  useEffect(() => { if (!aberto) return; const f = () => cx.current?.hidePopover(); addEventListener('scroll', f, { passive: true, capture: true }); addEventListener('resize', f); return () => { removeEventListener('scroll', f, { capture: true }); removeEventListener('resize', f); }; }, [aberto]);
  return <span className="info"><button ref={bt} type="button" className="icone" popoverTarget={id} aria-expanded={aberto} aria-label={`Saiba mais sobre ${sobre}`}><IconeInfo size={18} aria-hidden /></button>
    <div ref={cx} id={id} popover="auto" className="info-caixa" onToggle={(e) => { const a = (e as unknown as { newState: string }).newState === 'open'; setAberto(a); if (a) posicionar(); }}>{children}</div></span>;
}

/** Aviso curto de que deu certo. */
let mostrarFeito: ((t: string) => void) | null = null;
export const feito = (texto: string) => { mostrarFeito?.(texto); navigator.vibrate?.(25); };
export function Feitos() {
  const [f, setF] = useState<{ texto: string; n: number } | null>(null), cx = useRef<HTMLDivElement>(null);
  useEffect(() => { let n = 0; mostrarFeito = (texto) => setF({ texto, n: ++n }); return () => { mostrarFeito = null; }; }, []);
  useEffect(() => { if (!f) return; try { cx.current?.showPopover(); } catch { /* já aberto */ } const t = setTimeout(() => setF(null), 2600); return () => clearTimeout(t); }, [f]);
  return <div role="status" className="feito-area">{f && <div key={f.n} ref={cx} popover="manual" className="feito"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><circle cx="12" cy="12" r="10" /><path d="m7.5 12.5 3 3 6-6.5" /></svg>{f.texto}</div>}</div>;
}

/** Botão no lugar do seletor de arquivo do navegador. */
export const Arquivo = ({ texto, icone, ...p }: { texto: string; icone?: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) => <label className="btn leve arquivo">{icone ?? <ImagePlus size={17} aria-hidden />}{texto}<input {...p} type="file" className="so-leitor" /></label>;

/** Formulário com envio único, erros por campo e mensagem geral. */
export function useEnvio(enviar: () => Promise<void>) {
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<ErroApi | null>(null), trava = useRef(false);
  const submeter = async (e?: FormEvent) => {
    e?.preventDefault(); e?.stopPropagation();
    if (trava.current) return;
    trava.current = true; setOcupado(true); setErro(null);
    try { await enviar(); }
    catch (x) {
      setErro(x instanceof ErroApi ? x : new ErroApi(0, { erro: (x as Error).message }));
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
    }
    finally { trava.current = false; setOcupado(false); }
  };
  return { ocupado, erro, submeter, setErro };
}

export function Campo({ rotulo, erro, dica, children, inteiro }: { rotulo: string; erro?: string; dica?: string; inteiro?: boolean; children: (p: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  return (
    <div className={`campo${inteiro ? ' inteiro' : ''}`}>
      <label htmlFor={id}>{rotulo}</label>
      {children({ id, 'aria-invalid': !!erro, 'aria-describedby': erro || dica ? `${id}-d` : undefined })}
      {(erro || dica) && <small id={`${id}-d`} className={erro ? 'erro' : ''}>{erro || dica}</small>}
    </div>
  );
}

export const Botao = ({ ocupado, children, tipo = 'principal', ...p }: { ocupado?: boolean; tipo?: 'principal' | 'leve' | 'perigo' } & React.ButtonHTMLAttributes<HTMLButtonElement>) =>
  <button type="button" {...p} className={`btn ${tipo} ${p.className ?? ''}`} disabled={ocupado || p.disabled}>{ocupado && <LoaderCircle size={17} className="gira" aria-hidden />}{children}</button>;

/** Em formulário longo o aviso pode nascer fora da tela: traz para a vista ao aparecer. */
const mostrar = (e: HTMLElement | null) => e?.scrollIntoView({ block: 'center' });
export const Alerta = ({ children }: { children: ReactNode }) => <div className="alerta" role="alert" ref={mostrar}>{children}</div>;
export const Carregando = () => <div className="carregando" role="status"><span className="so-leitor">Carregando</span><i /><i /><i /></div>;
export const Vazio = ({ titulo, texto, children }: { titulo: string; texto?: string; children?: ReactNode }) => <div className="vazio"><svg viewBox="0 0 96 28" width="96" height="28" aria-hidden><path d="M8 20h24c8 0 8-12 16-12h32" /><circle cx="8" cy="20" r="4" /><circle cx="86" cy="8" r="5" /></svg><strong>{titulo}</strong>{texto && <p>{texto}</p>}{children}</div>;
export const Falhou = ({ erro, tentar }: { erro: string; tentar: () => void }) => <div className="vazio" role="alert"><strong>Não foi possível carregar</strong><p>{erro}</p><Botao tipo="leve" onClick={tentar}>Tentar de novo</Botao></div>;
export const Etiqueta = ({ status, config }: { status: Status; config: Config }) => <span className={`etiqueta s-${status}`}>{config.rotulos.status[status]}</span>;
/** Iniciais de quem é da equipe; `ponto` mostra a situação do rastreio. */
export const Pessoa = ({ nome, ponto }: { nome: string; ponto?: string }) => { const p = nome.trim().split(/\s+/); return <span className={`pessoa-ini${ponto ? ` e-${ponto}` : ''}`} aria-hidden>{(p[0]?.[0] ?? '') + (p.length > 1 ? p.at(-1)![0] : '')}</span>; };
export const Seta = () => <ChevronRight size={18} className="seta" aria-hidden />;

/** O andamento como um percurso: a linha anda até a parada em que o atendimento está. */
export function Percurso({ o, config }: { o: any; config: Config }) {
  if (o.status === 'cancelada') return null;
  const paradas: Status[] = [o.status === 'aberta' ? 'aberta' : 'agendada', 'em_deslocamento', 'em_atendimento', 'concluida'], aqui = paradas.indexOf(o.status);
  const h: Partial<Record<Status, string>> = { em_atendimento: o.check_in_em ?? o.iniciada_em, concluida: o.check_out_em ?? o.concluida_em };
  return <ol className={`percurso s-${o.status}`} aria-label="Andamento" style={{ '--feito': aqui / 3 } as React.CSSProperties}>
    {paradas.map((p, i) => <li key={i} className={i < aqui || o.status === 'concluida' ? 'passou' : ''} aria-current={i === aqui ? 'step' : undefined}><i aria-hidden><svg viewBox="0 0 24 24"><path d="m7 12.5 3.5 3.5L17 9" /></svg></i><span>{config.rotulos.status[p]}</span>{h[p] && i <= aqui && <small>{hora(h[p]!)}</small>}</li>)}</ol>;
}

export const Prioridade = ({ p }: { p: string }) => p === 'normal' ? null : <span className={`prio ${p}`}>{p === 'alta' ? 'Alta' : 'Urgente'}</span>;

/** Páginas por continuação: `trilha` guarda por onde passou, para poder voltar. */
export function Paginas({ trilha, proximo, ir }: { trilha: string[]; proximo: string | null; ir: (t: string[]) => void }) {
  if (!trilha.length && !proximo) return null;
  const mover = (t: string[]) => { ir(t); scrollTo({ top: 0 }); };
  return <nav className="paginas" aria-label="Páginas"><Botao tipo="leve" disabled={!trilha.length} onClick={() => mover(trilha.slice(0, -1))}>Anterior</Botao><span>Página {trilha.length + 1}</span><Botao tipo="leve" disabled={!proximo} onClick={() => mover([...trilha, proximo!])}>Próxima</Botao></nav>;
}

// ---- Cor da empresa: garante leitura mesmo com cor clara ----
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const contraste = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };
export function aplicarCor(cor: string) {
  let escura = cor;
  for (let i = 0; i < 20 && contraste(escura, '#ffffff') < 5; i++) escura = '#' + [1, 3, 5].map((k) => Math.round(parseInt(escura.slice(k, k + 2), 16) * 0.9).toString(16).padStart(2, '0')).join('');
  const s = document.documentElement.style;
  s.setProperty('--cor', cor); s.setProperty('--cor-texto', escura); s.setProperty('--sobre-cor', contraste(cor, '#ffffff') >= 4.5 ? '#ffffff' : '#0b1526');
}
/** Ícone do app: a logo sobre branco ou a inicial sobre a cor da empresa. */
export async function gerarIcone(marca: Config['marca']): Promise<string | null> {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d')!;
  x.fillStyle = marca.logo ? '#ffffff' : marca.cor; x.fillRect(0, 0, 512, 512);
  if (marca.logo) { const i = new Image(); i.src = marca.logo; await i.decode(); const f = Math.min(340 / i.width, 340 / i.height), w = i.width * f, h = i.height * f; x.drawImage(i, (512 - w) / 2, (512 - h) / 2, w, h); }
  else { x.fillStyle = contraste(marca.cor, '#ffffff') >= 4.5 ? '#ffffff' : '#0b1526'; x.font = '700 260px "Inter Variable", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(marca.nome.trim()[0]?.toUpperCase() ?? 'C', 256, 270); }
  const u = c.toDataURL('image/png'); return u.length < 195_000 ? u : null;
}
export const Marca = ({ marca }: { marca: Config['marca'] }) => <span className="marca">{marca.logo ? <img src={marca.logo} alt="" /> : <b aria-hidden>{marca.nome.trim()[0]?.toUpperCase()}</b>}<span>{marca.nome}</span></span>;
