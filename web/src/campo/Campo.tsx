import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Banknote, Camera, Minus, Plus, FileText, Check, CloudOff, CloudUpload, Image, MapPin, Phone, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import { checklistDoTipo, type Config, type Status } from '../../../core/config.ts';
import { faltaParaConcluir, faltaReceber, FORMAS, sobraDe, type DaLoja, type Forma, type Recebimento, type UsoPecas } from '../../../core/campo.ts';
import { reais } from '../../../core/loja.ts';
import { encerrada, validarDados, type Dados } from '../../../core/ordens.ts';
import { api, useDados, dataFalada, intervalo, quandoFoi, hora, navegar, voltarPara } from '../api.ts';
import { CamposOS } from '../telas/CamposOS.tsx';
import { atrasada, numeroDe, Sinais, tipoDe } from '../telas/Ordens.tsx';
import { Alerta, Botao, Campo, Carregando, Dialogo, Etiqueta, feito, Info, Percurso, Prioridade, useEnvio, Vazio } from '../ui.tsx';
import type { ItemFila } from './banco.ts';
import { anexar, comandar, descartar, localizar, reduzirFoto, sincronizar, tentarDeNovo, useCampo, verOrdem } from './fila.ts';

const NOMES = { a_caminho: 'A caminho', check_in: 'Check-in', salvar: 'Preenchimento', check_out: 'Conclusão', receber: 'Recebimento' } as const;
const nomeItem = (i: ItemFila) => i.tipo === 'comando' ? NOMES[i.comando.tipo] : i.anexo.tipo === 'foto' ? 'Foto' : 'Assinatura';

export function Envios() {
  const e = useCampo(), [ver, setVer] = useState(false), pend = e.fila.filter((i) => i.estado === 'pendente').length, rec = e.fila.filter((i) => i.estado === 'recusado');
  const [classe, icone, texto] = rec.length ? ['ruim', <TriangleAlert size={16} key="i" />, rec.length === 1 ? 'Um envio precisa de você' : `${rec.length} envios precisam de você`]
    : e.situacao === 'sem_internet' ? ['fora', <CloudOff size={16} key="i" />, pend ? `Sem internet. ${pend} para enviar` : 'Sem internet']
    : pend ? ['indo', <CloudUpload size={16} key="i" />, `Enviando ${pend}`] : ['bom', <Check size={16} key="i" />, 'Tudo enviado'];
  return <>
    <button className={`envios ${classe}`} onClick={() => setVer(true)}>{icone}<span role="status">{texto}</span></button>
    {ver && <Dialogo titulo="Envios" aoFechar={() => setVer(false)}><div className="form">
      <p className="sub com-info">{e.pacote ? `Atualizado ${quandoFoi(e.pacote.em)}` : 'Ainda não atualizado'}<Info sobre="envios sem internet">O que você faz sem internet fica guardado neste celular e segue sozinho quando a conexão volta, com o app aberto.</Info></p>
      {e.fila.length === 0 ? <Vazio titulo="Nada esperando envio" /> : <ul className="editor">{e.fila.map((i) => <li key={i.seq}><span className="quem"><strong>{verOrdem(e, i.ordemId) ? numeroDe(verOrdem(e, i.ordemId)) : `#${i.numero}`}: {nomeItem(i)}</strong><small className={i.erro ? 'erro' : ''}>{i.erro ?? quandoFoi(i.tipo === 'comando' ? i.comando.em : i.anexo.criado_em)}</small></span>
        {i.estado === 'recusado' && <><Botao tipo="leve" onClick={() => tentarDeNovo(i.seq!)}>Tentar de novo</Botao><Botao tipo="leve" onClick={() => { if (window.confirm('Descartar este envio? Ele não será mais enviado.')) void descartar(i.seq!); }}>Descartar</Botao></>}</li>)}</ul>}
      <div className="acoes"><Botao onClick={() => sincronizar()} ocupado={e.situacao === 'enviando'}><RefreshCw size={16} />Atualizar agora</Botao></div>
    </div></Dialogo>}
  </>;
}

const diaDe = (iso: string) => { const d = new Date(iso); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

export function MeuDia({ config }: { config: Config }) {
  const e = useCampo();
  if (!e.carregado || (!e.pacote && e.situacao === 'enviando')) return <Carregando />;
  if (!e.pacote) return <><header className="topo"><h1>Meu dia</h1><Envios /></header>{e.erro && <Alerta>{e.erro}</Alerta>}<Vazio titulo="Conecte à internet para carregar seus atendimentos" /></>;
  const todas = e.pacote.ordens.map((o) => verOrdem(e, o.id)!), hoje = diaDe(new Date().toISOString()), grupos: [string, any[]][] = [];
  const por = (t: string, l: any[]) => { if (l.length) grupos.push([t, l]); };
  const abertas = todas.filter((o) => !encerrada(o.status)), emCurso = (o: any) => ['em_deslocamento', 'em_atendimento'].includes(o.status), resto = abertas.filter((o) => !emCurso(o)), com = resto.filter((o) => o.inicio_previsto);
  por('Agora', abertas.filter(emCurso)); por('Atrasadas', com.filter((o) => diaDe(o.inicio_previsto) < hoje)); por('Hoje', com.filter((o) => diaDe(o.inicio_previsto) === hoje));
  for (const d of [...new Set(com.map((o) => diaDe(o.inicio_previsto)).filter((d) => d > hoje))].sort((a, b) => a - b)) por(new Date(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }), com.filter((o) => diaDe(o.inicio_previsto) === d));
  por('Sem data', resto.filter((o) => !o.inicio_previsto)); por('Concluídas há pouco', todas.filter((o) => o.status === 'concluida'));
  return <>
    <header className="topo"><div><h1>Meu dia</h1><p className="sub">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><Envios /></header>
    {e.pacote.temLoja && <PedirOS />}
    {e.erro && <Alerta>{e.erro}</Alerta>}{e.pacote.cortado && <Alerta>Você tem mais de {e.pacote.ordens.length} atendimentos. Aqui aparecem os primeiros; fale com o escritório.</Alerta>}
    {grupos.length === 0 && <Vazio titulo="Nenhum atendimento para você" texto="Quando o escritório marcar algo, aparece aqui." />}
    {grupos.map(([t, l]) => <section key={t}><h2>{t}</h2><div className="pilha">{l.map((o) => <button key={o.id} className={`visita${emCurso(o) ? ` corrente s-${o.status}` : ''}`} onClick={() => navegar(`/campo/${o.id}`)}>
      <span className={`quando${atrasada(o) ? ' erro' : ''}`}>{o.inicio_previsto ? hora(o.inicio_previsto) : 'Livre'}</span><span className="quem"><strong>{o.cliente}</strong><small>{tipoDe(config, o.tipo)}</small>{o.endereco && <small>{o.endereco}{o.cidade ? `, ${o.cidade}` : ''}</small>}{t === 'Hoje' && atrasada(o) && <small className="erro">Atrasada</small>}</span>
      <Sinais o={o} config={config}>{e.fila.some((i) => i.ordemId === o.id) && <CloudUpload size={16} aria-label="Com envio pendente" />}</Sinais></button>)}</div></section>)}
  </>;
}

export function Miniatura({ ordem, a, apagar }: { ordem: string; a: any; apagar?: () => void }) {
  const [url, setUrl] = useState(a.arquivo ? '' : `/api/ordens/${ordem}/anexos/${a.id}`), [falhou, setFalhou] = useState(false);
  useEffect(() => { setFalhou(false); if (!a.arquivo) { setUrl(`/api/ordens/${ordem}/anexos/${a.id}`); return; } const u = URL.createObjectURL(a.arquivo); setUrl(u); return () => URL.revokeObjectURL(u); }, [a.arquivo, a.id, ordem]);
  const nome = a.tipo === 'assinatura' ? `Assinatura${a.legenda ? ` de ${a.legenda}` : ''}` : `Foto${a.momento ? ` ${a.momento === 'durante' ? 'durante' : a.momento}` : ''}`;
  return <figure className={a.tipo}>{falhou || !url ? <span className="sem-foto"><Image size={22} aria-hidden />{falhou ? 'Já enviada. Abra com internet' : ''}</span> : <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={nome} loading="lazy" onError={() => setFalhou(true)} /></a>}
    <figcaption>{nome}{a.arquivo && <CloudUpload size={14} aria-label="Esperando envio" />}</figcaption>{apagar && <button type="button" className="icone apagar" aria-label={`Apagar ${nome.toLowerCase()}`} onClick={apagar}><Trash2 size={16} /></button>}</figure>;
}

function Assinar({ mudar }: { mudar: (c: HTMLCanvasElement | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), riscando = useRef(false);
  const limpar = () => { const c = ref.current!, x = c.getContext('2d')!; const k = Math.min(3, devicePixelRatio || 1); c.width = c.clientWidth * k; c.height = c.clientHeight * k; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(k, k); x.lineWidth = 2.4; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#0b1526'; mudar(null); };
  useEffect(limpar, []);
  const ponto = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  return <div className="assinar"><canvas ref={ref} role="img" aria-label="Área para assinar com o dedo"
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); riscando.current = true; const x = ref.current!.getContext('2d')!, [a, b] = ponto(e); x.beginPath(); x.moveTo(a, b); x.lineTo(a + 0.1, b); x.stroke(); }}
    onPointerMove={(e) => { if (!riscando.current) return; const x = ref.current!.getContext('2d')!; for (const n of (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent])) { const r = ref.current!.getBoundingClientRect(); x.lineTo(n.clientX - r.left, n.clientY - r.top); } x.stroke(); }}
    onPointerUp={() => { if (riscando.current) { riscando.current = false; mudar(ref.current); } }} onPointerCancel={() => { riscando.current = false; }} /><button type="button" className="link" onClick={limpar}>Limpar assinatura</button></div>;
}

function Concluir({ o, config, comFotos, aoFechar }: { o: any; config: Config; comFotos: boolean; aoFechar: () => void }) {
  const [obs, setObs] = useState(''), [nome, setNome] = useState(''), assinatura = useRef<HTMLCanvasElement | null>(null), [assinou, setAssinou] = useState(false), modo = comFotos ? config.conclusao.assinatura : 'nao', ja = o.anexos.some((a: any) => a.tipo === 'assinatura');
  const falta = faltaParaConcluir(config, o, comFotos); if (assinou || ja) delete falta.assinatura;
  const { ocupado, erro, submeter } = useEnvio(async () => {
    const em = new Date().toISOString();
    if (Object.keys(falta).length) throw new Error('Complete o que falta para concluir.');
    if (assinou && !nome.trim()) throw new Error('Escreva o nome de quem assinou.');
    const gps = await localizar();
    if (assinou && assinatura.current) { const b = await new Promise<Blob | null>((r) => assinatura.current!.toBlob(r, 'image/png')); if (!b) throw new Error('A assinatura não foi gravada. Limpe e assine de novo.'); await anexar(o, b, 'assinatura', null, nome.trim()); }
    await comandar(o, 'check_out', { em, gps, observacao: obs || null, dados: o.dados }); aoFechar(); feito('Atendimento concluído');
  });
  return <Dialogo titulo={`Concluir ${config.rotulos.ordem} ${numeroDe(o)}`} aoFechar={aoFechar}><form className="form" onSubmit={submeter}>
    {Object.keys(falta).length > 0 && <div className="alerta"><strong>Ainda falta</strong><ul>{Object.entries(falta).map(([k, v]) => <li key={k}>{k.startsWith('checklist.') ? `Checklist: ${config.checklist.find((c) => `checklist.${c.chave}` === k)?.rotulo}` : v}</li>)}</ul></div>}
    {modo !== 'nao' && !ja && <><div className="campo"><span className="rotulo">Assinatura do {config.rotulos.cliente.toLowerCase()}{modo === 'obrigatoria' ? ' *' : ' (opcional)'}</span><Assinar mudar={(c) => { assinatura.current = c; setAssinou(!!c); }} /></div>
      {assinou && <Campo rotulo="Nome de quem assinou *">{(p) => <input {...p} maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>}</>}
    {o.loja?.pecas.some((x: DaLoja['pecas'][number]) => sobraDe(x, o.loja_uso) > 0) && <p className="aviso">Você vai devolver à loja: {o.loja.pecas.filter((x: any) => sobraDe(x, o.loja_uso) > 0).map((x: any) => `${qtdTexto(sobraDe(x, o.loja_uso))} ${x.nome}`).join(', ')}.</p>}
    <Campo rotulo="Observação">{(p) => <textarea {...p} rows={2} maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} />}</Campo>
    {erro && <Alerta>{erro.message}</Alerta>}
    <div className="acoes fixas"><Botao tipo="leve" onClick={aoFechar}>Voltar</Botao><Botao type="submit" ocupado={ocupado} disabled={Object.keys(falta).length > 0}>Fazer check-out</Botao></div>
  </form></Dialogo>;
}

const qtdTexto = (n: number) => (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const lerQtd = (t: string) => Math.round(Number(t.replace(',', '.')) * 1000) || 0;

/** Peças que saíram da loja: quanto usou, quanto volta e o que usou além da OS. */
function PecasDaLoja({ o, loja, uso, editar, aoErrar }: { o: any; loja: DaLoja; uso: UsoPecas | null; editar: boolean; aoErrar: (t: string) => void }) {
  const [novo, setNovo] = useState(false), [nome, setNome] = useState(''), [qtd, setQtd] = useState('1');
  const guardar = async (x: UsoPecas) => { try { await comandar(o, 'salvar', { pecas: x }); } catch (e) { aoErrar((e as Error).message); } };
  const atual: UsoPecas = uso ?? { usadas: {}, extras: [] }, usou = (p: DaLoja['pecas'][number]) => Math.min(p.levadas, atual.usadas[p.sku] ?? p.levadas);
  const mudar = (p: DaLoja['pecas'][number], n: number) => guardar({ ...atual, usadas: { ...atual.usadas, [p.sku]: Math.max(0, Math.min(p.levadas, n)) } });
  if (!loja.pecas.length && !editar && !atual.extras.length) return null;
  return <section className="cartao"><h2 className="com-info">Peças da loja<Info sobre="as peças da loja">Informe quanto usou. O que sobrar, devolva ao estoquista: a loja confere e só então o estoque muda.</Info></h2>
    {loja.pecas.length > 0 && <ul className="pecas">{loja.pecas.map((p) => <li key={p.sku}><span><strong>{p.nome}</strong><small>{p.levadas ? `Levou ${qtdTexto(p.levadas)}${p.levadas < p.qtd ? ` de ${qtdTexto(p.qtd)}` : ''}` : `${qtdTexto(p.qtd)} para retirar na loja`}{p.levadas > 0 && sobraDe(p, uso) > 0 && `, devolver ${qtdTexto(sobraDe(p, uso))}`}</small></span>
      {p.levadas > 0 && (editar ? p.un === 'un' && p.levadas % 1000 === 0 ? <span className="conta"><button type="button" aria-label={`Usei menos: ${p.nome}`} disabled={usou(p) <= 0} onClick={() => mudar(p, usou(p) - 1000)}><Minus size={18} /></button><output aria-label={`Usadas: ${p.nome}`}>{qtdTexto(usou(p))}</output><button type="button" aria-label={`Usei mais: ${p.nome}`} disabled={usou(p) >= p.levadas} onClick={() => mudar(p, usou(p) + 1000)}><Plus size={18} /></button></span>
        : <input className="medida" inputMode="decimal" aria-label={`Usado de ${p.nome}`} defaultValue={qtdTexto(usou(p))} key={usou(p)} onBlur={(e) => { const n = lerQtd(e.target.value); if (n !== usou(p)) void mudar(p, n); }} /> : <b>{qtdTexto(usou(p))} usadas</b>)}</li>)}</ul>}
    {atual.extras.length > 0 && <><h3>Usadas além da OS</h3><ul className="pecas">{atual.extras.map((x) => <li key={x.id}><span><strong>{x.nome}</strong><small>{qtdTexto(x.qtd)}, a loja vai conferir</small></span>{editar && <button type="button" className="icone" aria-label={`Tirar ${x.nome}`} onClick={() => guardar({ ...atual, extras: atual.extras.filter((y) => y.id !== x.id) })}><Trash2 size={18} /></button>}</li>)}</ul></>}
    {editar && (novo ? <form className="form" onSubmit={(e) => { e.preventDefault(); if (!nome.trim() || lerQtd(qtd) <= 0) return; void guardar({ ...atual, extras: [...atual.extras, { id: crypto.randomUUID(), nome: nome.trim(), qtd: lerQtd(qtd) }] }); setNovo(false); setNome(''); setQtd('1'); }}>
      <div className="grade"><Campo rotulo="Peça">{(p) => <input {...p} autoFocus required maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo><Campo rotulo="Quantidade">{(p) => <input {...p} required inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} />}</Campo></div>
      <div className="barra"><Botao tipo="leve" onClick={() => setNovo(false)}>Voltar</Botao><Botao type="submit">Incluir</Botao></div></form> : <Botao tipo="leve" onClick={() => setNovo(true)}><Plus size={17} />Usei outra peça</Botao>)}
  </section>;
}

/** Dinheiro recebido no cliente. Fica guardado sem internet e só entra no caixa quando a loja confere. */
function Receber({ o, loja, feitos }: { o: any; loja: DaLoja; feitos: Recebimento[] }) {
  const falta = faltaReceber(loja, feitos) ?? 0, [aberto, setAberto] = useState(false), [forma, setForma] = useState<Forma>('pix'), [valor, setValor] = useState('');
  const { ocupado, erro, submeter } = useEnvio(async () => {
    const v = Math.round(Number(valor.replace(/\./g, '').replace(',', '.')) * 100);
    if (!(v > 0)) throw new Error('Informe o valor recebido.'); if (v > falta) throw new Error(`Falta receber só ${reais(falta)}.`);
    await comandar(o, 'receber', { recebimento: { valor: v, forma } }); setAberto(false); feito('Recebimento guardado');
  });
  return <section className="cartao"><h2>Pagamento</h2><p>{falta ? <>Falta receber <strong>{reais(falta)}</strong></> : 'Nada a receber do cliente.'}</p>
    {feitos.length > 0 && <ul className="pecas">{feitos.map((r) => <li key={r.id}><span><strong>{reais(r.valor)}</strong><small>{FORMAS[r.forma]}, {quandoFoi(r.em)}</small></span><small className={loja.conferidos[r.id] === false ? 'erro' : ''}>{r.id in loja.conferidos ? (loja.conferidos[r.id] ? 'Conferido pela loja' : 'Recusado pela loja') : 'Entregar à loja'}</small></li>)}</ul>}
    {falta > 0 && <Botao tipo="leve" onClick={() => { setValor((falta / 100).toFixed(2).replace('.', ',')); setAberto(true); }}><Banknote size={18} />Registrar recebimento</Botao>}
    {aberto && <Dialogo titulo="Registrar recebimento" aoFechar={() => setAberto(false)}><form className="form" onSubmit={submeter}><Campo rotulo="Valor (R$)">{(p) => <input {...p} autoFocus inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />}</Campo>
      <Campo rotulo="Forma">{(p) => <select {...p} value={forma} onChange={(e) => setForma(e.target.value as Forma)}>{Object.entries(FORMAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}</Campo>
      <p className="sub">A loja confere antes de entrar no caixa. Depois de enviado, só ela pode corrigir.</p>{erro && <Alerta>{erro.message}</Alerta>}<div className="acoes fixas"><Botao tipo="leve" onClick={() => setAberto(false)}>Voltar</Botao><Botao type="submit" ocupado={ocupado}>Recebi</Botao></div></form></Dialogo>}
  </section>;
}

/** Serviço novo visto na rua: vira orçamento na loja. */
function PedirOS() {
  const [aberto, setAberto] = useState(false), [id, setId] = useState(''), [f, setF] = useState({ cliente: '', telefone: '', endereco: '', servico: '' }), p = useDados<any[]>('/campo/pedidos');
  const { ocupado, erro, submeter } = useEnvio(async () => { await api('/campo/pedidos', 'POST', { id, dados: f }); setAberto(false); setF({ cliente: '', telefone: '', endereco: '', servico: '' }); void p.recarregar(); feito('Pedido enviado à loja'); });
  const m = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return <><div className="barra"><Botao tipo="leve" onClick={() => { setId(crypto.randomUUID()); void p.recarregar(); setAberto(true); }}><Plus size={17} />Pedir OS à loja</Botao></div>
    {aberto && <Dialogo titulo="Pedir OS à loja" aoFechar={() => setAberto(false)}><form className="form" onSubmit={submeter}><p className="sub">A loja recebe como orçamento e fala com o cliente. Precisa de internet para enviar.</p>
      <div className="grade"><Campo rotulo="Cliente *" erro={erro?.campos['dados.cliente']}>{(x) => <input {...x} maxLength={120} value={f.cliente} onChange={m('cliente')} />}</Campo><Campo rotulo="Telefone">{(x) => <input {...x} inputMode="tel" maxLength={30} value={f.telefone} onChange={m('telefone')} />}</Campo>
        <Campo rotulo="Endereço" inteiro>{(x) => <input {...x} maxLength={200} value={f.endereco} onChange={m('endereco')} />}</Campo><Campo rotulo="O que precisa ser feito *" erro={erro?.campos['dados.servico']} inteiro>{(x) => <textarea {...x} rows={3} maxLength={1000} value={f.servico} onChange={m('servico')} />}</Campo></div>
      {erro && <Alerta>{erro.message}</Alerta>}
      {!!p.dados?.length && <><h3>Últimos pedidos</h3><ul className="pecas">{p.dados.map((x) => <li key={x.id}><span><strong>{x.dados.cliente}</strong><small>{x.respondido_em ? x.resposta : 'Aguardando a loja'}</small></span><small>{quandoFoi(x.criado_em)}</small></li>)}</ul></>}
      <div className="acoes fixas"><Botao tipo="leve" onClick={() => setAberto(false)}>Voltar</Botao><Botao type="submit" ocupado={ocupado}>Enviar à loja</Botao></div></form></Dialogo>}</>;
}

export function Atendimento({ id, config }: { id: string; config: Config }) {
  const e = useCampo(), o = verOrdem(e, id), [indo, setIndo] = useState(''), [erro, setErro] = useState(''), [aviso, setAviso] = useState(''), [concluir, setConcluir] = useState(false), [momento, setMomento] = useState('durante');
  const [dados, setDados] = useState<Dados | null>(null), salvo = useRef<Dados>({}), atual = useRef<{ o: any; dados: Dados | null }>({ o: null, dados: null }), camera = useRef<HTMLInputElement>(null), galeria = useRef<HTMLInputElement>(null);
  atual.current = { o, dados };
  // A marca aparece no toque; a gravação no celular vem logo atrás e desfaz se falhar.
  const [marcas, setMarcas] = useState<Record<string, boolean>>({});
  const marcar = async (k: string, v: boolean) => { setMarcas((m) => ({ ...m, [k]: v })); try { await comandar(o, 'salvar', { checklist: { [k]: v } }); } catch (x) { setErro((x as Error).message); setMarcas((m) => ({ ...m, [k]: !v })); } };
  const trabalhando = o?.status === 'em_atendimento';
  useEffect(() => { if (trabalhando && !dados) { salvo.current = o.dados; setDados(o.dados); } if (!trabalhando && dados) setDados(null); }, [trabalhando, dados, o]);
  // Preenchimento salvo sozinho: pouco depois de digitar, ao sair da tela e ao trocar de app.
  const guardar = useRef(async () => {});
  guardar.current = async () => {
    const { o, dados } = atual.current; if (!o || !dados || o.status !== 'em_atendimento') return;
    const ruins = validarDados(config, o.tipo, dados, 'criar', o.dados).erros, mud: Record<string, any> = {};
    for (const k of new Set([...Object.keys(dados), ...Object.keys(salvo.current)])) if (JSON.stringify(dados[k]) !== JSON.stringify(salvo.current[k]) && !(k in ruins && dados[k] !== undefined)) mud[k] = dados[k] ?? null;
    if (!Object.keys(mud).length) return;
    const antes = salvo.current; salvo.current = { ...dados };
    try { await comandar(o, 'salvar', { dados: mud }); } catch (x) { salvo.current = antes; setErro((x as Error).message); }
  };
  useEffect(() => { if (!dados) return; const t = setTimeout(() => void guardar.current(), 900); return () => clearTimeout(t); }, [dados]);
  useEffect(() => { const f = () => { if (document.hidden) void guardar.current(); }; document.addEventListener('visibilitychange', f); return () => { document.removeEventListener('visibilitychange', f); void guardar.current(); }; }, []);

  if (!e.carregado) return <Carregando />;
  const voltar = <button className="link voltar" onClick={() => voltarPara('/campo')}><ArrowLeft size={17} />Meu dia</button>;
  if (!o) return <>{voltar}{e.situacao === 'enviando' ? <Carregando /> : <Vazio titulo="Este atendimento não está mais com você" texto="Ele pode ter sido passado para outra pessoa ou cancelado." />}<Envios /></>;
  const agir = async (tipo: 'a_caminho' | 'check_in') => {
    if (indo) return; setIndo(tipo); setErro(''); setAviso('');
    try { const em = new Date().toISOString(), gps = tipo === 'check_in' ? await localizar() : null; await comandar(o, tipo, { em, gps }); feito(tipo === 'check_in' ? 'Check-in feito' : 'A caminho'); if (tipo === 'check_in' && !gps) setAviso('Check-in feito sem localização. Para as próximas, permita o acesso à localização no navegador.'); }
    catch (x) { setErro((x as Error).message); } finally { setIndo(''); }
  };
  const fotos = async (l: FileList | null) => { setErro(''); setIndo('foto'); try { for (const a of l ?? []) await anexar(o, await reduzirFoto(a), 'foto', momento); } catch (x) { setErro((x as Error).message); } finally { setIndo(''); } };
  const apagar = async (a: any) => { if (!window.confirm('Apagar esta foto?')) return; try { if (a.seq) await descartar(a.seq); else { await api(`/ordens/${o.id}/anexos/${a.id}`, 'DELETE'); await sincronizar(); } } catch (x) { setErro((x as Error).message); } };
  const itens = checklistDoTipo(config, o.tipo), mapa = o.endereco && `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([o.endereco, o.cidade].filter(Boolean).join(', '))}`, comFotos = !!e.pacote?.comFotos;
  const recusas = e.fila.filter((i) => i.ordemId === o.id && i.estado === 'recusado');
  return <div className="atendimento">
    <div className="cabeca">{voltar}<Envios /></div>
    <header className="topo"><div><h1>{o.cliente}</h1><p className="sub">{config.rotulos.ordem} {numeroDe(o)}, {tipoDe(config, o.tipo)}</p></div><span className="sinais"><Prioridade p={o.prioridade} />{o.status === 'cancelada' && <Etiqueta status={o.status as Status} config={config} />}</span></header>
    <Percurso o={o} config={config} />
    {recusas.map((i) => <Alerta key={i.seq}><strong>{nomeItem(i)} não foi aceito</strong><span>{i.erro}</span></Alerta>)}
    {erro && <Alerta>{erro}</Alerta>}{aviso && <p className="aviso" role="status">{aviso}</p>}
    <section className="cartao"><div className="contatos sem-linha">{mapa && <a href={mapa} target="_blank" rel="noreferrer"><MapPin size={20} /><span>{o.endereco}{o.cidade ? `, ${o.cidade}` : ''}{o.referencia && <small>{o.referencia}</small>}</span></a>}{o.cliente_telefone && <a href={`tel:${o.cliente_telefone.replace(/[^\d+]/g, '')}`}><Phone size={20} />{o.cliente_telefone}</a>}</div>
      <dl>{o.inicio_previsto && <div><dt>Previsto</dt><dd>{intervalo(o.inicio_previsto, o.fim_previsto)}</dd></div>}{o.check_in_em && <div><dt>Check-in</dt><dd>{dataFalada(o.check_in_em)}</dd></div>}{o.check_out_em && <div><dt>Check-out</dt><dd>{dataFalada(o.check_out_em)}</dd></div>}{o.descricao && <div><dt>Observações do escritório</dt><dd>{o.descricao}</dd></div>}{!trabalhando && config.campos.filter((c) => c.tipo === 'texto_longo' && o.dados[c.chave]).map((c) => <div key={c.chave}><dt>{c.rotulo}</dt><dd>{o.dados[c.chave]}</dd></div>)}</dl></section>
    {trabalhando && itens.length > 0 && <section className="cartao"><h2 className="contado">Checklist<span>{itens.filter((i) => marcas[i.chave] ?? o.checklist[i.chave]).length} de {itens.length}</span></h2><div className="checklist">{itens.map((i) => <label key={i.chave}><input type="checkbox" checked={!!(marcas[i.chave] ?? o.checklist[i.chave])} onChange={(x) => marcar(i.chave, x.target.checked)} /><span>{i.rotulo}{i.obrigatorio ? ' *' : ''}</span></label>)}</div></section>}
    {o.loja && <PecasDaLoja o={o} loja={o.loja} uso={o.loja_uso} editar={trabalhando} aoErrar={setErro} />}
    {o.loja && o.loja.receber !== null && o.status !== 'cancelada' && <Receber o={o} loja={o.loja} feitos={o.recebimentos ?? []} />}
    {comFotos && (trabalhando || o.anexos.length > 0) && <section className="cartao"><h2>Fotos</h2>
      {trabalhando && <><div className="momentos" role="group" aria-label="Momento da foto">{[['antes', 'Antes'], ['durante', 'Durante'], ['depois', 'Depois']].map(([k, n]) => <button key={k} type="button" aria-pressed={momento === k} onClick={() => setMomento(k!)}>{n}</button>)}</div>
        <div className="barra"><Botao onClick={() => camera.current?.click()} ocupado={indo === 'foto'}><Camera size={18} />Tirar foto</Botao><Botao tipo="leve" onClick={() => galeria.current?.click()} disabled={indo === 'foto'}>Escolher</Botao></div>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Câmera" onChange={(x) => { void fotos(x.target.files).then(() => { if (camera.current) camera.current.value = ''; }); }} /><input ref={galeria} type="file" accept="image/*" multiple hidden aria-label="Galeria" onChange={(x) => { void fotos(x.target.files).then(() => { if (galeria.current) galeria.current.value = ''; }); }} /></>}
      {o.anexos.length > 0 ? <div className="galeria">{o.anexos.map((a: any) => <Miniatura key={a.id} ordem={o.id} a={a} apagar={trabalhando ? () => apagar(a) : undefined} />)}</div> : <p className="sub">{config.conclusao.fotosMinimas ? `Pelo menos ${config.conclusao.fotosMinimas} para concluir.` : 'Nenhuma foto ainda.'}</p>}</section>}
    {trabalhando && dados && <section className="cartao"><h2>Preenchimento</h2><CamposOS config={config} tipo={o.tipo} dados={dados} mudar={setDados} erros={Object.fromEntries(Object.entries(validarDados(config, o.tipo, dados, 'criar', o.dados).erros).filter(([k]) => dados[k] !== undefined).map(([k, v]) => [`dados.${k}`, v]))} momento="concluir" /></section>}
    {o.status === 'concluida' && !e.fila.some((i) => i.ordemId === o.id) && <Botao tipo="leve" ocupado={indo === 'pdf'} onClick={async () => { setErro(''); setIndo('pdf'); try { await (await import('../pdf.ts')).pdfOrdem(o, config); } catch (x) { setErro((x as Error).message); } finally { setIndo(''); } }}><FileText size={16} />Enviar PDF ao {config.rotulos.cliente.toLowerCase()}</Botao>}
    {!encerrada(o.status) && <div className="acao-campo">
      {['aberta', 'agendada'].includes(o.status) && <Botao tipo="leve" ocupado={indo === 'a_caminho'} disabled={!!indo} onClick={() => agir('a_caminho')}>Estou a caminho</Botao>}
      {!trabalhando && <Botao ocupado={indo === 'check_in'} disabled={!!indo} onClick={() => agir('check_in')}>{indo === 'check_in' ? 'Buscando localização' : 'Fazer check-in'}</Botao>}
      {trabalhando && <Botao disabled={!!indo} onClick={async () => { await guardar.current(); setConcluir(true); }}>Concluir atendimento</Botao>}
    </div>}
    {concluir && <Concluir o={{ ...o, dados: dados ?? o.dados, checklist: { ...o.checklist, ...marcas } }} config={config} comFotos={comFotos} aoFechar={() => setConcluir(false)} />}
  </div>;
}
