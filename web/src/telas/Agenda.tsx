import { Fragment, useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { hora, navegar, useDados, useGuardado } from '../api.ts';
import { Alerta, Botao, Carregando, Falhou, Vazio } from '../ui.tsx';
import { atrasada, Linha, responsavel, Sinais, tipoDe, type Sessao } from './Ordens.tsx';

const inicioSemana = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const somar = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function Agenda({ s }: { s: Sessao }) {
  const hoje = new Date(), [semanaMs, guardarSemana] = useGuardado('semana', +inicioSemana(hoje)), semana = useMemo(() => new Date(semanaMs), [semanaMs]), setSemana = (d: Date) => guardarSemana(+d), [dia, setDia] = useGuardado('dia', (hoje.getDay() + 6) % 7);
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => somar(semana, i)), [semana]);
  const { dados, erro, recarregar } = useDados(`/agenda?de=${dias[0]!.toISOString()}&ate=${somar(semana, 7).toISOString()}`);
  const { dados: resp } = useDados(s.usuario.perfil === 'admin' ? '/responsaveis' : null);
  const noDia = (o: any, d: Date) => o.inicio_previsto < somar(d, 1).toISOString() && o.fim_previsto > d.toISOString();
  const linhas = useMemo(() => {
    const m = new Map<string, { nome: string; itens: any[] }>();
    for (const p of resp?.pessoas ?? []) if (p.perfil === 'tecnico') m.set(p.id, { nome: p.nome, itens: [] });
    for (const e of resp?.equipes ?? []) m.set(e.id, { nome: e.nome, itens: [] });
    for (const o of dados?.marcadas ?? []) { const k = o.tecnico_id ?? o.equipe_id ?? '-'; if (!m.has(k)) m.set(k, { nome: responsavel(o), itens: [] }); m.get(k)!.itens.push(o); }
    return [...m];
  }, [dados, resp]);
  const Cartao = ({ o, dono }: { o: any; dono?: boolean }) => <button className={`evento s-${o.status}`} onClick={() => navegar(`/ordens/${o.id}`)}><b className={atrasada(o) ? 'erro' : ''}>{hora(o.inicio_previsto)}{dono && <i>{hora(o.fim_previsto)}</i>}{atrasada(o) && <em>Atrasada</em>}</b><span>{o.cliente}</span><small>{tipoDe(s.config, o.tipo)}{dono ? `, ${responsavel(o)}` : ''}</small><Sinais o={o} config={s.config} /></button>;
  // A tela nova entra pelo lado para onde a pessoa andou.
  const posicao = semanaMs / 864e5 + dia, antes = useRef(posicao), lado = useRef(''); if (posicao !== antes.current) { lado.current = posicao > antes.current ? ' avanca' : ' recua'; antes.current = posicao; }
  const agora = new Date().toISOString(), ehHoje = dias[dia]!.toDateString() === hoje.toDateString();
  const doDia = (dados?.marcadas ?? []).filter((o: any) => noDia(o, dias[dia]!)), linhaAgora = ehHoje ? doDia.findIndex((o: any) => o.inicio_previsto > agora) : -1, marcaAgora = <p className="agora"><b>{hora(agora)}</b><span>Agora</span></p>;
  return (
    <>
      <header className="topo"><div><h1>Agenda</h1><p className="sub">{dias[0]!.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })} a {dias[6]!.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
        <div className="barra sem"><Botao tipo="leve" aria-label="Semana anterior" onClick={() => setSemana(somar(semana, -7))}><ChevronLeft size={18} /></Botao><Botao tipo="leve" onClick={() => { setSemana(inicioSemana(new Date())); setDia((new Date().getDay() + 6) % 7); }}>Hoje</Botao><Botao tipo="leve" aria-label="Próxima semana" onClick={() => setSemana(somar(semana, 7))}><ChevronRight size={18} /></Botao></div></header>
      {erro ? <Falhou erro={erro} tentar={recarregar} /> : !dados || (s.usuario.perfil === 'admin' && !resp) ? <Carregando /> : <div>{dados.cortada && <Alerta>Esta semana tem mais de {dados.marcadas.length} atendimentos e nem todos cabem aqui. Use a busca em {s.config.rotulos.ordens}.</Alerta>}
        <div className="so-celular">
          <div className="dias" role="group" aria-label="Dia"><span className="escolha" aria-hidden style={{ transform: `translateX(calc(${dia} * (100% + 4px)))` }} />{dias.map((d, i) => <button key={i} aria-pressed={i === dia} onClick={() => setDia(i)}><small>{d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</small><b>{d.getDate()}</b><i className={dados.marcadas.some((o: any) => noDia(o, d)) ? 'tem' : ''} /></button>)}</div>
          {doDia.length ? <div key={posicao} className={`trilho${lado.current}`}>{doDia.map((o: any, i: number) => <Fragment key={o.id}>{i === linhaAgora && marcaAgora}<Cartao o={o} dono /></Fragment>)}{ehHoje && linhaAgora < 0 && marcaAgora}</div> : <Vazio titulo="Nada marcado neste dia" />}
        </div>
        <div className="so-computador semana"><table key={semanaMs} className={lado.current.trim()}><thead><tr><th scope="col">Responsável</th>{dias.map((d) => <th scope="col" key={+d} className={d.toDateString() === hoje.toDateString() ? 'hoje' : ''}>{d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric' }).replace('.', '')}</th>)}</tr></thead>
          <tbody>{linhas.length ? linhas.map(([k, l]) => <tr key={k}><th scope="row">{l.nome}</th>{dias.map((d) => <td key={+d} className={d.toDateString() === hoje.toDateString() ? 'hoje' : ''}>{l.itens.filter((o) => noDia(o, d)).map((o) => <Cartao key={o.id} o={o} />)}</td>)}</tr>) : <tr><td colSpan={8}><Vazio titulo="Nada marcado nesta semana" /></td></tr>}</tbody></table></div>
        {dados.semData.length > 0 && <section><h2>Esperando data</h2><div className="lista">{dados.semData.map((o: any) => <Linha key={o.id} o={o} config={s.config} />)}</div>{dados.maisSemData && <button className="link" onClick={() => navegar('/ordens', { situacao: 'aberta' })}>Ver todas sem data</button>}</section>}
      </div>}
    </>
  );
}
