import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, ChevronRight, Copy, Search } from 'lucide-react';
import type { Copia, PedidoAgendar, PedidoAprovacao, PedidoAutorizar, PedidoDesconto } from '../../../core/loja.ts';
import { reais } from '../../../core/loja.ts';
import { api, hora, navegar, paraCampo, quandoFoi, useDados, useGuardado } from '../api.ts';
import { Alerta, Botao, Campo, Carregando, Dialogo, Falhou, feito, Info, useEnvio, Vazio } from '../ui.tsx';

type Pdv = { nome: string; criado_em: string; ultimo_envio: string | null } | null;
type Resposta = { pdv: Pdv; copia: Record<string, { em: string; dados: any } | undefined> };
const ABAS = [['/loja', 'Hoje'], ['/loja/contas', 'Contas'], ['/loja/resultado', 'Resultado'], ['/loja/estoque', 'Estoque']] as const;
const civil = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mesDe = (n: number) => { const h = new Date(); return civil(new Date(h.getFullYear(), h.getMonth() - n, 1)).slice(0, 7); };
const nomeMes = (m: string) => { const t = new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0]!.toUpperCase() + t.slice(1); };
const diaMes = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
const qtd = (n: number, un = 'un') => (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + (un === 'kg' ? ' kg' : '');

/** Atualiza sozinho enquanto a tela está aberta. */
function useVivo<T>(rota: string) {
  const r = useDados<T>(rota), { recarregar } = r;
  useEffect(() => { const f = () => { if (!document.hidden) void recarregar(); }, t = setInterval(f, 30_000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); }; }, [recarregar]);
  return r;
}
const Situacao = ({ pdv }: { pdv: Pdv }) => {
  if (!pdv?.ultimo_envio) return <p className="sub">Esperando o primeiro envio do PDV.</p>;
  const parado = Date.now() - Date.parse(pdv.ultimo_envio) > 15 * 60e3;
  return parado ? <p className="aviso">O PC da loja não envia desde {quandoFoi(pdv.ultimo_envio)}. Os números abaixo são desse momento.</p> : <p className="sub">{pdv.nome}. Atualizado {quandoFoi(pdv.ultimo_envio)}.</p>;
};

export function Loja({ caminho, pode }: { caminho: string; pode: boolean }) {
  const aba = ABAS.find(([p]) => p === caminho)?.[0] ?? '/loja';
  return <>
    <header className="topo"><h1>Loja</h1></header>
    <nav className="sub-abas" aria-label="Loja">{ABAS.map(([p, n]) => <a key={p} href={p} aria-current={p === aba ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navegar(p); }}>{n}</a>)}</nav>
    {aba === '/loja' ? <Hoje pode={pode} /> : aba === '/loja/contas' ? <Contas /> : aba === '/loja/resultado' ? <Resultado /> : <Estoque />}
  </>;
}

function Hoje({ pode }: { pode: boolean }) {
  const mes = mesDe(0), anterior = mesDe(1), { dados: d, erro, recarregar } = useVivo<Resposta>(`/loja/dados?chaves=caixa,os,aprovacoes,vendas:${mes},vendas:${anterior}`), ped = useVivo<Pedido[]>('/loja/pedidos'), pedidos = ped.dados ?? [], espera = pedidos.some((x) => !x.respondido_em), lerPedidos = ped.recarregar;
  // Enquanto a loja não responde, confere mais vezes. Quando ela responde, busca os números novos.
  useEffect(() => { if (!espera) return; const t = setInterval(() => void lerPedidos(), 5000); return () => { clearInterval(t); void recarregar(); }; }, [espera, lerPedidos, recarregar]);
  if (erro && !d) return <Falhou erro={erro} tentar={recarregar} />;
  if (!d) return <Carregando />;
  const v = d.copia[`vendas:${mes}`]?.dados as Copia['vendas'] | undefined, ant = d.copia[`vendas:${anterior}`]?.dados as Copia['vendas'] | undefined, cx = d.copia.caixa?.dados as Copia['caixa'] | undefined, os = d.copia.os?.dados as Copia['os'] | undefined;
  if (!cx) return <><Situacao pdv={d.pdv} /><Vazio titulo="Ainda sem dados da loja" texto="Eles aparecem assim que o PDV enviar." /></>;
  const h = new Date(), hoje = v?.dias.find((x) => x.dia === civil(h)) ?? { total: 0, quantidade: 0 }, gaveta = cx.abertos.reduce((s, c) => s + c.dinheiro, 0);
  // Compara com os mesmos dias do mês passado, senão o começo do mês sempre parece ruim.
  const ate = ant?.dias.filter((x) => Number(x.dia.slice(8)) <= h.getDate()).reduce((s, x) => s + x.total, 0) ?? 0, dif = v && ate > 0 ? Math.round((v.total / ate - 1) * 100) : null;
  const maior = Math.max(1, ...(v?.formas ?? []).map((f) => f.total));
  return <>
    <Situacao pdv={d.pdv} />
    <Aprovacoes itens={(d.copia.aprovacoes?.dados as Copia['aprovacoes'] | undefined)?.itens ?? []} pedidos={pedidos} pode={pode} mudou={lerPedidos} />
    <div className="numeros dinheiro"><div><b>{reais(hoje.total)}</b><span>Vendido hoje</span></div><div><b>{hoje.quantidade}</b><span>{hoje.quantidade === 1 ? 'Venda hoje' : 'Vendas hoje'}</span></div><div><b>{reais(hoje.quantidade ? Math.round(hoje.total / hoje.quantidade) : 0)}</b><span>Ticket médio</span></div><div><b>{cx.abertos.length ? reais(gaveta) : 'Fechado'}</b><span>{cx.abertos.length ? 'Dinheiro no caixa' : 'Caixa'}</span></div></div>
    <div className="colunas">
      <section className="cartao"><h2>{nomeMes(mes)}</h2><p className="grande"><strong>{reais(v?.total ?? 0)}</strong>{dif !== null && <span className={dif < 0 ? 'erro' : 'bom'}>{dif > 0 ? '+' : ''}{dif}% sobre os mesmos dias do mês passado</span>}</p>
        {v && v.dias.length > 1 && <Dias dias={v.dias} />}
        {!!v?.formas.length && <ul className="barras">{v.formas.map((f) => <li key={f.nome}><span>{f.nome}</span><b>{reais(f.total)}</b><i style={{ width: `${Math.max(1, (f.total / maior) * 100)}%` }} /></li>)}</ul>}</section>
      <section className="cartao"><h2>Caixas</h2>{cx.abertos.length ? <ul className="fatos">{cx.abertos.map((c, i) => <li key={i}><span><strong>{c.operador}</strong><small>Aberto {quandoFoi(new Date(c.desde).toISOString())}, {c.vendas} {c.vendas === 1 ? 'venda' : 'vendas'}</small></span><b>{reais(c.dinheiro)}</b></li>)}</ul> : <p className="sub">Nenhum caixa aberto agora.</p>}
        {cx.fechados.length > 0 && <><h3>Últimos fechamentos</h3><ul className="fatos">{cx.fechados.slice(0, 5).map((c) => <li key={c.id}><span><strong>{c.operador}</strong><small>{quandoFoi(new Date(c.em).toISOString())}, contou {reais(c.contado)}</small></span><b className={c.diferenca ? 'erro' : ''}>{c.diferenca === 0 ? 'Certo' : `${c.diferenca < 0 ? 'Falta' : 'Sobra'} ${reais(Math.abs(c.diferenca))}`}</b></li>)}</ul></>}</section>
      {os && (os.abertas > 0 || os.cobrar > 0) && <section className="cartao ordens-loja"><h2 className="com-info">Ordens da loja<Info sobre="as ordens da loja">São as OS criadas no PDV. As da equipe na rua ficam no menu de ordens.</Info></h2><p>{os.abertas} em andamento{os.cobrar > 0 && <>, <strong>{os.cobrar} para cobrar ({reais(os.valorCobrar)})</strong></>}.{os.sinal > 0 && ` Sinal já recebido: ${reais(os.sinal)}.`}</p>
        <OrdensLoja lista={os.lista} pedidos={pedidos} pode={pode} recarregar={lerPedidos} /></section>}
      {!!v?.produtos.length && <section className="cartao"><h2>Mais vendidos no mês</h2><ol className="rank">{v.produtos.slice(0, 8).map((x) => <li key={x.nome}><span>{x.nome}</span><b>{reais(x.total)}</b></li>)}</ol></section>}
    </div>
  </>;
}

type OrdemLoja = Copia['os']['lista'][number];
type Pedido = { id: string; tipo: 'os.agendar' | 'os.desconto' | 'os.autorizar' | 'aprovacao'; dados: any; criado_em: string; respondido_em: string | null; aceito: number | null; resposta: string | null };
const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : null);
const pedindo = (p: Pedido) => p.tipo === 'os.agendar' ? `${p.dados.novo.tecnico || 'sem técnico'}, ${p.dados.novo.quando ? quandoFoi(iso(p.dados.novo.quando)) : 'sem data'}` : p.tipo === 'os.desconto' ? `desconto de ${reais(p.dados.desconto)}` : 'autorização';

/** Alguém está parado no balcão: vem antes de tudo na tela. */
function Aprovacoes({ itens, pedidos, pode, mudou }: { itens: Copia['aprovacoes']['itens']; pedidos: Pedido[]; pode: boolean; mudou: () => Promise<void> }) {
  const [, tique] = useState(0); useEffect(() => { const t = setInterval(() => tique((n) => n + 1), 15_000); return () => clearInterval(t); }, []);
  const vivos = itens.filter((i) => i.vence > Date.now()); if (!vivos.length) return null;
  return <section className="aprovacoes" aria-label="Pedidos de aprovação">{vivos.map((i) => <Aprovacao key={i.id} i={i} resposta={pedidos.find((p) => p.tipo === 'aprovacao' && p.dados.aprovacao === i.id)} pode={pode} mudou={mudou} />)}</section>;
}
function Aprovacao({ i, resposta, pode, mudou }: { i: Copia['aprovacoes']['itens'][number]; resposta?: Pedido; pode: boolean; mudou: () => Promise<void> }) {
  const [id] = useState(() => crypto.randomUUID()), [recusar, setRecusar] = useState(false), [motivo, setMotivo] = useState('');
  const responder = (aceito: boolean) => async () => { const dados: PedidoAprovacao = { aprovacao: i.id, aceito, motivo: aceito ? '' : motivo }; await api('/loja/pedidos', 'POST', { id, tipo: 'aprovacao', dados }); await mudou(); feito(aceito ? 'Aprovado' : 'Recusado'); };
  const sim = useEnvio(responder(true)), nao = useEnvio(responder(false)), erro = sim.erro ?? nao.erro;
  return <article className="cartao aprovar"><h2>{i.quem} pede aprovação</h2><p>{i.motivo}</p>
    {i.dados.length > 0 && <dl>{i.dados.map((d) => <div key={d.nome}><dt>{d.nome}</dt><dd>{d.valor}</dd></div>)}</dl>}
    {resposta ? <p className={resposta.aceito === 0 ? 'erro' : 'espera'}>{!resposta.respondido_em ? 'Resposta enviada. Esperando a loja confirmar.' : resposta.aceito ? `${resposta.resposta} na loja.` : `${resposta.resposta}.`}</p>
      : !pode ? <p className="sub">Seu acesso não aprova pela loja. Peça para quem administra.</p>
      : <>{recusar && <Campo rotulo="Motivo (a loja vai ver)">{(p) => <input {...p} autoFocus maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>}{erro && <Alerta>{erro.message}</Alerta>}
        <div className="barra">{recusar ? <><Botao tipo="leve" onClick={() => setRecusar(false)}>Voltar</Botao><Botao tipo="perigo" ocupado={nao.ocupado} onClick={() => nao.submeter()}>Confirmar recusa</Botao></> : <><Botao tipo="leve" disabled={sim.ocupado} onClick={() => setRecusar(true)}>Recusar</Botao><Botao ocupado={sim.ocupado} onClick={() => sim.submeter()}>Aprovar</Botao></>}</div></>}
    <p className="sub">Vale até {hora(iso(i.vence)!)}.</p></article>;
}

function OrdensLoja({ lista, pedidos, pode, recarregar }: { lista: OrdemLoja[]; pedidos: Pedido[]; pode: boolean; recarregar: () => Promise<void> }) {
  const [aberta, setAberta] = useState<string | null>(null), [agendar, setAgendar] = useState(false), [todas, setTodas] = useState(false);
  const ultimo = (id: string) => pedidos.find((x) => x.dados.os === id), atual = lista.find((o) => o.id === aberta), fechar = () => { setAberta(null); setAgendar(false); };
  return <><ul className="fatos">{(todas ? lista : lista.slice(0, 8)).map((o) => {
    const u = ultimo(o.id), rec = u && u.aceito === 0 && Date.now() - Date.parse(u.respondido_em!) < 864e5 ? u.resposta : null;
    return <li key={o.id}><button className="ordem-loja" disabled={!o.agendavel} onClick={() => setAberta(o.id)}><span><strong>OS {o.numero}, {o.cliente}</strong><small>{o.situacao}{o.tecnico && `, ${o.tecnico}`}{o.quando ? `, ${quandoFoi(iso(o.quando))}` : o.agendavel ? ', sem data' : ''}</small>
      {u && !u.respondido_em && <small className="espera">Aguardando a loja: {pedindo(u)}</small>}{rec && <small className="erro">Não foi aceito. {rec}.</small>}</span><b>{reais(o.total)}</b>{o.agendavel && <ChevronRight size={18} aria-hidden />}</button></li>; })}</ul>
    {lista.length > 8 && !todas && <Botao tipo="leve" onClick={() => setTodas(true)}>Ver todas ({lista.length})</Botao>}
    {atual && (atual.orcamento && !agendar ? <Orcamento key={`${atual.id}:${atual.total}`} o={atual} q={atual.orcamento} pode={pode} ultimo={ultimo(atual.id)} aoAgendar={() => setAgendar(true)} aoFechar={fechar} mudou={recarregar} /> : <Agendar o={atual} esperando={!!ultimo(atual.id) && !ultimo(atual.id)!.respondido_em} aoFechar={fechar} mudou={recarregar} />)}</>;
}
const COMO = { telefone: 'Por telefone', whatsapp: 'Pelo WhatsApp', loja: 'Na loja', assinatura: 'Assinatura no papel' } as const;
/** "50", "50,00" ou "10%". Null quando não dá para entender. */
const lerDesconto = (s: string, cheio: number) => { const p = /^\s*(\d{1,2}(?:[.,]\d+)?)\s*%\s*$/.exec(s); if (p) return Math.round((cheio * Number(p[1]!.replace(',', '.'))) / 100); if (!s.trim()) return 0; const v = s.replace(/R\$|\s/g, ''); return /^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(v) ? Math.round(Number(v.replace(/\./g, '').replace(',', '.')) * 100) : null; };
function Orcamento({ o, q, pode, ultimo, aoAgendar, aoFechar, mudou }: { o: OrdemLoja; q: NonNullable<OrdemLoja['orcamento']>; pode: boolean; ultimo?: Pedido; aoAgendar: () => void; aoFechar: () => void; mudou: () => Promise<void> }) {
  const [id] = useState(() => crypto.randomUUID()), [passo, setPasso] = useState<'ver' | 'desconto' | 'autorizar'>('ver'), [texto, setTexto] = useState(''), [por, setPor] = useState(o.cliente), [como, setComo] = useState<keyof typeof COMO>('telefone'), [semPagar, setSemPagar] = useState(false);
  const cheio = o.total + q.desconto, novo = lerDesconto(texto, cheio), ruim = novo === null || novo >= cheio, esperando = !!ultimo && !ultimo.respondido_em, antes = { total: o.total, desconto: q.desconto };
  const lucroDe = (d: number) => q.lucro - (d - q.desconto), pct = (l: number, v: number) => (v > 0 ? ` (${Math.round((l / v) * 100)}%)` : '');
  const mandar = (tipo: string, dados: PedidoDesconto | PedidoAutorizar) => async () => { await api('/loja/pedidos', 'POST', { id, tipo, dados }); await mudou(); aoFechar(); feito('Enviado para a loja'); };
  const desc = useEnvio(mandar('os.desconto', { os: o.id, numero: o.numero, antes, desconto: novo ?? 0 })), aut = useEnvio(mandar('os.autorizar', { os: o.id, numero: o.numero, antes, por, como, semPagamento: semPagar }));
  const Lucro = ({ l, v }: { l: number; v: number }) => <div><dt>Lucro estimado</dt><dd className={l < 0 ? 'erro' : ''}>{reais(l)}{pct(l, v)}</dd></div>;
  return <Dialogo titulo={`Orçamento ${o.numero}`} aoFechar={aoFechar}>
    {passo === 'ver' ? <div className="form"><p><strong>{o.cliente}</strong><br />{o.servico}</p>
      <ul className="fatos">{q.itens.map((i, n) => <li key={n}><span>{qtd(i.qtd)} x {i.nome}</span><b>{reais(i.valor)}</b></li>)}</ul>
      <dl>{q.desconto > 0 && <><div><dt>Valor cheio</dt><dd>{reais(cheio)}</dd></div><div><dt>Desconto</dt><dd>{reais(-q.desconto)}</dd></div></>}<div><dt>Total</dt><dd><strong>{reais(o.total)}</strong></dd></div><Lucro l={q.lucro} v={o.total} /></dl>
      {q.semCusto && <p className="aviso">Há peça sem custo cadastrado. O lucro real é menor.</p>}
      {esperando && <p className="aviso">Aguardando a loja: {pedindo(ultimo!)}.</p>}
      <div className="acoes fixas"><Botao tipo="leve" onClick={aoAgendar}><CalendarClock size={17} />Agendar</Botao>{pode && <><Botao tipo="leve" disabled={esperando} onClick={() => { setTexto(q.desconto ? (q.desconto / 100).toFixed(2).replace('.', ',') : ''); setPasso('desconto'); }}>Desconto</Botao><Botao disabled={esperando} onClick={() => setPasso('autorizar')}>Autorizar</Botao></>}</div></div>
    : passo === 'desconto' ? <form className="form" onSubmit={desc.submeter}><Campo rotulo="Desconto em reais ou em %" erro={texto.trim() && ruim ? 'Use um valor menor que o total, como 50,00 ou 10%.' : undefined}>{(p) => <input {...p} autoFocus value={texto} placeholder="50,00 ou 10%" onChange={(e) => setTexto(e.target.value)} />}</Campo>
      {!ruim && <dl><div><dt>Fica por</dt><dd><strong>{reais(cheio - novo!)}</strong></dd></div><Lucro l={lucroDe(novo!)} v={cheio - novo!} /></dl>}{desc.erro && <Alerta>{desc.erro.message}</Alerta>}
      <div className="acoes fixas"><Botao tipo="leve" onClick={() => setPasso('ver')}>Voltar</Botao><Botao type="submit" ocupado={desc.ocupado} disabled={ruim || novo === q.desconto}>Enviar para a loja</Botao></div></form>
    : <form className="form" onSubmit={aut.submeter}><p>Total de <strong>{reais(o.total)}</strong>. As peças ficam reservadas e o serviço vai para o técnico.</p>
      <div className="grade"><Campo rotulo="Quem do cliente autorizou">{(p) => <input {...p} required maxLength={120} value={por} onChange={(e) => setPor(e.target.value)} />}</Campo><Campo rotulo="Como">{(p) => <select {...p} value={como} onChange={(e) => setComo(e.target.value as keyof typeof COMO)}>{Object.entries(COMO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}</Campo></div>
      {q.falta > 0 && <label className="marcar inteiro"><input type="checkbox" checked={semPagar} onChange={(e) => setSemPagar(e.target.checked)} />Autorizar sem receber antes os {reais(q.falta)} que a loja exige</label>}{aut.erro && <Alerta>{aut.erro.message}</Alerta>}
      <div className="acoes fixas"><Botao tipo="leve" onClick={() => setPasso('ver')}>Voltar</Botao><Botao type="submit" ocupado={aut.ocupado} disabled={!por.trim() || (q.falta > 0 && !semPagar)}>Autorizar</Botao></div></form>}
  </Dialogo>;
}
function Agendar({ o, esperando, aoFechar, mudou }: { o: OrdemLoja; esperando: boolean; aoFechar: () => void; mudou: () => Promise<void> }) {
  const [id] = useState(() => crypto.randomUUID()), { dados: r } = useDados('/responsaveis'), [tecnico, setTecnico] = useState(o.tecnico), [quando, setQuando] = useState(paraCampo(iso(o.quando)));
  const { ocupado, erro, submeter } = useEnvio(async () => {
    const ms = quando ? new Date(quando).getTime() : null, dados: PedidoAgendar = { os: o.id, numero: o.numero, novo: { tecnico: tecnico.trim(), quando: ms }, antes: { tecnico: o.tecnico, quando: o.quando } };
    if (ms && ms !== o.quando && ms < Date.now()) throw new Error('Escolha um horário que ainda não passou.');
    await api('/loja/pedidos', 'POST', { id, tipo: 'os.agendar', dados }); await mudou(); aoFechar(); feito('Enviado para a loja');
  });
  return <Dialogo titulo={`Agendar OS ${o.numero}`} aoFechar={aoFechar}><form className="form" onSubmit={submeter}><p><strong>{o.cliente}</strong><br />{o.servico}</p>
    {esperando && <p className="aviso">Já há um agendamento desta OS esperando a loja. O novo só vale se for enviado depois da resposta.</p>}
    <div className="grade"><Campo rotulo="Técnico">{(p) => <><input {...p} list="tecnicos-loja" maxLength={80} value={tecnico} onChange={(e) => setTecnico(e.target.value)} /><datalist id="tecnicos-loja">{(r?.pessoas ?? []).filter((x: any) => x.perfil === 'tecnico').map((x: any) => <option key={x.id} value={x.nome} />)}</datalist></>}</Campo><Campo rotulo="Data e hora">{(p) => <input {...p} type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />}</Campo></div>
    <p className="sub">A mudança vale quando o PDV da loja confirmar. Com o PC desligado, ela espera.</p>{erro && <Alerta>{erro.message}</Alerta>}<div className="acoes fixas"><Botao type="submit" ocupado={ocupado} disabled={esperando || (tecnico.trim() === o.tecnico && quando === paraCampo(iso(o.quando)))}><CalendarClock size={17} />Agendar</Botao></div></form></Dialogo>;
}

/** Resumo no Início: vendido hoje e dinheiro no caixa. */
export function LojaNoInicio() {
  const mes = mesDe(0), { dados: d } = useVivo<Resposta>(`/loja/dados?chaves=caixa,vendas:${mes}`), cx = d?.copia.caixa?.dados as Copia['caixa'] | undefined, v = d?.copia[`vendas:${mes}`]?.dados as Copia['vendas'] | undefined;
  if (!cx) return null;
  const h = v?.dias.find((x) => x.dia === civil(new Date()));
  return <><header className="topo menor"><h2>Loja</h2><button className="link" onClick={() => navegar('/loja')}>Ver tudo</button></header><div className="numeros dois dinheiro"><button onClick={() => navegar('/loja')}><b>{reais(h?.total ?? 0)}</b><span>Vendido hoje</span></button><button onClick={() => navegar('/loja')}><b>{cx.abertos.length ? reais(cx.abertos.reduce((s, c) => s + c.dinheiro, 0)) : 'Fechado'}</b><span>{cx.abertos.length ? 'Dinheiro no caixa' : 'Caixa'}</span></button></div><Situacao pdv={d!.pdv} /></>;
}

function Dias({ dias }: { dias: Copia['vendas']['dias'] }) {
  const max = Math.max(1, ...dias.map((x) => x.total)), melhor = dias.reduce((a, b) => (b.total > a.total ? b : a));
  return <figure className="dias-venda"><div aria-hidden>{dias.map((x) => <i key={x.dia} style={{ height: `${Math.max(2, (x.total / max) * 100)}%` }} title={`${diaMes(x.dia)}: ${reais(x.total)}`} />)}</div><figcaption><span>{diaMes(dias[0]!.dia)}</span><span>Melhor dia: {diaMes(melhor.dia)}, {reais(melhor.total)}</span><span>{diaMes(dias.at(-1)!.dia)}</span></figcaption></figure>;
}

function Contas() {
  const { dados: d, erro, recarregar } = useVivo<Resposta>('/loja/dados?chaves=contas'), [tipo, setTipo] = useGuardado<'pagar' | 'receber'>('contas', 'pagar');
  if (erro && !d) return <Falhou erro={erro} tentar={recarregar} />;
  if (!d) return <Carregando />;
  const c = d.copia.contas?.dados as Copia['contas'] | undefined, hoje = civil(new Date()), x = c?.[tipo];
  return <><Situacao pdv={d.pdv} />{!c || !x ? <Vazio titulo="Ainda sem contas" /> : <>
    <div className="numeros dois">{(['pagar', 'receber'] as const).map((t) => <button key={t} aria-pressed={t === tipo} onClick={() => setTipo(t)}><b>{reais(c[t].total)}</b><span>{t === 'pagar' ? 'A pagar' : 'A receber'}</span>{c[t].vencidas > 0 && <small className="erro">{reais(c[t].vencidas)} vencido</small>}</button>)}</div>
    {x.lista.length ? <ul className="lista fatos cheia">{x.lista.map((l) => <li key={l.id}><span><strong>{l.nome}</strong><small>{l.quem}</small></span><span className="valor"><b>{reais(l.falta)}</b><small className={l.vence < hoje ? 'erro' : ''}>{l.vence === hoje ? 'Vence hoje' : `${l.vence < hoje ? 'Venceu' : 'Vence'} ${l.vence.split('-').reverse().join('/')}`}</small></span></li>)}</ul> : <Vazio titulo={tipo === 'pagar' ? 'Nada a pagar' : 'Nada a receber'} />}
    <p className="sub">Para dar baixa ou lançar uma conta, use o PDV.</p></>}</>;
}

function Resultado() {
  const [mes, setMes] = useGuardado('mes-loja', mesDe(0)), { dados: d, erro, recarregar } = useVivo<Resposta>(`/loja/dados?chaves=resultado:${mes}`);
  const r = d?.copia[`resultado:${mes}`]?.dados as Copia['resultado'] | undefined;
  return <>{d && <Situacao pdv={d.pdv} />}
    <div className="filtros"><label className="mes">Mês<select value={mes} onChange={(e) => setMes(e.target.value)}>{Array.from({ length: 12 }, (_, i) => mesDe(i)).map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}</select></label></div>
    {erro && !d ? <Falhou erro={erro} tentar={recarregar} /> : !d ? <Carregando /> : !r ? <Vazio titulo="Sem movimento nesse mês" /> : <section className="cartao"><table className="tabela resultado-loja"><tbody>{r.linhas.map((l) => <tr key={l.id} className={l.nivel === 0 ? 'soma' : ''}><th scope="row">{l.nome}</th><td className={l.valor < 0 && l.nivel === 0 ? 'erro' : ''}>{reais(l.valor)}</td></tr>)}</tbody></table>{r.avisos.map((a) => <p key={a} className="sub">{a}</p>)}</section>}
  </>;
}

function Estoque() {
  const { dados: d, erro, recarregar } = useVivo<Resposta>('/loja/estoque'), [busca, setBusca] = useState(''), [baixo, setBaixo] = useGuardado('estoque-baixo', false), [mostrar, setMostrar] = useState(60);
  const todos = useMemo(() => Object.values(d?.copia ?? {}).flatMap((p) => (p!.dados as Copia['estoque']).itens).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [d]);
  const livre = (i: { prateleira: number; reservado: number }) => i.prateleira - i.reservado, falta = (i: (typeof todos)[number]) => livre(i) < 0 || (i.minimo > 0 && livre(i) < i.minimo);
  const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), q = sem(busca.trim()), achados = todos.filter((i) => (!baixo || falta(i)) && (!q || sem(`${i.nome} ${i.codigo}`).includes(q))), baixos = todos.filter(falta).length;
  if (erro && !d) return <Falhou erro={erro} tentar={recarregar} />;
  if (!d) return <Carregando />;
  return <><Situacao pdv={d.pdv} />
    <div className="filtros"><label className="busca"><Search size={18} aria-hidden /><input type="search" aria-label="Buscar produto ou código" placeholder="Buscar produto ou código" value={busca} onChange={(e) => { setBusca(e.target.value); setMostrar(60); }} /></label><Botao tipo={baixo ? 'principal' : 'leve'} aria-pressed={baixo} onClick={() => setBaixo(!baixo)}>Baixo ({baixos})</Botao></div>
    {achados.length ? <ul className="lista fatos cheia">{achados.slice(0, mostrar).map((i) => <li key={i.id}><span><strong>{i.nome}</strong><small>Código {i.codigo}. Na prateleira: {qtd(i.prateleira, i.un)}{i.reservado > 0 && `, reservado: ${qtd(i.reservado, i.un)}`}</small></span><span className="valor"><b className={falta(i) ? 'erro' : ''}>{qtd(livre(i), i.un)}</b><small>{i.minimo > 0 ? `mínimo ${qtd(i.minimo, i.un)}` : 'disponível'}</small></span></li>)}</ul> : <Vazio titulo={todos.length ? 'Nada encontrado' : 'Ainda sem produtos'} />}
    {achados.length > mostrar && <Botao tipo="leve" onClick={() => setMostrar(mostrar + 100)}>Mostrar mais ({achados.length - mostrar})</Botao>}
  </>;
}

// ---------- Ligação com o PDV, em Dados e suporte ----------
export function LigarPdv({ mudou }: { mudou: () => void }) {
  const { dados: d, erro, recarregar } = useDados<{ pdv: Pdv }>('/loja'), [cod, setCod] = useState<{ codigo: string; endereco: string; expira_em: string } | null>(null), [certeza, setCerteza] = useState(false);
  const gerar = useEnvio(async () => { setCod(await api('/loja/codigo', 'POST', {})); }), soltar = useEnvio(async () => { await api('/loja', 'DELETE'); setCerteza(false); await recarregar(); mudou(); feito('PDV desligado'); });
  useEffect(() => { if (!cod) return; const t = setInterval(() => void recarregar(), 4000); return () => clearInterval(t); }, [cod, recarregar]);
  // Ligou enquanto o código estava na tela.
  useEffect(() => { if (cod && d?.pdv && d.pdv.criado_em > new Date(Date.parse(cod.expira_em) - 15 * 60e3).toISOString()) { setCod(null); mudou(); feito('PDV ligado'); } }, [d, cod, mudou]);
  return <section className="cartao"><h2 className="com-info">PDV da loja<Info sobre="a ligação com o PDV">O PDV envia uma cópia das vendas, contas e estoque para você consultar aqui. Os dados continuam no PC da loja, e nada é alterado por aqui.</Info></h2>
    {erro && <Alerta>{erro}</Alerta>}{(gerar.erro ?? soltar.erro) && <Alerta>{(gerar.erro ?? soltar.erro)!.message}</Alerta>}
    {cod ? <><p>No PDV, abra <strong>Gestão, Configurações, App do dono</strong> e informe:</p><dl><div><dt>Endereço</dt><dd>{cod.endereco}</dd></div><div><dt>Código</dt><dd className="codigo">{cod.codigo}</dd></div></dl><p className="sub">Vale até {hora(cod.expira_em)} e serve uma vez só.</p><Botao tipo="leve" onClick={() => void navigator.clipboard.writeText(cod.endereco).then(() => feito('Endereço copiado'))}><Copy size={16} />Copiar endereço</Botao></>
      : d?.pdv ? <><p><strong>{d.pdv.nome}</strong> ligado. {d.pdv.ultimo_envio ? `Último envio: ${quandoFoi(d.pdv.ultimo_envio)}.` : 'Esperando o primeiro envio.'}</p>{certeza ? <><p>Desligar apaga a cópia daqui. No PC da loja nada muda.</p><div className="barra"><Botao tipo="leve" onClick={() => setCerteza(false)}>Voltar</Botao><Botao tipo="perigo" ocupado={soltar.ocupado} onClick={() => soltar.submeter()}>Desligar</Botao></div></> : <div className="barra"><Botao tipo="leve" ocupado={gerar.ocupado} onClick={() => gerar.submeter()}>Trocar de computador</Botao><Botao tipo="leve" onClick={() => setCerteza(true)}>Desligar</Botao></div>}</>
      : d && <><p className="sub">Veja vendas, contas e estoque da loja neste app.</p><Botao ocupado={gerar.ocupado} onClick={() => gerar.submeter()}>Gerar código para ligar</Botao></>}
  </section>;
}
