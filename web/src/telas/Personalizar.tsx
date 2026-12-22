import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Plus } from 'lucide-react';
import { STATUS, TIPOS_CAMPO, type Campo as Def, type Config, type ItemChecklist, type Rastreio, type TipoServico } from '../../../core/config.ts';
import { api, useGuardado, useVigia } from '../api.ts';
import { Alerta, aplicarCor, Arquivo, Botao, Campo, Dialogo, feito, gerarIcone, Info, Marca, useEnvio } from '../ui.tsx';
import type { Sessao } from './Ordens.tsx';

const NOMES: Record<(typeof TIPOS_CAMPO)[number], string> = { texto: 'Texto curto', texto_longo: 'Texto longo', numero: 'Número', data: 'Data', selecao: 'Escolher uma opção', multipla: 'Escolher várias', sim_nao: 'Sim ou não' };
const criarChave = (rotulo: string, usadas: string[]) => { const b = (rotulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[_\d]+|_+$/g, '') || 'campo').slice(0, 34); let k = b, n = 2; while (usadas.includes(k)) k = `${b}_${n++}`; return k; };

async function prepararLogo(arquivo: File): Promise<string> {
  const img = await createImageBitmap(arquivo).catch(() => { throw new Error('Não consegui abrir essa imagem. Use PNG, JPG ou WebP.'); });
  const f = Math.min(1, 400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * f)); c.height = Math.max(1, Math.round(img.height * f)); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  for (const [t, q] of [['image/png', 1], ['image/webp', 0.85], ['image/webp', 0.6]] as const) { const u = c.toDataURL(t, q); if (u.length < 190_000) return u; }
  throw new Error('Essa imagem ficou pesada demais. Tente uma versão mais simples.');
}

function FormCampo({ atual, config, aoFechar, salvar }: { atual?: Def; config: Config; aoFechar: () => void; salvar: (c: Def) => void }) {
  const [f, setF] = useState<Def>(atual ?? { chave: '', rotulo: '', tipo: 'texto', grupo: 'Detalhes', opcoes: [], obrigatorio: 'nunca', tipos: [], ativo: true }), [ops, setOps] = useState((atual?.opcoes ?? []).join('\n'));
  const lista = ['selecao', 'multipla'].includes(f.tipo);
  const { erro, submeter } = useEnvio(async () => {
    const opcoes = [...new Set(ops.split('\n').map((x) => x.trim()).filter(Boolean))];
    if (!f.rotulo.trim()) throw new Error('Dê um nome ao campo.');
    if (lista && !opcoes.length) throw new Error('Escreva pelo menos uma opção.');
    salvar({ ...f, rotulo: f.rotulo.trim(), grupo: f.grupo.trim() || 'Detalhes', opcoes: lista ? opcoes : [], chave: f.chave || criarChave(f.rotulo, config.campos.map((c) => c.chave)) });
  });
  return (
    <Dialogo titulo={atual ? 'Editar campo' : 'Criar campo'} aoFechar={aoFechar}><form className="form" onSubmit={submeter}><div className="grade">
      <Campo rotulo="Nome do campo" inteiro>{(p) => <input {...p} maxLength={60} required value={f.rotulo} onChange={(e) => setF({ ...f, rotulo: e.target.value })} />}</Campo>
      <Campo rotulo="Resposta" dica={atual ? 'O formato não muda depois de criado.' : undefined}>{(p) => <select {...p} disabled={!!atual} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as Def['tipo'] })}>{TIPOS_CAMPO.map((t) => <option key={t} value={t}>{NOMES[t]}</option>)}</select>}</Campo>
      <Campo rotulo="Preenchimento">{(p) => <select {...p} value={f.obrigatorio} onChange={(e) => setF({ ...f, obrigatorio: e.target.value as Def['obrigatorio'] })}><option value="nunca">Opcional</option><option value="criar">Obrigatório ao criar</option><option value="concluir">Obrigatório ao concluir</option></select>}</Campo>
      {lista && <Campo rotulo="Opções, uma por linha" inteiro>{(p) => <textarea {...p} rows={5} value={ops} onChange={(e) => setOps(e.target.value)} />}</Campo>}
      <Campo rotulo="Grupo na tela" inteiro>{(p) => <input {...p} maxLength={40} value={f.grupo} onChange={(e) => setF({ ...f, grupo: e.target.value })} />}</Campo>
      <div className="campo inteiro"><span className="rotulo">Aparece em</span><div className="marcas"><label><input type="checkbox" checked={!f.tipos.length} onChange={() => setF({ ...f, tipos: [] })} />Todos os serviços</label>{config.tiposServico.filter((t) => t.ativo).map((t) => <label key={t.chave}><input type="checkbox" checked={f.tipos.includes(t.chave)} onChange={(e) => setF({ ...f, tipos: e.target.checked ? [...f.tipos, t.chave] : f.tipos.filter((x) => x !== t.chave) })} />{t.rotulo}</label>)}</div></div>
    </div>{erro && <Alerta>{erro.message}</Alerta>}<div className="acoes fixas"><Botao tipo="leve" onClick={aoFechar}>Voltar</Botao><Botao type="submit">Pronto</Botao></div></form></Dialogo>
  );
}

const ABAS = [['marca', 'Marca'], ['campos', 'Campos'], ['servicos', 'Serviços'], ['conclusao', 'Conclusão'], ['rastreio', 'Rastreio'], ['nomes', 'Nomes']] as const;

export function Personalizar({ s, mudou }: { s: Sessao; mudou: (c: Config, revisao: number) => void }) {
  const [c, setC] = useState(s.config), [campo, setCampo] = useState<Def | 'novo' | null>(null), [aba, setAba] = useGuardado('aba', 'marca'), [ordenar, setOrdenar] = useState(false), form = useRef<HTMLFormElement>(null), [erroLogo, setErroLogo] = useState('');
  const alterado = JSON.stringify(c) !== JSON.stringify(s.config); useVigia(alterado);
  // Saiu sem salvar: a cor de teste não fica no resto do sistema.
  const cor = useRef(s.config.marca.cor); cor.current = s.config.marca.cor; useEffect(() => () => aplicarCor(cor.current), []);
  const set = (p: Partial<Config>) => { setC({ ...c, ...p }); };
  const { ocupado, erro, submeter } = useEnvio(async () => {
    const icone = await gerarIcone(c.marca).catch(() => null);
    const { nicho: _n, ...resto } = c, config = { ...resto, marca: { ...c.marca, icone } }, r = await api('/config', 'PUT', { revisao: s.revisaoConfig, config });
    mudou(r.config, r.revisaoConfig); setC(r.config); feito('Personalização salva');
  });
  const mover = (i: number, d: number) => { const l = [...c.campos]; const [x] = l.splice(i, 1); l.splice(i + d, 0, x!); set({ campos: l }); };
  const tipo = (i: number, p: Partial<TipoServico>) => set({ tiposServico: c.tiposServico.map((t, k) => k === i ? { ...t, ...p } : t) });
  const item = (i: number, p: Partial<ItemChecklist>) => set({ checklist: c.checklist.map((t, k) => k === i ? { ...t, ...p } : t) }), ras = (p: Partial<Rastreio>) => set({ rastreio: { ...c.rastreio, ...p } });
  const numero = (rotulo: string, k: 'intervaloSeg' | 'semSinalMin' | 'retencaoDias', min: number, max: number) => <Campo rotulo={rotulo}>{(p) => <input {...p} type="number" required min={min} max={max} value={c.rastreio[k] || ''} onChange={(e) => ras({ [k]: Number(e.target.value) })} />}</Campo>;
  const rot = (k: 'ordem' | 'ordens' | 'tecnico' | 'tecnicos' | 'cliente' | 'clientes', nome: string) => <Campo rotulo={nome}>{(p) => <input {...p} required maxLength={30} value={c.rotulos[k]} onChange={(e) => set({ rotulos: { ...c.rotulos, [k]: e.target.value } })} />}</Campo>;
  return (
    <form ref={form} onSubmit={submeter} className="personalizar" onInvalidCapture={(e) => { const a = (e.target as HTMLElement).closest<HTMLElement>('[data-aba]')?.dataset.aba; if (a && a !== aba) { e.preventDefault(); setAba(a); setTimeout(() => form.current?.reportValidity(), 50); } }}>
      <header className="topo"><h1>Personalizar</h1></header>
      <div className="abas" role="tablist" aria-label="Partes da personalização">{ABAS.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={(e) => { setAba(k); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' }); }}>{n}</button>)}</div>
      <section className="cartao" data-aba="marca" hidden={aba !== 'marca'}><h2>Marca</h2><div className="previa"><Marca marca={c.marca} /></div><div className="grade">
        <Campo rotulo="Nome da empresa">{(p) => <input {...p} required maxLength={60} value={c.marca.nome} onChange={(e) => set({ marca: { ...c.marca, nome: e.target.value } })} />}</Campo>
        <Campo rotulo="Cor principal">{(p) => <div className="cor"><input {...p} type="color" value={c.marca.cor} onChange={(e) => { aplicarCor(e.target.value); set({ marca: { ...c.marca, cor: e.target.value } }); }} /><span>{c.marca.cor.toUpperCase()}</span></div>}</Campo>
        <Campo rotulo="Logo" erro={erroLogo} inteiro>{(p) => <div className="barra"><Arquivo {...p} aria-label="Logo" texto={c.marca.logo ? 'Trocar imagem' : 'Escolher imagem'} accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const a = e.target.files?.[0]; if (!a) return; try { const logo = await prepararLogo(a); setErroLogo(''); setC((x) => ({ ...x, marca: { ...x.marca, logo } })); } catch (x) { setErroLogo((x as Error).message); } }} />{c.marca.logo && <Botao tipo="leve" onClick={() => set({ marca: { ...c.marca, logo: null } })}>Tirar logo</Botao>}</div>}</Campo>
      </div></section>
      <section className="cartao" data-aba="campos" hidden={aba !== 'campos'}><header className="topo menor"><h2>Campos da {c.rotulos.ordem}</h2><div className="barra sem"><Botao tipo="leve" aria-pressed={ordenar} onClick={() => setOrdenar(!ordenar)}><ArrowUpDown size={16} />{ordenar ? 'Pronto' : 'Ordenar'}</Botao><Botao tipo="leve" onClick={() => setCampo('novo')}><Plus size={16} />Criar campo</Botao></div></header>
        <ul className="editor enxuto">{c.campos.map((x, i) => <li key={x.chave} className={x.ativo ? '' : 'apagada'}><button type="button" className="quem" onClick={() => setCampo(x)}><strong>{x.rotulo}</strong><small>{NOMES[x.tipo]}, {x.tipos.length ? x.tipos.map((t) => c.tiposServico.find((y) => y.chave === t)?.rotulo).join(', ') : 'todos os serviços'}</small></button>
          {ordenar ? <><button type="button" className="icone" aria-label={`Subir ${x.rotulo}`} disabled={!i} onClick={() => mover(i, -1)}><ArrowUp size={18} /></button><button type="button" className="icone" aria-label={`Descer ${x.rotulo}`} disabled={i === c.campos.length - 1} onClick={() => mover(i, 1)}><ArrowDown size={18} /></button></>
          : <label className="chave"><input type="checkbox" checked={x.ativo} onChange={(e) => set({ campos: c.campos.map((y) => y === x ? { ...y, ativo: e.target.checked } : y) })} />Usar</label>}</li>)}</ul></section>
      <section className="cartao" data-aba="servicos" hidden={aba !== 'servicos'}><header className="topo menor"><h2>Tipos de serviço</h2><Botao tipo="leve" onClick={() => set({ tiposServico: [...c.tiposServico, { chave: criarChave('servico', c.tiposServico.map((t) => t.chave)), rotulo: 'Novo serviço', duracaoMin: 60, ativo: true }] })}><Plus size={16} />Criar tipo</Botao></header>
        <ul className="editor">{c.tiposServico.map((t, i) => <li key={t.chave} className={t.ativo ? '' : 'apagada'}><input aria-label="Nome do serviço" required maxLength={60} value={t.rotulo} onChange={(e) => tipo(i, { rotulo: e.target.value })} /><label className="minutos"><input aria-label={`Duração de ${t.rotulo} em minutos`} type="number" required min={15} max={1440} step={15} value={t.duracaoMin || ''} onChange={(e) => tipo(i, { duracaoMin: Number(e.target.value) })} />min</label><label className="chave"><input type="checkbox" checked={t.ativo} onChange={(e) => tipo(i, { ativo: e.target.checked })} />Usar</label></li>)}</ul></section>
      <section className="cartao" data-aba="conclusao" hidden={aba !== 'conclusao'}><header className="topo menor"><h2 className="com-info">Conclusão da {c.rotulos.ordem}<Info sobre="o checklist">Lista que o {c.rotulos.tecnico.toLowerCase()} marca antes de concluir.</Info></h2><Botao tipo="leve" onClick={() => set({ checklist: [...c.checklist, { chave: criarChave('item', c.checklist.map((t) => t.chave)), rotulo: 'Novo item', tipos: [], obrigatorio: false, ativo: true }] })}><Plus size={16} />Criar item</Botao></header>
        <ul className="editor">{c.checklist.map((t, i) => <li key={t.chave} className={t.ativo ? '' : 'apagada'}><input aria-label="Item do checklist" required maxLength={120} value={t.rotulo} onChange={(e) => item(i, { rotulo: e.target.value })} /><select aria-label={`Serviços de ${t.rotulo}`} className="servicos" value={t.tipos.length === 1 ? t.tipos[0] : t.tipos.length ? '*' : ''} onChange={(e) => { if (e.target.value !== '*') item(i, { tipos: e.target.value ? [e.target.value] : [] }); }}><option value="">Todos os serviços</option>{t.tipos.length > 1 && <option value="*">{t.tipos.length} serviços</option>}{c.tiposServico.filter((x) => x.ativo).map((x) => <option key={x.chave} value={x.chave}>{x.rotulo}</option>)}</select><label className="chave"><input type="checkbox" checked={t.obrigatorio} onChange={(e) => item(i, { obrigatorio: e.target.checked })} />Obrigatório</label><label className="chave"><input type="checkbox" checked={t.ativo} onChange={(e) => item(i, { ativo: e.target.checked })} />Usar</label></li>)}</ul>
        <div className="grade"><Campo rotulo="Assinatura">{(p) => <select {...p} value={c.conclusao.assinatura} onChange={(e) => set({ conclusao: { ...c.conclusao, assinatura: e.target.value as Config['conclusao']['assinatura'] } })}><option value="nao">Não pedir</option><option value="opcional">Opcional</option><option value="obrigatoria">Obrigatória</option></select>}</Campo><Campo rotulo="Mínimo de fotos">{(p) => <input {...p} type="number" required min={0} max={20} value={c.conclusao.fotosMinimas} onChange={(e) => set({ conclusao: { ...c.conclusao, fotosMinimas: Number(e.target.value) } })} />}</Campo></div></section>
      <section className="cartao" data-aba="rastreio" hidden={aba !== 'rastreio'}><h2 className="com-info">Rastreio<Info sobre="o intervalo de envio">Um intervalo novo vale para celulares conectados daqui em diante.</Info></h2><label className="chave"><input type="checkbox" checked={c.rastreio.ativo} onChange={(e) => ras({ ativo: e.target.checked })} />Registrar a localização da equipe no expediente</label>
        {c.rastreio.ativo && <><div className="marcas" role="group" aria-label="Dias de expediente">{['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((n, d) => <label key={n}><input type="checkbox" checked={c.rastreio.dias.includes(d)} onChange={(e) => ras({ dias: e.target.checked ? [...c.rastreio.dias, d].sort() : c.rastreio.dias.filter((x) => x !== d) })} />{n}</label>)}</div>
          <div className="grade tres"><Campo rotulo="Início do expediente">{(p) => <input {...p} type="time" required value={c.rastreio.inicio} onChange={(e) => ras({ inicio: e.target.value })} />}</Campo><Campo rotulo="Fim do expediente">{(p) => <input {...p} type="time" required value={c.rastreio.fim} onChange={(e) => ras({ fim: e.target.value })} />}</Campo>
          <Campo rotulo="Fuso horário">{(p) => <select {...p} value={c.rastreio.fuso} onChange={(e) => ras({ fuso: e.target.value as Rastreio['fuso'] })}>{[['America/Sao_Paulo', 'Brasília'], ['America/Fortaleza', 'Fortaleza'], ['America/Bahia', 'Salvador'], ['America/Belem', 'Belém'], ['America/Manaus', 'Manaus'], ['America/Cuiaba', 'Cuiabá'], ['America/Rio_Branco', 'Rio Branco'], ['America/Noronha', 'Fernando de Noronha']].map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}</Campo>
          {numero('Enviar posição a cada (segundos)', 'intervaloSeg', 15, 3600)}{numero('Avisar sem sinal após (minutos)', 'semSinalMin', 2, 240)}{numero('Apagar posições após (dias)', 'retencaoDias', 1, 730)}</div></>}</section>
      <section className="cartao" data-aba="nomes" hidden={aba !== 'nomes'}><h2>Nomes usados no sistema</h2><div className="grade tres">{rot('ordem', 'Ordem (singular)')}{rot('ordens', 'Ordem (plural)')}{rot('tecnico', 'Profissional (singular)')}{rot('tecnicos', 'Profissional (plural)')}{rot('cliente', 'Cliente (singular)')}{rot('clientes', 'Cliente (plural)')}
        {STATUS.map((k) => <Campo key={k} rotulo={`Situação: ${s.config.rotulos.status[k]}`}>{(p) => <input {...p} required maxLength={30} value={c.rotulos.status[k]} onChange={(e) => set({ rotulos: { ...c.rotulos, status: { ...c.rotulos.status, [k]: e.target.value } } })} />}</Campo>)}</div></section>
      {erro && <Alerta>{erro.message}</Alerta>}
      {alterado && <div className="salvar"><span role="status">Há mudanças para salvar</span><Botao tipo="leve" onClick={() => { setC(s.config); aplicarCor(s.config.marca.cor); }}>Desfazer</Botao><Botao type="submit" ocupado={ocupado}>Salvar</Botao></div>}
      {campo && <FormCampo atual={campo === 'novo' ? undefined : campo} config={c} aoFechar={() => setCampo(null)} salvar={(n) => { set({ campos: campo === 'novo' ? [...c.campos, n] : c.campos.map((x) => x.chave === n.chave ? n : x) }); setCampo(null); }} />}
    </form>
  );
}
