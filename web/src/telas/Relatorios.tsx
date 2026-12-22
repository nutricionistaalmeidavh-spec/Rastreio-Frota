import { Download } from 'lucide-react';
import { api, dataHora, useDados, useGuardado } from '../api.ts';
import { baixar, montarCsv } from '../csv.ts';
import { Alerta, Botao, Carregando, Falhou, Info, useEnvio, Vazio } from '../ui.tsx';
import { mostrarValor } from './CamposOS.tsx';
import { tipoDe, type Sessao } from './Ordens.tsx';

const dia = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10);
export const duracao = (m: number | null) => { if (m === null || m === undefined) return 'Sem dados'; const t = Math.round(m); return t < 60 ? `${t} min` : `${Math.floor(t / 60)} h${t % 60 ? ` ${t % 60} min` : ''}`; };

export function Relatorios({ s }: { s: Sessao }) {
  const h = new Date(), [de, setDe] = useGuardado('de', dia(new Date(h.getFullYear(), h.getMonth(), 1))), [ate, setAte] = useGuardado('ate', dia(h)), r = s.config.rotulos;
  const fim = ate ? new Date(`${ate}T00:00:00`) : null; fim?.setDate(fim.getDate() + 1);
  const q = de && fim && de <= ate ? new URLSearchParams({ de: new Date(`${de}T00:00:00`).toISOString(), ate: fim.toISOString() }).toString() : '';
  const { dados: d, erro, carregando, recarregar } = useDados(q ? `/relatorio?${q}` : null);
  const mes = (n: number) => { setDe(dia(new Date(h.getFullYear(), h.getMonth() + n, 1))); setAte(n ? dia(new Date(h.getFullYear(), h.getMonth() + n + 1, 0)) : dia(h)); };
  const exp = useEnvio(async () => {
    const itens: any[] = []; let depois: string | null = '';
    while (depois !== null) { const p: any = await api(`/exportar/ordens?${q}&depois=${encodeURIComponent(depois)}`); itens.push(...p.itens); depois = p.proximo; }
    const campos = s.config.campos.filter((c) => c.ativo || itens.some((o) => o.dados[c.chave] !== undefined)), checks = s.config.checklist.filter((c) => c.ativo || itens.some((o) => o.checklist[c.chave] !== undefined));
    baixar(`${r.ordens.toLowerCase().replace(/\s+/g, '-')}-${de}-a-${ate}.csv`, montarCsv(['Número', r.cliente, 'Telefone', 'Endereço', 'Cidade', 'Serviço', 'Situação', 'Prioridade', 'Responsável', 'Criada', 'Início previsto', 'Fim previsto', 'Início', 'Término', 'Observações', ...campos.map((c) => c.rotulo), ...checks.map((c) => c.rotulo)],
      itens.map((o) => [o.numero, o.cliente, o.telefone, o.endereco, o.cidade, tipoDe(s.config, o.tipo), r.status[o.status as keyof typeof r.status], { normal: 'Normal', alta: 'Alta', urgente: 'Urgente' }[o.prioridade as string], o.responsavel, ...[o.criado_em, o.inicio_previsto, o.fim_previsto, o.iniciada_em, o.concluida_em].map(dataHora), o.descricao, ...campos.map((c) => (o.dados[c.chave] === undefined ? '' : typeof o.dados[c.chave] === 'number' ? o.dados[c.chave] : mostrarValor(o.dados[c.chave]))), ...checks.map((c) => (o.checklist[c.chave] ? 'Sim' : ''))])));
  });
  const g = d?.geral, max = Math.max(1, ...(d?.porTipo ?? []).map((x: any) => x.concluidas));
  return <>
    <header className="topo"><h1>Relatórios</h1><Botao tipo="leve" ocupado={exp.ocupado} disabled={!q} onClick={() => exp.submeter()}><Download size={17} />Baixar planilha</Botao></header>
    <div className="filtros periodo"><label>De<input type="date" value={de} max={ate} onChange={(e) => setDe(e.target.value)} /></label><label>Até<input type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} /></label><Botao tipo="leve" onClick={() => mes(0)}>Este mês</Botao><Botao tipo="leve" onClick={() => mes(-1)}>Mês passado</Botao></div>
    {exp.erro && <Alerta>{exp.erro.message}</Alerta>}
    {!q ? <Vazio titulo="Escolha um período" /> : erro ? <Falhou erro={erro} tentar={recarregar} /> : !d ? <Carregando /> : <div className={`resultado${carregando ? ' velha' : ''}`}>
      <div className="numeros"><div><b>{g.criadas}</b><span>Criadas</span></div><div className="s-concluida"><b>{g.concluidas}</b><span>{r.status.concluida}</span></div><div className="s-cancelada"><b>{g.canceladas}</b><span>{r.status.cancelada}</span></div><div><b className={g.minutos == null ? 'nada' : ''}>{duracao(g.minutos)}</b><span>Tempo médio</span></div></div>
      {g.comAgenda > 0 && <p className="com-info"><span><strong>{Math.round((1 - g.atrasadas / g.comAgenda) * 100)}%</strong> começaram no horário</span><Info sobre="o cálculo do horário">{g.comAgenda - g.atrasadas} de {g.comAgenda} atendimentos com hora marcada. Até 15 minutos depois ainda conta como no horário.</Info></p>}
      {g.concluidas === 0 ? <Vazio titulo="Nada concluído neste período" /> : <div className="colunas">
        <section className="cartao inteira"><h2>Por responsável</h2><div className="rola"><table className="tabela"><thead><tr><th>Nome</th><th>Concluídas</th><th>Tempo médio</th><th>Fora do horário</th></tr></thead><tbody>{d.porResponsavel.map((x: any, i: number) => <tr key={i}><th scope="row">{x.nome}</th><td>{x.concluidas}</td><td>{duracao(x.minutos)}</td><td>{x.atrasadas}</td></tr>)}</tbody></table></div></section>
        <section className="cartao"><h2>Por serviço</h2><ul className="barras">{d.porTipo.map((x: any) => <li key={x.tipo}><span>{tipoDe(s.config, x.tipo)}</span><b>{x.concluidas}</b><i style={{ width: `${(x.concluidas / max) * 100}%` }} /></li>)}</ul></section>
        <section className="cartao"><h2>{r.clientes} mais atendidos</h2><ol className="rank">{d.porCliente.map((x: any, i: number) => <li key={i}><span>{x.nome}</span><b>{x.concluidas}</b></li>)}</ol></section></div>}
    </div>}
  </>;
}
