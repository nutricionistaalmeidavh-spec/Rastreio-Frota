import { useState } from 'react';
import type { Config } from '../../../core/config.ts';
import { api, useVigia } from '../api.ts';
import { Alerta, Botao, Campo, feito, Info, useEnvio } from '../ui.tsx';
import type { Sessao } from './Ordens.tsx';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** A única parte da configuração que fica com o cliente: quando a equipe é acompanhada. */
export function Expediente({ s, mudou }: { s: Sessao; mudou: (c: Config, revisao: number) => void }) {
  const { dias, inicio, fim } = s.config.rastreio, [f, setF] = useState({ dias, inicio, fim });
  const alterado = JSON.stringify(f) !== JSON.stringify({ dias, inicio, fim }); useVigia(alterado);
  const { ocupado, erro, submeter } = useEnvio(async () => { const r = await api('/expediente', 'PUT', { ...f, revisao: s.revisaoConfig }); mudou(r.config, r.revisaoConfig); feito('Expediente salvo'); });
  return <form className="personalizar" onSubmit={submeter}>
    <header className="topo"><h1>Expediente</h1></header>
    <section className="cartao"><h2 className="com-info">Quando a equipe é acompanhada<Info sobre="o expediente">Fora destes dias e horários nenhuma posição é gravada, salvo hora extra que a própria pessoa iniciar.</Info></h2>
      <div className="dias-semana" role="group" aria-label="Dias de expediente">{DIAS.map((n, d) => <label key={n}><input type="checkbox" checked={f.dias.includes(d)} onChange={(e) => setF({ ...f, dias: e.target.checked ? [...f.dias, d].sort() : f.dias.filter((x) => x !== d) })} /><span>{n}</span></label>)}</div>
      <div className="grade lado-a-lado"><Campo rotulo="Início do expediente" erro={erro?.campos.inicio}>{(p) => <input {...p} type="time" required value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} />}</Campo><Campo rotulo="Fim do expediente" erro={erro?.campos.fim}>{(p) => <input {...p} type="time" required value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} />}</Campo></div>
      {f.dias.length === 0 && <p className="aviso">Sem nenhum dia marcado, a equipe só aparece no mapa em hora extra.</p>}</section>
    {erro && <Alerta>{erro.message}</Alerta>}
    {alterado && <div className="salvar"><span role="status">Há mudanças para salvar</span><Botao tipo="leve" onClick={() => setF({ dias, inicio, fim })}>Desfazer</Botao><Botao type="submit" ocupado={ocupado}>Salvar</Botao></div>}
  </form>;
}
