import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, X } from 'lucide-react';
import type { Config, Status } from '../../core/config.ts';
import { ErroApi } from './api.ts';

export function Dialogo({ titulo, aoFechar, children, largo }: { titulo: string; aoFechar: () => void; children: ReactNode; largo?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  // Antes dos efeitos dos filhos: quem mede a tela lá dentro precisa da janela já aberta.
  useLayoutEffect(() => { ref.current?.showModal(); }, []);
  // Vai para o fim da página: um formulário aberto dentro de outro não fica aninhado no HTML.
  return createPortal(
    <dialog ref={ref} className={largo ? 'largo' : ''} aria-labelledby={id} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); aoFechar(); } }}>
      <header className="dlg-topo"><h2 id={id}>{titulo}</h2><button type="button" className="icone" aria-label="Fechar" onClick={aoFechar}><X size={20} /></button></header>
      {children}
    </dialog>, document.body);
}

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
export const Vazio = ({ titulo, texto, children }: { titulo: string; texto?: string; children?: ReactNode }) => <div className="vazio"><strong>{titulo}</strong>{texto && <p>{texto}</p>}{children}</div>;
export const Falhou = ({ erro, tentar }: { erro: string; tentar: () => void }) => <div className="vazio" role="alert"><strong>Não foi possível carregar</strong><p>{erro}</p><Botao tipo="leve" onClick={tentar}>Tentar de novo</Botao></div>;
export const Etiqueta = ({ status, config }: { status: Status; config: Config }) => <span className={`etiqueta s-${status}`}>{config.rotulos.status[status]}</span>;
export const Prioridade = ({ p }: { p: string }) => p === 'normal' ? null : <span className={`prio ${p}`}>{p === 'alta' ? 'Alta' : 'Urgente'}</span>;

export function Paginas({ total, pagina, tamanho, ir }: { total: number; pagina: number; tamanho: number; ir: (n: number) => void }) {
  const ult = Math.max(1, Math.ceil(total / tamanho));
  if (ult === 1) return null;
  return <nav className="paginas" aria-label="Páginas"><Botao tipo="leve" disabled={pagina <= 1} onClick={() => ir(pagina - 1)}>Anterior</Botao><span>{pagina} de {ult}</span><Botao tipo="leve" disabled={pagina >= ult} onClick={() => ir(pagina + 1)}>Próxima</Botao></nav>;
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
