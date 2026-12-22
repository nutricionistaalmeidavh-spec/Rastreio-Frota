import type { Campo as Def, Config } from '../../../core/config.ts';
import { camposDoTipo } from '../../../core/config.ts';
import type { Dados } from '../../../core/ordens.ts';
import { Campo } from '../ui.tsx';

/** Desenha os campos da ordem a partir da configuração. */
export function CamposOS({ config, tipo, dados, mudar, erros, momento }: { config: Config; tipo: string; dados: Dados; mudar: (d: Dados) => void; erros: Record<string, string>; momento: 'criar' | 'concluir' }) {
  const grupos = new Map<string, Def[]>();
  for (const c of camposDoTipo(config, tipo)) grupos.set(c.grupo, [...(grupos.get(c.grupo) ?? []), c]);
  const set = (c: Def, v: Dados[string] | undefined) => { const n = { ...dados }; if (v === undefined || v === '') delete n[c.chave]; else n[c.chave] = v; mudar(n); };
  return [...grupos].map(([g, campos]) => (
    <fieldset key={g}><legend>{g}</legend><div className="grade">
      {campos.map((c) => {
        const v = dados[c.chave], exige = c.obrigatorio === 'criar' || (c.obrigatorio === 'concluir' && momento === 'concluir');
        return (
          <Campo key={c.chave} rotulo={c.rotulo + (exige ? ' *' : '')} erro={erros[`dados.${c.chave}`]} inteiro={c.tipo === 'texto_longo' || c.tipo === 'multipla'}
            dica={c.obrigatorio === 'concluir' && momento === 'criar' ? 'Será pedido na conclusão.' : undefined}>
            {(p) => {
              if (c.tipo === 'texto_longo') return <textarea {...p} rows={3} value={(v as string) ?? ''} onChange={(e) => set(c, e.target.value)} />;
              if (c.tipo === 'numero') return <input {...p} type="number" step="any" inputMode="decimal" value={(v as number) ?? ''} onChange={(e) => set(c, e.target.value === '' ? undefined : e.target.valueAsNumber)} />;
              if (c.tipo === 'data') return <input {...p} type="date" value={(v as string) ?? ''} onChange={(e) => set(c, e.target.value)} />;
              if (c.tipo === 'sim_nao') return <select {...p} value={v === undefined ? '' : v ? 's' : 'n'} onChange={(e) => set(c, e.target.value === '' ? undefined : e.target.value === 's')}><option value="">Não informado</option><option value="s">Sim</option><option value="n">Não</option></select>;
              if (c.tipo === 'selecao') return <select {...p} value={(v as string) ?? ''} onChange={(e) => set(c, e.target.value)}><option value="">Escolha</option>{[...new Set([...c.opcoes, ...(v ? [v as string] : [])])].map((o) => <option key={o}>{o}</option>)}</select>;
              if (c.tipo === 'multipla') { const l = (v as string[]) ?? []; return <div {...p} role="group" aria-label={c.rotulo} className="marcas">{c.opcoes.map((o) => <label key={o}><input type="checkbox" checked={l.includes(o)} onChange={(e) => { const n = e.target.checked ? [...l, o] : l.filter((x) => x !== o); set(c, n.length ? n : undefined); }} />{o}</label>)}</div>; }
              return <input {...p} maxLength={200} value={(v as string) ?? ''} onChange={(e) => set(c, e.target.value)} />;
            }}
          </Campo>
        );
      })}
    </div></fieldset>
  ));
}

export const mostrarValor = (v: Dados[string]) => typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : Array.isArray(v) ? v.join(', ') : typeof v === 'number' ? v.toLocaleString('pt-BR') : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : v;
