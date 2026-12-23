import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bell, CalendarDays, ChartColumn, Clock, ChevronRight, TriangleAlert, Database, ClipboardList, Download, Ellipsis, House, LocateFixed, Map as MapaIcone, Navigation, KeyRound, LogOut, Store, Users, UsersRound } from 'lucide-react';
import '@fontsource-variable/inter';
import '@fontsource-variable/overpass';
import './estilo.css';
import type { Status } from '../../core/config.ts';
import { api, ErroApi, esquecerVistos, navegar, useCaminho, useDados } from './api.ts';
import { esquecerTelas } from './rota.ts';
import { aplicarCor, Botao, Carregando, Dialogo, Falhou, Feitos, Marca, Vazio } from './ui.tsx';
import { esquecerSessao, gravar, ler } from './campo/banco.ts';
import { Atendimento, MeuDia } from './campo/Campo.tsx';
import { iniciar, parar, useCampo } from './campo/fila.ts';
import { MeuRastreio } from './campo/MeuRastreio.tsx';
import { Mapa } from './telas/Mapa.tsx';
import { Agenda } from './telas/Agenda.tsx';
import { Clientes } from './telas/Clientes.tsx';
import { Entrar, Moldura, TrocarSenha } from './telas/Entrar.tsx';
import { Dados } from './telas/Dados.tsx';
import { Relatorios } from './telas/Relatorios.tsx';
import { Loja, LojaNoInicio } from './telas/Loja.tsx';
import { Avisos, manterAvisos } from './telas/Avisos.tsx';
import { Equipe } from './telas/Equipe.tsx';
import { DetalheOrdem, Linha, Ordens, type Sessao } from './telas/Ordens.tsx';
import { Expediente } from './telas/Expediente.tsx';

function Inicio({ s }: { s: Sessao }) {
  const [periodo] = useState(() => { const h = new Date(), a = new Date(h.getFullYear(), h.getMonth(), h.getDate()); return `/agenda?de=${a.toISOString()}&ate=${new Date(h.getFullYear(), h.getMonth(), h.getDate() + 1).toISOString()}`; });
  const r = useDados('/resumo'), h = useDados(periodo), rot = s.config.rotulos, adm = s.usuario.perfil === 'admin';
  if ((r.erro && !r.dados) || (h.erro && !h.dados)) return <Falhou erro={(r.erro ?? h.erro)!} tentar={() => { void r.recarregar(); void h.recarregar(); }} />;
  if (!r.dados || !h.dados) return <Carregando />;
  const total = Object.values(r.dados.porStatus as Record<string, number>).reduce((a, b) => a + b, 0);
  return (
    <>
      <header className="topo"><div><h1>Olá, {s.usuario.nome.split(' ')[0]}</h1><p className="sub">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div></header>
      {r.dados.atrasadas > 0 && <button className="alerta ir" onClick={() => navegar('/ordens', { situacao: 'atrasadas' })}><TriangleAlert size={18} aria-hidden /><span>{r.dados.atrasadas === 1 ? 'Um atendimento passou do horário' : `${r.dados.atrasadas} atendimentos passaram do horário`}</span><ChevronRight size={18} aria-hidden /></button>}
      <div className="numeros">{(['aberta', 'agendada', 'em_deslocamento', 'em_atendimento'] as Status[]).map((k) => <button key={k} className={`s-${k}`} onClick={() => navegar('/ordens', { situacao: k })}><b className={r.dados.porStatus[k] ? '' : 'nada'}>{r.dados.porStatus[k] ?? 0}</b><span>{rot.status[k]}</span></button>)}</div>
      {s.loja && <LojaNoInicio />}
      <h2>Hoje</h2>
      {h.dados.marcadas.length ? <div className="lista">{h.dados.marcadas.map((o: any) => <Linha key={o.id} o={o} config={s.config} porHora />)}</div>
        : <Vazio titulo="Nada marcado para hoje">{adm && total === 0 && <ol className="passos"><li><button className="link" onClick={() => navegar('/equipe')}>Cadastre a equipe</button></li><li><button className="link" onClick={() => navegar('/ordens')}>Crie a primeira {rot.ordem}</button></li></ol>}</Vazio>}
      {h.dados.semData.length > 0 && <><header className="topo menor"><h2>Esperando data</h2>{h.dados.semData.length > 5 && <button className="link" onClick={() => navegar('/ordens', { situacao: 'aberta' })}>Ver todas</button>}</header><div className="lista">{h.dados.semData.slice(0, 5).map((o: any) => <Linha key={o.id} o={o} config={s.config} />)}</div></>}
    </>
  );
}

function App() {
  const [inicio, setInicio] = useState<any>(null), [s, setS] = useState<Sessao | null>(null), [erro, setErro] = useState(''), [conta, setConta] = useState(false), [mais, setMais] = useState(false), caminho = useCaminho();
  const abrir = useCallback(async () => {
    setErro('');
    try { const x = await api<Sessao>('/eu'); aplicarCor(x.config.marca.cor); document.title = x.config.marca.nome; setS(x); if (x.usuario.perfil === 'admin') void manterAvisos(); void iniciar(x.usuario.id); void gravar((g) => { g.put(x, 'sessao'); }).catch(() => {}); }
    catch (e) {
      const st = (e as ErroApi).status;
      // Sem internet: abre com o que ficou guardado neste celular.
      if (st === 0 || st >= 500) { const x = await ler<Sessao>('sessao').catch(() => undefined); if (x) { aplicarCor(x.config.marca.cor); document.title = x.config.marca.nome; setS(x); await iniciar(x.usuario.id); if (!location.pathname.startsWith('/campo')) navegar('/campo'); return; } }
      if (st === 401) { parar(); esquecerVistos(); esquecerTelas(); await esquecerSessao(); }
      if ((e as ErroApi).status !== 401) return setErro((e as Error).message);
      try { const i = await api('/inicio'); aplicarCor(i.marca.cor); document.title = i.marca.nome; setS(null); setInicio(i); } catch (x) { setErro((x as Error).message); }
    }
  }, []);
  useEffect(() => {
    // Link de suporte: troca o código por uma sessão com prazo e some com ele do endereço.
    void (async () => { const t = location.pathname === '/suporte' ? location.hash.slice(1) : ''; if (t) { history.replaceState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); try { await api('/suporte/entrar', 'POST', { token: t }); } catch (e) { return setErro((e as Error).message); } } await abrir(); })();
    addEventListener('sessao-terminou', abrir); return () => removeEventListener('sessao-terminou', abrir);
  }, [abrir]);
  const campo = useCampo();
  if (erro) return <Moldura><Falhou erro={erro} tentar={abrir} /></Moldura>;
  if (!s) return inicio ? <Entrar marca={inicio.marca} primeiro={inicio.primeiroAcesso} pronto={abrir} /> : <main className="abrindo"><Carregando /></main>;
  if ((s.usuario as any).trocar_senha) return <Moldura><Marca marca={s.config.marca} /><h1>Crie sua senha</h1><TrocarSenha obrigatoria email={s.usuario.email} pronto={abrir} /></Moldura>;
  const configCampo = campo.pacote?.config ?? s.config;
  const adm = s.usuario.perfil === 'admin', r = s.config.rotulos, comRastreio = s.config.rastreio.ativo;
  const configurou = (config: Sessao['config'], revisaoConfig: number) => { setS({ ...s, config, revisaoConfig }); aplicarCor(config.marca.cor); document.title = config.marca.nome; };
  // "Meu dia" e "Rastreio" só ocupam o menu de quem administra se a pessoa também vai a campo.
  const atende = !adm || !!campo.pacote?.ordens.length || !!(s as any).celularConectado || /^\/(campo|rastreio)/.test(caminho);
  const menu = (adm ? [['/', 'Início', House], ...(s.loja ? [['/loja', 'Loja', Store]] : []), ['/ordens', r.ordens, ClipboardList], ['/agenda', 'Agenda', CalendarDays], ...(comRastreio ? [['/mapa', 'Mapa', MapaIcone]] : []), ...(atende ? [['/campo', 'Meu dia', Navigation], ...(comRastreio ? [['/rastreio', 'Rastreio', LocateFixed]] : [])] : []), ['/clientes', r.clientes, UsersRound], ['/equipe', 'Equipe', Users], ['/relatorios', 'Relatórios', ChartColumn], ['/avisos', 'Avisos', Bell], ['/dados', 'Dados e suporte', Database], ...(comRastreio ? [['/expediente', 'Expediente', Clock]] : [])] : [['/campo', 'Meu dia', Navigation], ...(comRastreio ? [['/rastreio', 'Rastreio', LocateFixed]] : [])]) as [string, string, typeof House][];
  const noCelular = adm ? 4 : 9, aqui = (p: string) => p === '/' ? caminho === '/' : caminho.startsWith(p) || (!adm && p === '/campo' && caminho === '/');
  const sair = async () => { if (campo.fila.length && !window.confirm(`Há ${campo.fila.length} envios guardados neste celular. Eles só seguem quando você entrar de novo aqui. Sair mesmo assim?`)) return; try { await api('/sair', 'POST'); } catch (e) { if ((e as ErroApi).status !== 401) { window.alert('Conecte à internet para sair com segurança.'); return; } } setConta(false); parar(); esquecerVistos(); esquecerTelas(); await esquecerSessao(); navegar('/'); void abrir(); };
  const ordem = caminho.match(/^\/ordens\/([\w-]+)$/)?.[1];
  const visita = caminho.match(/^\/campo\/([\w-]+)$/)?.[1];
  const tela = visita ? <Atendimento key={visita} id={visita} config={configCampo} /> : caminho === '/campo' || (!adm && caminho !== '/rastreio') ? <MeuDia config={configCampo} /> : caminho === '/rastreio' ? <MeuRastreio /> : caminho === '/mapa' ? <Mapa />
    : ordem ? <DetalheOrdem key={ordem} s={s} id={ordem} /> : caminho === '/' ? <Inicio s={s} /> : caminho === '/ordens' ? <Ordens s={s} /> : caminho === '/agenda' ? <Agenda s={s} />
    : caminho === '/relatorios' ? <Relatorios s={s} /> : caminho === '/dados' ? <Dados s={s} mudouLoja={() => void abrir()} />
    : s.loja && caminho.startsWith('/loja') ? <Loja caminho={caminho} pode={!!s.usuario.aprova} /> : adm && caminho === '/avisos' ? <Avisos />
    : adm && caminho === '/clientes' ? <Clientes s={s} /> : adm && caminho === '/equipe' ? <Equipe s={s} />
    : adm && comRastreio && caminho === '/expediente' ? <Expediente key={s.revisaoConfig} s={s} mudou={configurou} />
    : <Vazio titulo="Página não encontrada"><Botao onClick={() => navegar('/')}>Ir para o início</Botao></Vazio>;
  return (
    <div className="app">
      <aside><Marca marca={s.config.marca} />
        <nav aria-label="Principal">{menu.map(([p, n, I], i) => { return <a key={p} href={p} className={i >= noCelular ? 'so-grande' : ''} aria-current={aqui(p) ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navegar(p); }}><I size={20} aria-hidden /><span className="so-computador">{n}</span><span className="so-celular">{n.length > 10 ? n.split(' ')[0] : n}</span></a>; })}{adm && <button className="mais" aria-current={menu.slice(noCelular).some(([p]) => aqui(p)) ? 'page' : undefined} onClick={() => setMais(true)}><Ellipsis size={20} aria-hidden /><span>Mais</span></button>}</nav>
        <button className="conta" onClick={() => setConta(true)}><b aria-hidden>{s.usuario.nome[0]}</b><span>{s.usuario.nome}<small>{adm ? 'Administrador' : r.tecnico}</small></span></button></aside>
      <main id="conteudo" key={caminho}>{(s.usuario as any).suporte && <p className="aviso">Acesso de suporte ArtiSys, autorizado pelo administrador e com prazo.</p>}{tela}</main>
      <Feitos />
      {mais && <Dialogo titulo="Mais" aoFechar={() => setMais(false)}><div className="form"><div className="mais-lista">{menu.slice(noCelular).map(([p, n, I]) => <button key={p} onClick={() => { setMais(false); navegar(p); }}><I size={20} aria-hidden />{n}</button>)}</div></div></Dialogo>}
      {conta && <Conta s={s} aoFechar={() => setConta(false)} sair={sair} campo={!atende} />}
    </div>
  );
}

let convite: any = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); convite = e; });
function Instalar() {
  const [dica, setDica] = useState(false);
  if (matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone) return null;
  const apple = /iPhone|iPad/.test(navigator.userAgent);
  return <>{dica && <p className="aviso">{apple ? 'No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”.' : 'No menu do navegador, toque em “Instalar app” ou “Adicionar à tela inicial”.'}</p>}<Botao tipo="leve" onClick={async () => { if (convite) { await convite.prompt(); convite = null; } else setDica(true); }}><Download size={16} />Instalar no celular</Botao></>;
}

function Conta({ s, aoFechar, sair, campo }: { s: Sessao; aoFechar: () => void; sair: () => void; campo: boolean }) {
  const [senha, setSenha] = useState(false), [ok, setOk] = useState(false);
  return <Dialogo titulo={senha ? 'Trocar minha senha' : s.usuario.nome} aoFechar={aoFechar}>{senha ? <TrocarSenha email={s.usuario.email} pronto={() => { setSenha(false); setOk(true); }} /> : <div className="form"><p className="sub">{s.usuario.email}</p>{ok && <p role="status">Senha trocada. Os outros aparelhos foram desconectados.</p>}{campo && <div className="mais-lista"><button onClick={() => { aoFechar(); navegar('/campo'); }}><Navigation size={20} aria-hidden />Meu dia, como quem atende</button><button onClick={() => { aoFechar(); navegar('/rastreio'); }}><LocateFixed size={20} aria-hidden />Rastreio deste celular</button></div>}<div className="acoes"><Instalar /><Botao tipo="leve" onClick={() => setSenha(true)}><KeyRound size={16} />Trocar minha senha</Botao><Botao tipo="leve" onClick={sair}><LogOut size={16} />Sair</Botao></div></div>}</Dialogo>;
}

if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));

createRoot(document.getElementById('raiz')!).render(<App />);
