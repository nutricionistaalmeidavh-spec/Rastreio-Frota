import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/overpass';
import '../web/src/estilo.css';
import './montador.css';
import { ArrowLeft, ExternalLink, Plus } from 'lucide-react';
import { camposDoTipo, checklistDoTipo, type Config } from '../core/config.ts';
import { navegar, useCaminho } from '../web/src/rota.ts';
import { Alerta, aplicarCor, Botao, Campo, Carregando, Dialogo, Falhou, feito, Feitos, Marca, Percurso, Seta, useEnvio, Vazio } from '../web/src/ui.tsx';
import { BASE, dados, type Ficha, type Lista as TLista } from './dados.ts';
import { Personalizar } from './Personalizar.tsx';
import { Publicar } from './Publicar.tsx';

const NICHOS: Record<string, string> = { cftv: 'Câmeras e segurança', frete: 'Fretes' }, nicho = (n: string) => NICHOS[n] ?? n;
const SITUACAO = { rascunho: 'não publicado', mudou: 'mudanças a publicar', versao_nova: 'versão nova disponível', em_dia: 'em dia' };
const identificador = (nome: string) => nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');
const PERMISSOES = `https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=${encodeURIComponent(JSON.stringify([{ key: 'workers_scripts', type: 'edit' }, { key: 'd1', type: 'edit' }, { key: 'workers_r2', type: 'edit' }, { key: 'account_settings', type: 'read' }]))}&accountId=*&zoneId=all&name=${encodeURIComponent('Montador ArtiSys Campo')}`;

function Novo({ l, aoFechar }: { l: TLista; aoFechar: () => void }) {
  const [f, setF] = useState({ nome: '', nicho: l.nichos[0] ?? '', plano: l.planos[0] ?? '', contato: '' });
  const { ocupado, erro, submeter } = useEnvio(async () => { const { id } = await dados('/clientes', 'POST', { ...f, id: identificador(f.nome) }); navegar(`${BASE}/cliente/${id}`); });
  return <Dialogo titulo="Montar novo cliente" aoFechar={aoFechar}><form className="form" onSubmit={submeter}>
    <Campo rotulo="Nome da empresa">{(p) => <input {...p} autoFocus required minLength={2} maxLength={60} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />}</Campo>
    <Campo rotulo="Ramo" dica="Traz os serviços, campos e checklist de partida.">{(p) => <select {...p} value={f.nicho} onChange={(e) => setF({ ...f, nicho: e.target.value })}>{l.nichos.map((x) => <option key={x} value={x}>{nicho(x)}</option>)}</select>}</Campo>
    <Campo rotulo="Plano">{(p) => <select {...p} value={f.plano} onChange={(e) => setF({ ...f, plano: e.target.value })}>{l.planos.map((x) => <option key={x}>{x}</option>)}</select>}</Campo>
    <Campo rotulo="Contato" dica="WhatsApp ou e-mail. Fica só no painel.">{(p) => <input {...p} maxLength={180} value={f.contato} onChange={(e) => setF({ ...f, contato: e.target.value })} />}</Campo>
    {erro && <Alerta>{erro.message}</Alerta>}<div className="acoes fixas"><Botao tipo="leve" onClick={aoFechar}>Voltar</Botao><Botao type="submit" ocupado={ocupado}>Criar e definir</Botao></div></form></Dialogo>;
}

function Ligar({ pronto }: { pronto: () => void }) {
  const [token, setToken] = useState('');
  const { ocupado, erro, submeter } = useEnvio(async () => { const { contas } = await dados('/acesso', 'PUT', { token }); setToken(''); feito(`Ligado: ${contas} ${contas === 1 ? 'conta' : 'contas'}`); pronto(); });
  return <section className="cartao ligar"><h2>Ligue o montador à Cloudflare</h2><p>Só na primeira vez. É com esse acesso que o botão Publicar instala o sistema na conta de cada cliente.</p>
    <ol className="passos"><li>Abra a página da Cloudflare. As permissões já vêm marcadas.</li><li>Toque em <strong>Continue to summary</strong> e <strong>Create Token</strong>.</li><li>Copie o código e cole aqui.</li></ol>
    <div className="barra"><a className="btn leve" href={PERMISSOES} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden />Abrir Cloudflare</a></div>
    <form className="form" onSubmit={submeter}><Campo rotulo="Código de acesso da Cloudflare" dica="Fica cifrado e não aparece de novo.">{(p) => <input {...p} type="password" autoComplete="off" required value={token} onChange={(e) => setToken(e.target.value)} />}</Campo>{erro && <Alerta>{erro.message}</Alerta>}<div className="barra"><Botao type="submit" ocupado={ocupado}>Ligar</Botao></div></form></section>;
}

function Lista() {
  const [l, setL] = useState<TLista | null>(null), [erro, setErro] = useState(''), [novo, setNovo] = useState(false);
  const abrir = () => { setErro(''); dados<TLista>('/clientes').then(setL, (e) => setErro(e.message)); }; useEffect(() => { aplicarCor('#f5b301'); abrir(); }, []);
  const desligar = async () => { if (window.confirm('Desligar da Cloudflare? Os sistemas dos clientes continuam funcionando, mas você não publica até ligar de novo.')) { await dados('/acesso', 'DELETE').catch((e) => setErro(e.message)); abrir(); } };
  if (erro) return <Falhou erro={erro} tentar={abrir} />; if (!l) return <Carregando />;
  return <><a className="link voltar" href="/#owner"><ArrowLeft size={17} aria-hidden />Painel de licenças</a>
    <header className="topo"><div><h1>Clientes do Campo</h1><p className="sub">Defina o que foi combinado e publique.</p></div><Botao onClick={() => setNovo(true)}><Plus size={18} aria-hidden />Montar novo cliente</Botao></header>
    {!l.ligado_em && <Ligar pronto={abrir} />}
    {l.clientes.length ? <div className="lista">{l.clientes.map((c) => <button key={c.id} className="linha simples gente" onClick={() => navegar(`${BASE}/cliente/${c.id}`)}><span className="amostra" style={{ background: c.cor }} aria-hidden /><span className="quem"><strong>{c.nome}</strong><small>{nicho(c.nicho)}, {SITUACAO[c.situacao]}</small></span><Seta /></button>)}</div> : <Vazio titulo="Nenhum cliente ainda" />}
    {l.ligado_em && <p className="sub">Ligado à Cloudflare. <button className="link" onClick={() => void desligar()}>Desligar</button></p>}
    {novo && <Novo l={l} aoFechar={() => setNovo(false)} />}</>;
}

/** Como o técnico vai ver, com as peças reais do sistema. */
function Previa({ c }: { c: Config }) {
  const ativos = c.tiposServico.filter((t) => t.ativo), [t, setT] = useState(''), tipo = ativos.find((x) => x.chave === t) ?? ativos[0];
  if (!tipo) return null; const campos = camposDoTipo(c, tipo.chave), itens = checklistDoTipo(c, tipo.chave);
  const linhas = (l: { chave: string; rotulo: string }[], cobra: (x: any) => boolean, vazio: string) => l.length ? <ul>{l.map((x) => <li key={x.chave}>{x.rotulo}{cobra(x) && <small> obrigatório</small>}</li>)}</ul> : vazio;
  return <section className="amostra-tela" aria-label="Prévia"><Marca marca={c.marca} /><div><h1>Mercado Aurora</h1><p className="sub">{c.rotulos.ordem} #12, {tipo.rotulo}</p></div>
    <Percurso o={{ status: 'em_atendimento' }} config={c} />
    <Campo rotulo="Ver com o serviço">{(p) => <select {...p} value={tipo.chave} onChange={(e) => setT(e.target.value)}>{ativos.map((x) => <option key={x.chave} value={x.chave}>{x.rotulo}</option>)}</select>}</Campo>
    <dl><div><dt>{c.rotulos.tecnico} preenche</dt><dd>{linhas(campos, (x) => x.obrigatorio !== 'nunca', 'Nenhum campo')}</dd></div><div><dt>Checklist</dt><dd>{linhas(itens, (x) => x.obrigatorio, 'Nenhum item')}</dd></div>
      <div><dt>Para concluir</dt><dd>{[c.conclusao.fotosMinimas ? `${c.conclusao.fotosMinimas} ${c.conclusao.fotosMinimas > 1 ? 'fotos' : 'foto'}` : 'Fotos opcionais', { nao: 'sem assinatura', opcional: 'assinatura opcional', obrigatoria: 'assinatura obrigatória' }[c.conclusao.assinatura]].join(', ')}</dd></div><div><dt>Rastreio</dt><dd>{c.rastreio.ativo ? `Ligado, das ${c.rastreio.inicio} às ${c.rastreio.fim}` : 'Desligado'}</dd></div></dl>
    <span className="btn principal" aria-hidden>Concluir atendimento</span></section>;
}

function Cliente({ id }: { id: string }) {
  const [d, setD] = useState<Ficha | null>(null), [c, setC] = useState<Config | null>(null), [erro, setErro] = useState('');
  const buscar = async () => { const x = await dados<Ficha>(`/clientes/${id}`); setD(x); return x; };
  const abrir = () => { setErro(''); buscar().then((x) => { setC(x.config); aplicarCor(x.config.marca.cor); }, (e) => setErro(e.message)); }; useEffect(abrir, [id]);
  const apagar = async () => { if (!window.confirm(`Apagar ${d!.nome}? O que você definiu aqui se perde.`)) return; try { await dados(`/clientes/${id}`, 'DELETE'); navegar(BASE); } catch (e) { window.alert((e as Error).message); } };
  if (erro) return <Falhou erro={erro} tentar={abrir} />; if (!d || !c) return <Carregando />;
  return <><button className="link voltar" onClick={() => navegar(BASE)}><ArrowLeft size={17} aria-hidden />Clientes</button>
    <div className="montagem"><div className="pilha"><Personalizar inicial={d.config} titulo={d.nome} mudou={setC} salvar={async (config) => { const x = await dados<Ficha>(`/clientes/${id}`, 'PUT', { config, revisao: d.revisao }); setD(x); return x.config; }} />
      <Publicar f={d} pendente={JSON.stringify(c) !== JSON.stringify(d.config)} mudou={async () => { await buscar(); }} />{!d.publicado_em && !d.conta_id && <div><button className="link" onClick={() => void apagar()}>Apagar este cliente</button></div>}</div><Previa c={c} /></div></>;
}

function Montador() {
  const caminho = useCaminho(), id = caminho.match(/\/cliente\/([a-z0-9-]+)$/)?.[1];
  return <main id="conteudo" className="montador" key={caminho}>{id ? <Cliente id={id} /> : <Lista />}<Feitos /></main>;
}
createRoot(document.getElementById('raiz')!).render(<StrictMode><Montador /></StrictMode>);
