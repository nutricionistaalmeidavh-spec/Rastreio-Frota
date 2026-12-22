import { useState } from 'react';
import { Pencil, Plus, Search } from 'lucide-react';
import { api, useAtraso, useDados, useGuardado } from '../api.ts';
import { Alerta, Botao, Campo, Carregando, Dialogo, Falhou, feito, Paginas, useEnvio, Vazio, Seta } from '../ui.tsx';
import type { Sessao } from './Ordens.tsx';

const vazioLocal = { apelido: 'Principal', endereco: '', cidade: '', referencia: '' };
type Local = typeof vazioLocal;
const CamposLocal = ({ l, mudar, erros = {}, pre = '' }: { l: Local; mudar: (l: Local) => void; erros?: Record<string, string>; pre?: string }) => <>
  <Campo rotulo="Endereço" erro={erros[`${pre}endereco`]} inteiro>{(p) => <input {...p} maxLength={200} autoComplete="off" value={l.endereco} onChange={(e) => mudar({ ...l, endereco: e.target.value })} />}</Campo>
  <Campo rotulo="Cidade">{(p) => <input {...p} maxLength={80} value={l.cidade ?? ''} onChange={(e) => mudar({ ...l, cidade: e.target.value })} />}</Campo>
  <Campo rotulo="Nome do local" erro={erros[`${pre}apelido`]}>{(p) => <input {...p} maxLength={60} value={l.apelido} onChange={(e) => mudar({ ...l, apelido: e.target.value })} />}</Campo>
  <Campo rotulo="Ponto de referência" inteiro>{(p) => <input {...p} maxLength={200} value={l.referencia ?? ''} onChange={(e) => mudar({ ...l, referencia: e.target.value })} />}</Campo>
</>;

export function FormCliente({ atual, nomeInicial = '', rotulo, aoFechar, pronto }: { atual?: any; nomeInicial?: string; rotulo: string; aoFechar: () => void; pronto: (id: string, nome: string) => void }) {
  const [ids] = useState(() => ({ id: atual?.id ?? crypto.randomUUID(), local: crypto.randomUUID() }));
  const [f, setF] = useState({ nome: atual?.nome ?? nomeInicial, telefone: atual?.telefone ?? '', email: atual?.email ?? '', documento: atual?.documento ?? '', observacao: atual?.observacao ?? '' }), [l, setL] = useState(vazioLocal);
  const m = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const salvar = async (ativo = atual?.ativo !== 0) => {
    if (atual) await api(`/clientes/${ids.id}`, 'PUT', { ...f, ativo });
    else await api('/clientes', 'POST', { ...f, id: ids.id, local: l.endereco.trim() ? { ...l, id: ids.local } : null });
    pronto(ids.id, f.nome);
  };
  const { ocupado, erro, submeter } = useEnvio(() => salvar()), arq = useEnvio(() => salvar(!atual?.ativo)), e = erro ?? arq.erro;
  return (
    <Dialogo titulo={atual ? 'Editar cadastro' : `Cadastrar ${rotulo.toLowerCase()}`} aoFechar={aoFechar}>
      <form className="form" onSubmit={submeter}>
        <div className="grade">
          <Campo rotulo="Nome *" erro={e?.campos.nome} inteiro>{(p) => <input {...p} required maxLength={120} value={f.nome} onChange={m('nome')} />}</Campo>
          <Campo rotulo="Telefone">{(p) => <input {...p} type="tel" maxLength={30} value={f.telefone} onChange={m('telefone')} />}</Campo>
          <Campo rotulo="CPF ou CNPJ">{(p) => <input {...p} maxLength={30} value={f.documento} onChange={m('documento')} />}</Campo>
          <Campo rotulo="E-mail" erro={e?.campos.email} inteiro>{(p) => <input {...p} type="email" value={f.email} onChange={m('email')} />}</Campo>
          <Campo rotulo="Observações" inteiro>{(p) => <textarea {...p} rows={2} maxLength={1000} value={f.observacao} onChange={m('observacao')} />}</Campo>
        </div>
        {!atual && <fieldset><legend>Endereço do serviço</legend><div className="grade"><CamposLocal l={l} mudar={setL} erros={e?.campos} pre="local." /></div></fieldset>}
        {e && <Alerta>{e.message}</Alerta>}
        <div className="acoes fixas">{atual && <Botao tipo="leve" ocupado={arq.ocupado} onClick={() => arq.submeter()}>{atual.ativo ? 'Arquivar' : 'Reativar'}</Botao>}<Botao type="submit" ocupado={ocupado}>Salvar</Botao></div>
      </form>
    </Dialogo>
  );
}

function FormLocal({ dono, atual, aoFechar, pronto }: { dono: string; atual?: any; aoFechar: () => void; pronto: () => void }) {
  const [id] = useState(() => atual?.id ?? crypto.randomUUID()), [l, setL] = useState<Local>(atual ?? { ...vazioLocal, apelido: '' });
  const salvar = async (ativo: boolean) => { await api(`/clientes/${dono}/locais/${id}`, 'PUT', { apelido: l.apelido, endereco: l.endereco, cidade: l.cidade, referencia: l.referencia, ativo }); pronto(); };
  const { ocupado, erro, submeter } = useEnvio(() => salvar(true)), tirar = useEnvio(() => salvar(false)), e = erro ?? tirar.erro;
  return <Dialogo titulo={atual ? 'Editar local' : 'Adicionar local'} aoFechar={aoFechar}><form className="form" onSubmit={submeter}><div className="grade"><CamposLocal l={l} mudar={setL} erros={e?.campos} /></div>{e && <Alerta>{e.message}</Alerta>}
    <div className="acoes fixas">{atual && <Botao tipo="leve" ocupado={tirar.ocupado} onClick={() => tirar.submeter()}>Arquivar</Botao>}<Botao type="submit" ocupado={ocupado}>Salvar</Botao></div></form></Dialogo>;
}

function Ficha({ id, s, aoFechar, mudou }: { id: string; s: Sessao; aoFechar: () => void; mudou: () => void }) {
  const { dados: c, erro, recarregar } = useDados(`/clientes/${id}`), [editar, setEditar] = useState(false), [local, setLocal] = useState<any>(null);
  return (
    <Dialogo titulo={c?.nome ?? s.config.rotulos.cliente} aoFechar={aoFechar}>
      <div className="form">{erro ? <Falhou erro={erro} tentar={recarregar} /> : !c ? <Carregando /> : <>
        <dl>{[['Telefone', c.telefone], ['E-mail', c.email], ['CPF ou CNPJ', c.documento], ['Observações', c.observacao]].filter(([, v]) => v).map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{v}</dd></div>)}</dl>
        <h3>Locais</h3>
        {c.locais.length === 0 && <p className="sub">Nenhum endereço cadastrado.</p>}
        <div className="lista">{c.locais.map((l: any) => <button key={l.id} className="linha simples" onClick={() => setLocal(l)}><span className="quem"><strong>{l.apelido}</strong><small>{l.endereco}{l.cidade ? `, ${l.cidade}` : ''}</small></span><Pencil size={16} aria-label="Editar" /></button>)}</div>
        <div className="acoes"><Botao tipo="leve" onClick={() => setLocal({})}><Plus size={16} />Adicionar local</Botao><Botao onClick={() => setEditar(true)}>Editar cadastro</Botao></div>
        {editar && <FormCliente atual={c} rotulo="" aoFechar={() => setEditar(false)} pronto={() => { setEditar(false); void recarregar(); mudou(); feito('Cadastro salvo'); }} />}
        {local && <FormLocal dono={id} atual={local.id ? local : undefined} aoFechar={() => setLocal(null)} pronto={() => { setLocal(null); void recarregar(); }} />}
      </>}</div>
    </Dialogo>
  );
}

export function Clientes({ s }: { s: Sessao }) {
  const [busca, setBusca] = useGuardado('busca', ''), [trilha, setTrilha] = useGuardado<string[]>('trilha', []), [arq, setArq] = useGuardado('arquivados', ''), [novo, setNovo] = useState(false), [ver, setVer] = useState<string | null>(null), q = useAtraso(busca), r = s.config.rotulos;
  const { dados, erro, carregando, recarregar } = useDados(`/clientes?${new URLSearchParams({ busca: q, depois: trilha.at(-1) ?? '', arquivados: arq })}`);
  return (
    <>
      <header className="topo"><h1>{r.clientes}</h1><Botao onClick={() => setNovo(true)}><Plus size={18} />Cadastrar</Botao></header>
      <div className="filtros"><label className="busca"><Search size={18} aria-hidden /><input type="search" aria-label="Buscar" placeholder="Nome, telefone ou documento" value={busca} onChange={(e) => { setBusca(e.target.value); setTrilha([]); }} /></label>
        <select aria-label="Situação" value={arq} onChange={(e) => { setArq(e.target.value); setTrilha([]); }}><option value="">Ativos</option><option value="1">Arquivados</option></select></div>
      {erro ? <Falhou erro={erro} tentar={recarregar} /> : !dados ? <Carregando /> : dados.itens.length === 0 ? <Vazio titulo={q || arq ? 'Nada encontrado' : 'Nenhum cadastro ainda'} />
        : <div className={`lista${carregando ? ' velha' : ''}`}>{dados.itens.map((c: any) => <button key={c.id} className="linha simples" onClick={() => setVer(c.id)}><span className="quem"><strong>{c.nome}</strong><small>{[c.telefone, c.email].filter(Boolean).join(', ') || 'Sem contato'}</small></span><Seta /></button>)}</div>}
      {dados && <Paginas trilha={trilha} proximo={dados.proximo} ir={setTrilha} />}
      {novo && <FormCliente rotulo={r.cliente} aoFechar={() => setNovo(false)} pronto={(id) => { setNovo(false); void recarregar(); setVer(id); feito('Cadastro salvo'); }} />}
      {ver && <Ficha id={ver} s={s} aoFechar={() => setVer(null)} mudou={recarregar} />}
    </>
  );
}
