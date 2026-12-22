import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, ClipboardList, House, KeyRound, LogOut, Palette, Users, UsersRound } from 'lucide-react';
import '@fontsource-variable/inter';
import './estilo.css';
import type { Status } from '../../core/config.ts';
import { api, ErroApi, navegar, useCaminho, useDados } from './api.ts';
import { Alerta, aplicarCor, Botao, Carregando, Dialogo, Falhou, Marca, Vazio } from './ui.tsx';
import { Agenda } from './telas/Agenda.tsx';
import { Clientes } from './telas/Clientes.tsx';
import { Entrar, TrocarSenha } from './telas/Entrar.tsx';
import { Equipe } from './telas/Equipe.tsx';
import { DetalheOrdem, Linha, Ordens, type Sessao } from './telas/Ordens.tsx';
import { Personalizar } from './telas/Personalizar.tsx';

function Inicio({ s }: { s: Sessao }) {
  const [periodo] = useState(() => { const h = new Date(), a = new Date(h.getFullYear(), h.getMonth(), h.getDate()); return `/agenda?de=${a.toISOString()}&ate=${new Date(h.getFullYear(), h.getMonth(), h.getDate() + 1).toISOString()}`; });
  const r = useDados('/resumo'), h = useDados(periodo), rot = s.config.rotulos, adm = s.usuario.perfil === 'admin';
  if (r.erro || h.erro) return <Falhou erro={(r.erro ?? h.erro)!} tentar={() => { void r.recarregar(); void h.recarregar(); }} />;
  if (!r.dados || !h.dados) return <Carregando />;
  const total = Object.values(r.dados.porStatus as Record<string, number>).reduce((a, b) => a + b, 0);
  return (
    <>
      <header className="topo"><div><h1>Olá, {s.usuario.nome.split(' ')[0]}</h1><p className="sub">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div></header>
      {r.dados.atrasadas > 0 && <Alerta>{r.dados.atrasadas === 1 ? 'Um atendimento passou do horário previsto.' : `${r.dados.atrasadas} atendimentos passaram do horário previsto.`}</Alerta>}
      <div className="numeros">{(['aberta', 'agendada', 'em_deslocamento', 'em_atendimento'] as Status[]).map((k) => <div key={k} className={`s-${k}`}><b>{r.dados.porStatus[k] ?? 0}</b><span>{rot.status[k]}</span></div>)}</div>
      <h2>Hoje</h2>
      {h.dados.marcadas.length ? <div className="lista">{h.dados.marcadas.map((o: any) => <Linha key={o.id} o={o} config={s.config} />)}</div>
        : <Vazio titulo="Nada marcado para hoje">{adm && total === 0 && <ol className="passos"><li><button className="link" onClick={() => navegar('/personalizar')}>Coloque a marca da empresa</button></li><li><button className="link" onClick={() => navegar('/equipe')}>Cadastre a equipe</button></li><li><button className="link" onClick={() => navegar('/ordens')}>Crie a primeira {rot.ordem}</button></li></ol>}</Vazio>}
      {h.dados.semData.length > 0 && <><h2>Esperando data</h2><div className="lista">{h.dados.semData.slice(0, 5).map((o: any) => <Linha key={o.id} o={o} config={s.config} />)}</div></>}
    </>
  );
}

function App() {
  const [inicio, setInicio] = useState<any>(null), [s, setS] = useState<Sessao | null>(null), [erro, setErro] = useState(''), [conta, setConta] = useState(false), caminho = useCaminho();
  const abrir = useCallback(async () => {
    setErro('');
    try { const x = await api<Sessao>('/eu'); aplicarCor(x.config.marca.cor); document.title = x.config.marca.nome; setS(x); }
    catch (e) {
      if ((e as ErroApi).status !== 401) return setErro((e as Error).message);
      try { const i = await api('/inicio'); aplicarCor(i.marca.cor); document.title = i.marca.nome; setS(null); setInicio(i); } catch (x) { setErro((x as Error).message); }
    }
  }, []);
  useEffect(() => { void abrir(); addEventListener('sessao-terminou', abrir); return () => removeEventListener('sessao-terminou', abrir); }, [abrir]);
  if (erro) return <main className="entrada"><Falhou erro={erro} tentar={abrir} /></main>;
  if (!s) return inicio ? <Entrar marca={inicio.marca} primeiro={inicio.primeiroAcesso} pronto={abrir} /> : <main className="entrada"><Carregando /></main>;
  if ((s.usuario as any).trocar_senha) return <main className="entrada"><div className="cartao vidro"><Marca marca={s.config.marca} /><h1>Crie sua senha</h1><TrocarSenha obrigatoria email={s.usuario.email} pronto={abrir} /></div></main>;
  const adm = s.usuario.perfil === 'admin', r = s.config.rotulos;
  const menu = [['/', 'Início', House], ['/ordens', r.ordens, ClipboardList], ['/agenda', 'Agenda', CalendarDays], ...(adm ? [['/clientes', r.clientes, UsersRound], ['/equipe', 'Equipe', Users], ['/personalizar', 'Personalizar', Palette]] : [])] as [string, string, typeof House][];
  const sair = async () => { await api('/sair', 'POST').catch(() => {}); navegar('/'); void abrir(); };
  const ordem = caminho.match(/^\/ordens\/([\w-]+)$/)?.[1];
  const tela = ordem ? <DetalheOrdem key={ordem} s={s} id={ordem} /> : caminho === '/' ? <Inicio s={s} /> : caminho === '/ordens' ? <Ordens s={s} /> : caminho === '/agenda' ? <Agenda s={s} />
    : adm && caminho === '/clientes' ? <Clientes s={s} /> : adm && caminho === '/equipe' ? <Equipe s={s} />
    : adm && caminho === '/personalizar' ? <Personalizar s={s} mudou={(config, revisaoConfig) => { setS({ ...s, config, revisaoConfig }); aplicarCor(config.marca.cor); document.title = config.marca.nome; }} />
    : <Vazio titulo="Página não encontrada"><Botao onClick={() => navegar('/')}>Ir para o início</Botao></Vazio>;
  return (
    <div className="app">
      <aside><Marca marca={s.config.marca} />
        <nav aria-label="Principal">{menu.map(([p, n, I]) => { const aqui = p === '/' ? caminho === '/' : caminho.startsWith(p); return <a key={p} href={p} aria-current={aqui ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navegar(p); }}><I size={20} aria-hidden /><span>{n}</span></a>; })}</nav>
        <button className="conta" onClick={() => setConta(true)}><b aria-hidden>{s.usuario.nome[0]}</b><span>{s.usuario.nome}<small>{adm ? 'Administrador' : r.tecnico}</small></span></button></aside>
      <main id="conteudo">{tela}</main>
      {conta && <Conta s={s} aoFechar={() => setConta(false)} sair={sair} />}
    </div>
  );
}

function Conta({ s, aoFechar, sair }: { s: Sessao; aoFechar: () => void; sair: () => void }) {
  const [senha, setSenha] = useState(false), [ok, setOk] = useState(false);
  return <Dialogo titulo={senha ? 'Trocar minha senha' : s.usuario.nome} aoFechar={aoFechar}>{senha ? <TrocarSenha email={s.usuario.email} pronto={() => { setSenha(false); setOk(true); }} /> : <div className="form"><p className="sub">{s.usuario.email}</p>{ok && <p role="status">Senha trocada. Os outros aparelhos foram desconectados.</p>}<div className="acoes"><Botao tipo="leve" onClick={() => setSenha(true)}><KeyRound size={16} />Trocar minha senha</Botao><Botao tipo="leve" onClick={sair}><LogOut size={16} />Sair</Botao></div></div>}</Dialogo>;
}

createRoot(document.getElementById('raiz')!).render(<App />);
