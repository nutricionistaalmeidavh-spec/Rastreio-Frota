import { useEffect, useState } from 'react';
import { api, navegar, quandoFoi, useDados } from '../api.ts';
import { Alerta, Botao, Carregando, Falhou, feito, Seta, useEnvio, Vazio } from '../ui.tsx';

const de64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const compativel = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Depois de sair e entrar de novo, liga os avisos deste celular à sessão nova. */
export async function manterAvisos() {
  try { if (!compativel() || Notification.permission !== 'granted') return; const s = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); if (s) await api('/avisos/aparelho', 'POST', { endpoint: s.endpoint }); } catch { /* tenta de novo na próxima abertura */ }
}
export function Avisos() {
  const { dados, erro, recarregar } = useDados<{ id: string; titulo: string; texto: string; rota: string; em: string }[]>('/avisos'), [insc, setInsc] = useState<PushSubscription | null | undefined>(undefined);
  useEffect(() => { if (!compativel()) return setInsc(null); void navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => setInsc(s ?? null)).catch(() => setInsc(null)); }, []);
  const ligar = useEnvio(async () => {
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('O celular não permitiu avisos. Libere as notificações deste app nas configurações do aparelho.');
    const { chave } = await api('/avisos/aparelho'), reg = await navigator.serviceWorker.ready;
    const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: de64(chave) });
    try { await api('/avisos/aparelho', 'POST', { endpoint: s.endpoint }); } catch (e) { await s.unsubscribe(); throw e; }
    setInsc(s); feito('Avisos ligados neste celular');
  });
  const desligar = useEnvio(async () => { await api('/avisos/aparelho', 'DELETE', { endpoint: insc!.endpoint }); await insc!.unsubscribe(); setInsc(null); feito('Avisos desligados'); });
  const apple = /iPhone|iPad/.test(navigator.userAgent), instalado = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
  return <>
    <header className="topo"><h1>Avisos</h1></header>
    <section className="cartao"><h2>Neste celular</h2>
      {apple && !instalado ? <p>No iPhone, os avisos só funcionam com o app na Tela de Início. Toque no seu nome e em <strong>Instalar no celular</strong>, abra por lá e volte aqui.</p>
        : !compativel() ? <p>Este navegador não recebe avisos.</p>
        : <><p className="sub">Receba um aviso com o app fechado quando um atendimento atrasar, uma conta vencer, um caixa fechar com diferença ou um produto ficar abaixo do mínimo.</p>{(ligar.erro ?? desligar.erro) && <Alerta>{(ligar.erro ?? desligar.erro)!.message}</Alerta>}
          <div>{insc ? <Botao tipo="leve" ocupado={desligar.ocupado} onClick={() => desligar.submeter()}>Desligar avisos</Botao> : <Botao ocupado={ligar.ocupado || insc === undefined} onClick={() => ligar.submeter()}>Ligar avisos</Botao>}</div></>}
    </section>
    <h2>Últimos avisos</h2>
    {erro && !dados ? <Falhou erro={erro} tentar={recarregar} /> : !dados ? <Carregando /> : dados.length ? <div className="lista">{dados.map((a) => <button key={a.id} className="linha simples" onClick={() => navegar(a.rota)}><span className="quem solto"><strong>{a.titulo}</strong><small>{a.texto}</small><small>{quandoFoi(a.em)}</small></span><Seta /></button>)}</div> : <Vazio titulo="Nenhum aviso ainda" />}
  </>;
}
