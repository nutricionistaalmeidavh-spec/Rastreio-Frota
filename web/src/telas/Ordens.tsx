import { useState } from 'react';
import { ArrowLeft, Ban, Ellipsis, FileText, MapPin, Pencil, Phone, Plus, RotateCcw, Search, Tag } from 'lucide-react';
import type { Config, Status } from '../../../core/config.ts';
import { encerrada, type Dados } from '../../../core/ordens.ts';
import { api, dataFalada, hora, intervalo, quandoFoi, ErroApi, navegar, paraCampo, useAtraso, useDados, useGuardado, voltarPara } from '../api.ts';
import { Alerta, Botao, Campo, Carregando, Dialogo, Etiqueta, Falhou, feito, Paginas, Percurso, Prioridade, useEnvio, Vazio } from '../ui.tsx';
import { CamposOS, mostrarValor } from './CamposOS.tsx';
import { FormCliente } from './Clientes.tsx';
import { Miniatura } from '../campo/Campo.tsx';

export type Sessao = { usuario: { id: string; nome: string; email: string; perfil: 'admin' | 'tecnico'; ve_dinheiro?: number; aprova?: number }; loja?: boolean; config: Config; revisaoConfig: number };
export const tipoDe = (c: Config, chave: string) => c.tiposServico.find((t) => t.chave === chave)?.rotulo ?? chave;
/** OS que veio do PDV mostra o número da loja, para todo mundo falar do mesmo. */
export const numeroDe = (o: any) => o.loja_numero ? `${o.loja_numero} da loja` : `#${o.numero}`;
export const responsavel = (o: any) => o.tecnico ?? o.equipe ?? 'Sem responsável';
/** Quem já está atendendo não está mais atrasado. */
export const atrasada = (o: any) => ['aberta', 'agendada', 'em_deslocamento'].includes(o.status) && o.fim_previsto && o.fim_previsto < new Date().toISOString();

export const quando = (o: any) => !o.inicio_previsto ? 'Sem data' : atrasada(o) ? `Atrasada, ${quandoFoi(o.inicio_previsto)}` : dataFalada(o.inicio_previsto);

/** Só o que foge do normal: "agendada" e "aberta" já se leem pela data, e o atraso vai escrito junto da hora. */
export const Sinais = ({ o, config, children }: { o: any; config: Config; children?: React.ReactNode }) => <span className="sinais"><Prioridade p={o.prioridade} />{!['aberta', 'agendada'].includes(o.status) && <Etiqueta status={o.status} config={config} />}{children}</span>;

/** `porHora`: na lista do dia, a hora toma o lugar do número. */
export function Linha({ o, config, porHora }: { o: any; config: Config; porHora?: boolean }) {
  return (
    <a className={`linha${porHora ? ' por-hora' : ''}`} href={`/ordens/${o.id}`} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); navegar(`/ordens/${o.id}`); }}>
      {porHora ? <span className={`hora${atrasada(o) ? ' erro' : ''}`}>{hora(o.inicio_previsto)}{atrasada(o) && <small className="erro">Atrasada</small>}</span> : <span className="num">{o.loja_numero ? <>{o.loja_numero}<small>Loja</small></> : `#${o.numero}`}</span>}
      <span className="quem"><strong>{o.cliente}</strong><small>{tipoDe(config, o.tipo)}{o.endereco ? `, ${o.endereco}` : ''}</small></span>
      <span className="resp"><span>{responsavel(o)}</span>{!porHora && <small className={atrasada(o) ? 'erro' : ''}>{quando(o)}</small>}</span>
      <Sinais o={o} config={config} />
    </a>
  );
}

export function Ordens({ s }: { s: Sessao }) {
  const [busca, setBusca] = useGuardado('busca', ''), [status, setStatus] = useGuardado('situacao', 'abertas'), [trilha, setTrilha] = useGuardado<string[]>('trilha', []), [nova, setNova] = useState(false);
  const q = useAtraso(busca), r = s.config.rotulos;
  const { dados, erro, carregando, recarregar } = useDados(`/ordens?${new URLSearchParams({ busca: q, status, depois: trilha.at(-1) ?? '' })}`);
  return (
    <>
      <header className="topo"><h1>{r.ordens}</h1>{s.usuario.perfil === 'admin' && <Botao onClick={() => setNova(true)}><Plus size={18} />Criar {r.ordem}</Botao>}</header>
      <div className="filtros">
        <label className="busca"><Search size={18} aria-hidden /><input type="search" aria-label="Buscar" placeholder="Número, cliente ou endereço" value={busca} onChange={(e) => { setBusca(e.target.value); setTrilha([]); }} /></label>
        <select aria-label="Situação" value={status} onChange={(e) => { setStatus(e.target.value); setTrilha([]); }}>
          <option value="abertas">Em andamento</option><option value="atrasadas">Atrasadas</option><option value="">Todas</option>{Object.entries(r.status).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {erro ? <Falhou erro={erro} tentar={recarregar} /> : !dados ? <Carregando /> : dados.itens.length === 0
        ? <Vazio titulo={q || status !== 'abertas' ? 'Nada encontrado com esse filtro' : 'Nenhum atendimento em andamento'} texto={s.usuario.perfil === 'admin' && !q ? `Crie uma ${r.ordem} para começar.` : undefined} />
        : <div className={`lista${carregando ? ' velha' : ''}`}>{dados.itens.map((o: any) => <Linha key={o.id} o={o} config={s.config} />)}</div>}
      {dados && <Paginas trilha={trilha} proximo={dados.proximo} ir={setTrilha} />}
      {nova && <FormOrdem s={s} aoFechar={() => setNova(false)} pronto={(id) => { feito(`${r.ordem} criada`); navegar(`/ordens/${id}`); }} />}
    </>
  );
}

function EscolherCliente({ valor, nome, mudar, erro, rotulo }: { valor: string; nome: string; mudar: (id: string, nome: string) => void; erro?: string; rotulo: string }) {
  const [busca, setBusca] = useState(''), [novo, setNovo] = useState(false), q = useAtraso(busca, 250);
  const { dados } = useDados(valor ? null : `/clientes?tamanho=6&busca=${encodeURIComponent(q)}`);
  if (valor) return <Campo rotulo={`${rotulo} *`} erro={erro} inteiro>{(p) => <div className="escolhido"><strong>{nome}</strong><button type="button" id={p.id} className="link" onClick={() => mudar('', '')}>Trocar</button></div>}</Campo>;
  return (
    <div className="inteiro">
      <Campo rotulo={`${rotulo} *`} erro={erro}>{(p) => <input {...p} type="search" autoComplete="off" placeholder="Digite o nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />}</Campo>
      <div className="sugestoes">{dados?.itens.map((c: any) => <button type="button" key={c.id} onClick={() => mudar(c.id, c.nome)}>{c.nome}<small>{c.telefone}</small></button>)}
        <button type="button" className="novo" onClick={() => setNovo(true)}><Plus size={16} />Cadastrar {busca ? `"${busca}"` : 'novo'}</button></div>
      {novo && <FormCliente rotulo={rotulo} nomeInicial={busca} aoFechar={() => setNovo(false)} pronto={(id, n) => { setNovo(false); mudar(id, n); }} />}
    </div>
  );
}

export function FormOrdem({ s, ordem: o, aoFechar, pronto }: { s: Sessao; ordem?: any; aoFechar: () => void; pronto: (id: string) => void }) {
  const { config } = s, tipos = config.tiposServico.filter((t) => t.ativo || t.chave === o?.tipo);
  const [id] = useState(() => o?.id ?? crypto.randomUUID());
  const minutos = (t: string) => config.tiposServico.find((x) => x.chave === t)?.duracaoMin ?? 60;
  const [f, setF] = useState({
    cliente: o?.cliente_id ?? '', nome: o?.cliente ?? '', local: o?.local_id ?? '', tipo: o?.tipo ?? tipos[0]!.chave, prioridade: o?.prioridade ?? 'normal', descricao: o?.descricao ?? '',
    resp: o?.tecnico_id ? `t:${o.tecnico_id}` : o?.equipe_id ? `e:${o.equipe_id}` : '', inicio: paraCampo(o?.inicio_previsto),
    duracao: o?.inicio_previsto ? Math.round((Date.parse(o.fim_previsto) - Date.parse(o.inicio_previsto)) / 60e3) : minutos(o?.tipo ?? tipos[0]!.chave),
  });
  const [dados, setDados] = useState<Dados>(o?.dados ?? {});
  const { dados: resp } = useDados('/responsaveis'), { dados: cli } = useDados(f.cliente ? `/clientes/${f.cliente}` : null);
  const m = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const enviar = async (aceitar: boolean) => {
    if (!f.cliente) throw new ErroApi(400, { erro: 'Confira os campos destacados.', campos: { cliente_id: 'Escolha na lista ou cadastre.' } });
    const ini = f.inicio ? new Date(f.inicio) : null;
    if (ini && !(f.duracao > 0)) throw new ErroApi(400, { erro: 'Informe a duração.', campos: { fim_previsto: 'Informe os minutos.' } });
    const visiveis = new Set(config.campos.filter((c) => c.ativo && (!c.tipos.length || c.tipos.includes(f.tipo))).map((c) => c.chave));
    await api(o ? `/ordens/${id}` : '/ordens', o ? 'PUT' : 'POST', {
      id, revisao: o?.revisao, cliente_id: f.cliente, local_id: f.local || null, tipo: f.tipo, prioridade: f.prioridade, descricao: f.descricao,
      dados: Object.fromEntries(Object.entries(dados).filter(([k]) => visiveis.has(k))),
      tecnico_id: f.resp.startsWith('t:') ? f.resp.slice(2) : null, equipe_id: f.resp.startsWith('e:') ? f.resp.slice(2) : null,
      inicio_previsto: ini?.toISOString() ?? null, fim_previsto: ini ? new Date(ini.getTime() + Number(f.duracao) * 60e3).toISOString() : null, aceitar_conflito: aceitar,
    });
    pronto(id);
  };
  const { ocupado, erro, submeter } = useEnvio(() => enviar(false)), forcar = useEnvio(() => enviar(true));
  const e = forcar.erro ?? erro, r = config.rotulos;
  return (
    <Dialogo titulo={o ? `Editar ${r.ordem} #${o.numero}` : `Criar ${r.ordem}`} aoFechar={aoFechar} largo>
      <form className="form" onSubmit={submeter}>
        <div className="grade">
          <EscolherCliente rotulo={r.cliente} valor={f.cliente} nome={f.nome} erro={e?.campos.cliente_id} mudar={(c, n) => setF({ ...f, cliente: c, nome: n, local: '' })} />
          {f.cliente && <Campo rotulo="Local" erro={e?.campos.local_id} inteiro dica={cli?.locais.length === 0 ? 'Este cadastro ainda não tem endereço.' : undefined}>{(p) => <select {...p} value={f.local} onChange={m('local')}><option value="">Sem local definido</option>{cli?.locais.map((l: any) => <option key={l.id} value={l.id}>{l.apelido}: {l.endereco}</option>)}</select>}</Campo>}
          <Campo rotulo="Tipo de serviço *" erro={e?.campos.tipo}>{(p) => <select {...p} value={f.tipo} onChange={(x) => setF({ ...f, tipo: x.target.value, duracao: f.duracao === minutos(f.tipo) ? minutos(x.target.value) : f.duracao })}>{tipos.map((t) => <option key={t.chave} value={t.chave}>{t.rotulo}</option>)}</select>}</Campo>
          <Campo rotulo="Prioridade">{(p) => <select {...p} value={f.prioridade} onChange={m('prioridade')}><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select>}</Campo>
          <Campo rotulo="Observações" inteiro>{(p) => <textarea {...p} rows={2} maxLength={2000} value={f.descricao} onChange={m('descricao')} />}</Campo>
        </div>
        <fieldset><legend>Agenda</legend><div className="grade">
          <Campo rotulo="Responsável" erro={e?.campos.responsavel} inteiro>{(p) => <select {...p} value={f.resp} onChange={m('resp')}><option value="">Definir depois</option>
            {o && f.resp && resp && ![...resp.pessoas, ...resp.equipes].some((x: any) => f.resp.endsWith(x.id)) && <option value={f.resp}>{responsavel(o)} (inativo)</option>}
            {!!resp?.pessoas.length && <optgroup label={r.tecnicos}>{resp.pessoas.map((x: any) => <option key={x.id} value={`t:${x.id}`}>{x.nome}</option>)}</optgroup>}{!!resp?.equipes.length && <optgroup label="Equipes">{resp.equipes.map((x: any) => <option key={x.id} value={`e:${x.id}`}>{x.nome}</option>)}</optgroup>}</select>}</Campo>
          <Campo rotulo="Início" erro={e?.campos.inicio_previsto}>{(p) => <input {...p} type="datetime-local" value={f.inicio} onChange={m('inicio')} />}</Campo>
          <Campo rotulo="Duração prevista (minutos)" erro={e?.campos.fim_previsto}>{(p) => <input {...p} type="number" min={15} step={15} value={f.duracao || ''} onChange={(x) => setF({ ...f, duracao: Number(x.target.value) })} />}</Campo>
        </div></fieldset>
        <CamposOS config={config} tipo={f.tipo} dados={dados} mudar={setDados} erros={e?.campos ?? {}} momento="criar" />
        {e?.codigo === 'CONFLITO' ? <Alerta><strong>{e.message}</strong><ul>{e.conflitos?.map((x) => <li key={x.id}>{numeroDe(x)} {x.cliente}, {quandoFoi(x.inicio_previsto)} ({responsavel(x)})</li>)}</ul><Botao tipo="leve" ocupado={forcar.ocupado} onClick={() => forcar.submeter()}>Salvar mesmo assim</Botao></Alerta> : e && <Alerta>{e.message}</Alerta>}
        <div className="acoes fixas"><Botao tipo="leve" onClick={aoFechar}>Cancelar</Botao><Botao type="submit" ocupado={ocupado}>{o ? 'Salvar alterações' : `Criar ${r.ordem}`}</Botao></div>
      </form>
    </Dialogo>
  );
}

const ACAO: Partial<Record<Status, string>> = { concluida: 'Concluir', cancelada: 'Cancelar', aberta: 'Reabrir' };
const FEITO: Record<string, string> = { criada: 'Criada', alterada: 'Dados alterados', reagendada: 'Agenda alterada', loja: 'Loja', receber: 'Recebimento informado', a_caminho: 'A caminho', check_in: 'Check-in', salvar: 'Preenchimento', check_out: 'Check-out' };

function MudarStatus({ s, o, para, aoFechar, pronto }: { s: Sessao; o: any; para: Status; aoFechar: () => void; pronto: () => void }) {
  const [obs, setObs] = useState(''), [dados, setDados] = useState<Dados>(o.dados), concluir = para === 'concluida';
  const { ocupado, erro, submeter } = useEnvio(async () => { await api(`/ordens/${o.id}/status`, 'POST', { para, revisao: o.revisao, observacao: obs, dados: concluir ? dados : undefined }); pronto(); });
  return (
    <Dialogo titulo={`${concluir ? 'Concluir' : para === 'cancelada' ? 'Cancelar' : 'Reabrir'} ${s.config.rotulos.ordem} ${numeroDe(o)}`} aoFechar={aoFechar} largo={concluir}>
      <form className="form" onSubmit={submeter}>
        {para === 'cancelada' && <p>O histórico continua salvo e o administrador pode reabrir depois.</p>}
        {concluir && <CamposOS config={s.config} tipo={o.tipo} dados={dados} mudar={setDados} erros={erro?.campos ?? {}} momento="concluir" />}
        <Campo rotulo="Observação" inteiro>{(p) => <textarea {...p} rows={2} maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} />}</Campo>
        {erro && <Alerta>{erro.message}</Alerta>}
        <div className="acoes fixas"><Botao tipo="leve" onClick={aoFechar}>Voltar</Botao><Botao type="submit" tipo={para === 'cancelada' ? 'perigo' : 'principal'} ocupado={ocupado}>{concluir ? 'Concluir' : para === 'cancelada' ? 'Confirmar cancelamento' : 'Reabrir'}</Botao></div>
      </form>
    </Dialogo>
  );
}

export function DetalheOrdem({ s, id }: { s: Sessao; id: string }) {
  const { dados: o, erro, recarregar } = useDados(`/ordens/${id}`), [editar, setEditar] = useState(false), [mudar, setMudar] = useState<Status | null>(null), [mais, setMais] = useState(false), r = s.config.rotulos;
  const rapido = useEnvio(async () => {});
  const [indo, setIndo] = useState<Status | null>(null), pdf = useEnvio(async () => { await (await import('../pdf.ts')).pdfOrdem(o, s.config); });
  const ir = async (para: Status) => {
    if (['concluida', 'cancelada', 'aberta'].includes(para) || o.status === 'concluida') return setMudar(para);
    if (indo) return; setIndo(para); rapido.setErro(null);
    try { await api(`/ordens/${id}/status`, 'POST', { para, revisao: o.revisao }); await recarregar(); feito(r.status[para]); } catch (e) { rapido.setErro(e as ErroApi); } finally { setIndo(null); }
  };
  if (erro && !o) return <Falhou erro={erro} tentar={recarregar} />;
  if (!o) return <Carregando />;
  const respostas = s.config.campos.filter((c) => o.dados[c.chave] !== undefined);
  const mapa = o.endereco && `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([o.endereco, o.cidade].filter(Boolean).join(', '))}`;
  const itens = s.config.checklist.filter((c) => o.checklist[c.chave] !== undefined || (c.ativo && o.check_in_em && (!c.tipos.length || c.tipos.includes(o.tipo))));
  const ponto = (em: string, k: 'check_in' | 'check_out') => em && <>{dataFalada(em)}<br />{o[`${k}_lat`] != null ? <a className="link" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${o[`${k}_lat`]},${o[`${k}_lng`]}`}>Ver no mapa{o[`${k}_precisao`] ? ` (precisão de ${o[`${k}_precisao`]} m)` : ''}</a> : <small>Sem localização</small>}</>;
  const adm = s.usuario.perfil === 'admin', passos: Status[] = o.proximos.filter((p: Status) => p !== 'cancelada');
  const nomeAcao = (p: Status) => encerrada(o.status) ? 'Reabrir' : ACAO[p] ?? `Marcar como ${r.status[p].toLowerCase()}`;
  const botaoPdf = <Botao ocupado={pdf.ocupado} onClick={() => pdf.submeter()}><FileText size={16} />Gerar PDF</Botao>;
  const dado = (t: string, v: any) => v ? <div><dt>{t}</dt><dd>{v}</dd></div> : null;
  return (
    <>
      <button className="link voltar" onClick={() => voltarPara('/ordens')}><ArrowLeft size={17} />{r.ordens}</button>
      <header className="topo"><div><h1>{o.cliente}</h1><p className="sub">{r.ordem} {numeroDe(o)}, {tipoDe(s.config, o.tipo)}</p></div><span className="sinais"><Prioridade p={o.prioridade} />{o.status === 'cancelada' && <Etiqueta status="cancelada" config={s.config} />}</span></header>
      <Percurso o={o} config={s.config} />
      {erro && <Alerta>{erro}</Alerta>}{pdf.erro && <Alerta>{pdf.erro.message}</Alerta>}{rapido.erro && <Alerta>{rapido.erro.message}</Alerta>}
      <div className="barra acoes-os">
        {encerrada(o.status) ? botaoPdf : passos.at(-1) && <Botao ocupado={indo === passos.at(-1)} onClick={() => ir(passos.at(-1)!)}>{nomeAcao(passos.at(-1)!)}</Botao>}
        {adm && !o.loja_os && !encerrada(o.status) && <Botao tipo="leve" onClick={() => setEditar(true)}><Pencil size={16} />Editar</Botao>}
        <Botao tipo="leve" className="so-icone" aria-label="Mais ações" onClick={() => setMais(true)}><Ellipsis size={20} aria-hidden /></Botao>
      </div>
      {mais && <Dialogo titulo={`${r.ordem} ${numeroDe(o)}`} aoFechar={() => setMais(false)}><div className="form"><div className="mais-lista">
        {(encerrada(o.status) ? passos : passos.slice(0, -1)).map((p) => <button key={p} onClick={() => { setMais(false); void ir(p); }}>{p === 'aberta' || encerrada(o.status) ? <RotateCcw size={20} aria-hidden /> : <Tag size={20} aria-hidden />}{nomeAcao(p)}</button>)}
        {!encerrada(o.status) && <button onClick={() => { setMais(false); void pdf.submeter(); }}><FileText size={20} aria-hidden />Gerar PDF</button>}
        {o.proximos.includes('cancelada') && <button className="perigosa" onClick={() => { setMais(false); void ir('cancelada'); }}><Ban size={20} aria-hidden />Cancelar {r.ordem}</button>}
      </div></div></Dialogo>}
      {o.loja_os && adm && <p className="sub">Veio do PDV. Cliente, peças e cancelamento são da loja{s.loja && !encerrada(o.status) ? <>; para mudar técnico ou horário, <button className="link" onClick={() => navegar('/loja')}>agende pela tela Loja</button></> : ''}.</p>}
      <div className="colunas fluxo">
        <section className="cartao"><h2>Atendimento</h2><dl>
          {dado('Responsável', responsavel(o))}{dado('Previsto', o.inicio_previsto ? intervalo(o.inicio_previsto, o.fim_previsto) : 'Sem data')}
          {o.check_in_em ? dado('Check-in', ponto(o.check_in_em, 'check_in')) : dado('Iniciado', dataFalada(o.iniciada_em))}{o.check_out_em ? dado('Check-out', ponto(o.check_out_em, 'check_out')) : dado('Concluído', dataFalada(o.concluida_em))}{dado('Observações', o.descricao)}
        </dl>
          {(mapa || o.cliente_telefone) && <div className="contatos">{mapa && <a href={mapa} target="_blank" rel="noreferrer"><MapPin size={18} /><span>{o.endereco}{o.cidade ? `, ${o.cidade}` : ''}{o.referencia && <small>{o.referencia}</small>}</span></a>}{o.cliente_telefone && <a href={`tel:${o.cliente_telefone.replace(/[^\d+]/g, '')}`}><Phone size={18} />{o.cliente_telefone}</a>}</div>}
        </section>
        <section className="cartao"><h2>Detalhes do serviço</h2>{respostas.length ? <dl>{respostas.map((c) => <div key={c.chave}><dt>{c.rotulo}</dt><dd>{mostrarValor(o.dados[c.chave])}</dd></div>)}</dl> : <p className="sub">Nada preenchido ainda.</p>}</section>
        {o.loja && (o.loja.pecas.length > 0 || o.loja_uso?.extras.length > 0) && <section className="cartao"><h2>Peças da loja</h2><ul className="pecas">{o.loja.pecas.map((p: any) => <li key={p.sku}><span><strong>{p.nome}</strong><small>Levou {p.levadas / 1000} de {p.qtd / 1000}</small></span>{o.loja_uso && p.levadas > 0 && <b>{(o.loja_uso.usadas[p.sku] ?? p.levadas) / 1000} usadas</b>}</li>)}{o.loja_uso?.extras.map((x: any) => <li key={x.id}><span><strong>{x.nome}</strong><small>Usada além da OS</small></span><b>{x.qtd / 1000}</b></li>)}</ul></section>}
        {itens.length > 0 && <section className="cartao"><h2>Checklist</h2><ul className="feitos">{itens.map((c) => <li key={c.chave} className={o.checklist[c.chave] ? 'sim' : ''}><span aria-hidden>{o.checklist[c.chave] ? '✓' : '–'}</span>{c.rotulo}<span className="so-leitor">{o.checklist[c.chave] ? ': feito' : ': não marcado'}</span></li>)}</ul></section>}
        {o.anexos.length > 0 && <section className="cartao"><h2>Fotos e assinatura</h2><div className="galeria">{o.anexos.map((a: any) => <Miniatura key={a.id} ordem={o.id} a={a} />)}</div></section>}
        <section className="cartao"><h2>Histórico</h2><ol className="historico">{o.historico.map((h: any, i: number) => <li key={i}><strong>{h.tipo === 'status' ? r.status[h.para as Status] : FEITO[h.tipo]}</strong><small>{h.quem}, {quandoFoi(h.em)}{h.recebido_em && Date.parse(h.recebido_em) - Date.parse(h.em) > 300_000 ? ` (chegou ${quandoFoi(h.recebido_em)})` : ''}</small>{h.observacao && <p>{h.observacao}</p>}</li>)}</ol></section>
      </div>
      {editar && <FormOrdem s={s} ordem={o} aoFechar={() => setEditar(false)} pronto={() => { setEditar(false); void recarregar(); feito('Alterações salvas'); }} />}
      {mudar && <MudarStatus s={s} o={o} para={mudar} aoFechar={() => setMudar(null)} pronto={() => { setMudar(null); void recarregar(); feito(mudar === 'concluida' ? r.status.concluida : mudar === 'cancelada' ? r.status.cancelada : 'Reaberta'); }} />}
    </>
  );
}
