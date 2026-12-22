import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/overpass';
import '../web/src/estilo.css';
import './montador.css';
import { ArrowLeft, Check, Copy, Plus } from 'lucide-react';
import { camposDoTipo, checklistDoTipo, type Config } from '../core/config.ts';
import { api } from '../web/src/api.ts';
import { navegar, useCaminho } from '../web/src/rota.ts';
import { Alerta, aplicarCor, Botao, Campo, Carregando, Dialogo, Falhou, Feitos, Marca, Percurso, Seta, useEnvio, Vazio } from '../web/src/ui.tsx';
import { Personalizar } from './Personalizar.tsx';

type Cliente = { id: string; nicho: string; nome: string; cor: string; comBanco: boolean };
const NICHOS: Record<string, string> = { cftv: 'Câmeras e segurança', frete: 'Fretes' }, nicho = (n: string) => NICHOS[n] ?? n;
const identificador = (nome: string) => nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

function Novo({ nichos, aoFechar }: { nichos: string[]; aoFechar: () => void }) {
  const [nome, setNome] = useState(''), [n, setN] = useState(nichos[0] ?? ''), id = identificador(nome);
  const { ocupado, erro, submeter } = useEnvio(async () => { await api('/clientes', 'POST', { id, nicho: n, nome }); navegar(`/cliente/${id}`); });
  return <Dialogo titulo="Montar novo cliente" aoFechar={aoFechar}><form className="form" onSubmit={submeter}>
    <Campo rotulo="Nome da empresa">{(p) => <input {...p} autoFocus required minLength={2} maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
    <Campo rotulo="Ramo" dica="Traz os serviços, campos e checklist de partida.">{(p) => <select {...p} value={n} onChange={(e) => setN(e.target.value)}>{nichos.map((x) => <option key={x} value={x}>{nicho(x)}</option>)}</select>}</Campo>
    {erro && <Alerta>{erro.message}</Alerta>}<div className="acoes fixas"><Botao tipo="leve" onClick={aoFechar}>Voltar</Botao><Botao type="submit" ocupado={ocupado}>Criar e definir</Botao></div></form></Dialogo>;
}

function Lista() {
  const [d, setD] = useState<{ clientes: Cliente[]; nichos: string[] } | null>(null), [erro, setErro] = useState(''), [novo, setNovo] = useState(false);
  const abrir = () => { setErro(''); api('/clientes').then(setD, (e) => setErro(e.message)); }; useEffect(() => { aplicarCor('#f5b301'); abrir(); }, []);
  if (erro) return <Falhou erro={erro} tentar={abrir} />; if (!d) return <Carregando />;
  return <><header className="topo"><div><h1>Clientes</h1><p className="sub">Defina aqui o que foi combinado, antes de publicar.</p></div><Botao onClick={() => setNovo(true)}><Plus size={18} />Montar novo cliente</Botao></header>
    {d.clientes.length ? <div className="lista">{d.clientes.map((c) => <button key={c.id} className="linha simples gente" onClick={() => navegar(`/cliente/${c.id}`)}><span className="amostra" style={{ background: c.cor }} aria-hidden /><span className="quem"><strong>{c.nome}</strong><small>{nicho(c.nicho)}, {c.comBanco ? 'pronto para publicar' : 'falta criar o banco'}</small></span><Seta /></button>)}</div> : <Vazio titulo="Nenhum cliente ainda" />}
    {novo && <Novo nichos={d.nichos} aoFechar={() => setNovo(false)} />}</>;
}

/** Como o técnico vai ver, com as peças reais do sistema. */
function Previa({ c }: { c: Config }) {
  const ativos = c.tiposServico.filter((t) => t.ativo), [t, setT] = useState(''), tipo = ativos.find((x) => x.chave === t) ?? ativos[0];
  if (!tipo) return null; const campos = camposDoTipo(c, tipo.chave), itens = checklistDoTipo(c, tipo.chave);
  return <section className="amostra-tela" aria-label="Prévia"><Marca marca={c.marca} /><div><h1>Mercado Aurora</h1><p className="sub">{c.rotulos.ordem} #12, {tipo.rotulo}</p></div>
    <Percurso o={{ status: 'em_atendimento' }} config={c} />
    <Campo rotulo="Ver com o serviço">{(p) => <select {...p} value={tipo.chave} onChange={(e) => setT(e.target.value)}>{ativos.map((x) => <option key={x.chave} value={x.chave}>{x.rotulo}</option>)}</select>}</Campo>
    <dl><div><dt>{c.rotulos.tecnico} preenche</dt><dd>{campos.length ? <ul>{campos.map((x) => <li key={x.chave}>{x.rotulo}{x.obrigatorio !== 'nunca' && <small> obrigatório</small>}</li>)}</ul> : 'Nenhum campo'}</dd></div><div><dt>Checklist</dt><dd>{itens.length ? <ul>{itens.map((x) => <li key={x.chave}>{x.rotulo}{x.obrigatorio && <small> obrigatório</small>}</li>)}</ul> : 'Nenhum item'}</dd></div>
      <div><dt>Para concluir</dt><dd>{[c.conclusao.fotosMinimas ? `${c.conclusao.fotosMinimas} ${c.conclusao.fotosMinimas > 1 ? 'fotos' : 'foto'}` : 'Fotos opcionais', { nao: 'sem assinatura', opcional: 'assinatura opcional', obrigatoria: 'assinatura obrigatória' }[c.conclusao.assinatura]].join(', ')}</dd></div><div><dt>Rastreio</dt><dd>{c.rastreio.ativo ? `Ligado, das ${c.rastreio.inicio} às ${c.rastreio.fim}` : 'Desligado'}</dd></div></dl>
    <span className="btn principal" aria-hidden>Concluir atendimento</span></section>;
}

function Publicar({ c }: { c: Cliente }) {
  const [copiado, setCopiado] = useState(false), cmd = `CLIENTE=${c.id} npm run build && CLIENTE=${c.id} npm run publicar`;
  return <section className="cartao"><h2>Publicar</h2>{c.comBanco ? <><p>Salve e rode no terminal, na pasta do projeto. Serve para a primeira entrega e para cada mudança depois.</p><pre>{cmd}</pre><div className="barra"><Botao tipo="leve" onClick={() => { void navigator.clipboard.writeText(cmd).then(() => setCopiado(true)); }}>{copiado ? <Check size={16} /> : <Copy size={16} />}{copiado ? 'Copiado' : 'Copiar'}</Botao></div></> : <p>Falta criar o banco na conta Cloudflare do cliente. Os passos estão em <strong>docs/NOVO-CLIENTE.md</strong>.</p>}</section>;
}

function Cliente({ id }: { id: string }) {
  const [d, setD] = useState<(Cliente & { config: Config }) | null>(null), [c, setC] = useState<Config | null>(null), [erro, setErro] = useState('');
  const abrir = () => { setErro(''); api(`/clientes/${id}`).then((x) => { setD(x); setC(x.config); aplicarCor(x.config.marca.cor); }, (e) => setErro(e.message)); }; useEffect(abrir, [id]);
  if (erro) return <Falhou erro={erro} tentar={abrir} />; if (!d || !c) return <Carregando />;
  return <><button className="link voltar" onClick={() => navegar('/')}><ArrowLeft size={17} aria-hidden />Clientes</button>
    <div className="montagem"><div className="pilha"><Personalizar inicial={d.config} titulo={d.nome} mudou={setC} salvar={async (config) => { const x = await api(`/clientes/${id}`, 'PUT', { config }); setD(x); return x.config; }} /><Publicar c={d} /></div><Previa c={c} /></div></>;
}

function Montador() {
  const caminho = useCaminho(), id = caminho.match(/^\/cliente\/([a-z0-9-]+)$/)?.[1];
  return <main id="conteudo" className="montador" key={caminho}>{id ? <Cliente id={id} /> : <Lista />}<Feitos /></main>;
}
createRoot(document.getElementById('raiz')!).render(<StrictMode><Montador /></StrictMode>);
