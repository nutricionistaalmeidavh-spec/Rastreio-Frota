import { useState } from 'react';
import { Copy, Download, Upload } from 'lucide-react';
import { api, dataHora, useDados } from '../api.ts';
import { baixar, lerCsv, montarCsv, textoDoArquivo } from '../csv.ts';
import { Alerta, Botao, Campo, Carregando, Dialogo, useEnvio } from '../ui.tsx';
import type { Sessao } from './Ordens.tsx';

const COLUNAS = [['nome', 'Nome', /^(nome|cliente|raz[aã]o)/i], ['telefone', 'Telefone', /tel|fone|cel|whats/i], ['documento', 'CPF ou CNPJ', /cpf|cnpj|doc/i], ['email', 'E-mail', /mail/i], ['endereco', 'Endereço', /ender|rua|logradouro/i], ['cidade', 'Cidade', /cidade|munic/i], ['referencia', 'Referência', /refer/i], ['observacao', 'Observações', /obs|nota/i]] as const;
type Chave = (typeof COLUNAS)[number][0];
const LIMITE: Record<Chave, number> = { nome: 120, telefone: 30, documento: 30, email: 160, endereco: 200, cidade: 80, referencia: 200, observacao: 1000 };
const tamanho = (b: number) => b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

function Importar({ s, aoFechar }: { s: Sessao; aoFechar: () => void }) {
  const [linhas, setLinhas] = useState<{ ids: [string, string]; c: string[] }[] | null>(null), [cab, setCab] = useState<string[]>([]), [mapa, setMapa] = useState<Partial<Record<Chave, number>>>({}), [fim, setFim] = useState<{ ok: number; rep: number; ruins: number } | null>(null), [feitos, setFeitos] = useState(0), [erroArq, setErroArq] = useState('');
  const abrir = async (a?: File) => {
    if (!a) return; setErroArq('');
    if (/\.xlsx?$/i.test(a.name)) return setErroArq('No Excel, use Salvar como e escolha CSV. Depois envie o arquivo CSV.');
    const t = lerCsv(await textoDoArquivo(a)); if (t.length < 2) return setErroArq('A planilha precisa de uma linha de títulos e pelo menos um cadastro.');
    const m: Partial<Record<Chave, number>> = {}; for (const [k, , re] of COLUNAS) { const i = t[0]!.findIndex((x, j) => re.test(x) && !Object.values(m).includes(j)); if (i >= 0) m[k] = i; }
    setCab(t[0]!); setMapa(m); setLinhas(t.slice(1).map((c) => ({ ids: [crypto.randomUUID(), crypto.randomUUID()], c })));
  };
  const val = (c: string[], k: Chave) => (mapa[k] === undefined ? '' : (c[mapa[k]!] ?? '').trim());
  const problema = (c: string[]) => val(c, 'nome').length < 2 ? 'Sem nome' : val(c, 'email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val(c, 'email')) ? 'E-mail inválido' : val(c, 'endereco') && val(c, 'endereco').length < 3 ? 'Endereço curto demais' : COLUNAS.map(([k, n]) => (val(c, k).length > LIMITE[k] ? `${n} longo demais` : '')).find(Boolean) ?? '';
  const boas = (linhas ?? []).filter((l) => !problema(l.c)), ruins = (linhas ?? []).filter((l) => problema(l.c));
  const { ocupado, erro, submeter } = useEnvio(async () => {
    let ok = 0, rep = 0; setFeitos(0);
    for (let i = 0; i < boas.length; i += 200) { const r = await api('/importar/clientes', 'POST', { itens: boas.slice(i, i + 200).map((l) => ({ id: l.ids[0], localId: l.ids[1], ...Object.fromEntries(COLUNAS.map(([k]) => [k, val(l.c, k)])) })) }); ok += r.importados; rep += r.repetidos.length; setFeitos(i + 200); }
    setFim({ ok, rep, ruins: ruins.length });
  });
  const semSalvar = () => baixar('linhas-com-problema.csv', montarCsv([...cab, 'Problema'], ruins.map((l) => [...cab.map((_, i) => l.c[i] ?? ''), problema(l.c)])));
  return <Dialogo titulo={`Importar ${s.config.rotulos.clientes.toLowerCase()}`} aoFechar={aoFechar} largo><div className="form">
    {fim ? <><p role="status"><strong>{fim.ok} {fim.ok === 1 ? 'cadastro importado' : 'cadastros importados'}.</strong>{fim.rep > 0 && ` ${fim.rep} já existiam e foram pulados.`}{fim.ruins > 0 && ` ${fim.ruins} tinham problema e ficaram de fora.`}</p><div className="acoes">{fim.ruins > 0 && <Botao tipo="leve" onClick={semSalvar}>Baixar linhas com problema</Botao>}<Botao onClick={aoFechar}>Concluir</Botao></div></>
    : !linhas ? <><p>Envie uma planilha em CSV com uma linha de títulos. Nada é gravado antes de você conferir.</p><Campo rotulo="Arquivo CSV" erro={erroArq}>{(p) => <input {...p} type="file" accept=".csv,.txt,text/csv" onChange={(e) => void abrir(e.target.files?.[0])} />}</Campo><div className="acoes"><Botao tipo="leve" onClick={() => baixar('modelo-clientes.csv', montarCsv(COLUNAS.map(([, n]) => n), [['Padaria Exemplo', '(16) 99999-0000', '', '', 'Rua das Flores, 10', 'Ribeirão Preto', 'Portão azul', '']]))}><Download size={16} />Baixar modelo</Botao></div></>
    : <><div className="grade tres">{COLUNAS.map(([k, n]) => <Campo key={k} rotulo={n + (k === 'nome' ? ' *' : '')}>{(p) => <select {...p} value={mapa[k] ?? ''} onChange={(e) => setMapa({ ...mapa, [k]: e.target.value === '' ? undefined : Number(e.target.value) })}><option value="">Não importar</option>{cab.map((c, i) => <option key={i} value={i}>{c || `Coluna ${i + 1}`}</option>)}</select>}</Campo>)}</div>
      <p><strong>{boas.length} prontos para importar.</strong>{ruins.length > 0 && ` ${ruins.length} com problema ficam de fora.`}</p>
      <div className="rola"><table className="tabela"><thead><tr><th>Nome</th><th>Telefone</th><th>Endereço</th><th>Situação</th></tr></thead><tbody>{[...ruins, ...boas].slice(0, 12).map((l) => <tr key={l.ids[0]}><td>{val(l.c, 'nome') || '(vazio)'}</td><td>{val(l.c, 'telefone')}</td><td>{val(l.c, 'endereco')}</td><td className={problema(l.c) ? 'erro' : ''}>{problema(l.c) || 'Pronto'}</td></tr>)}</tbody></table></div>
      {erro && <Alerta>{erro.message} O que já entrou não será duplicado se você tentar de novo.</Alerta>}
      <div className="acoes fixas"><Botao tipo="leve" onClick={() => setLinhas(null)}>Trocar arquivo</Botao><Botao ocupado={ocupado} disabled={!boas.length || mapa.nome === undefined} onClick={() => submeter()}>{ocupado && boas.length > 200 ? `Importando ${Math.min(feitos, boas.length)} de ${boas.length}` : 'Importar'}</Botao></div></>}
  </div></Dialogo>;
}

export function Dados({ s }: { s: Sessao }) {
  const [imp, setImp] = useState(false), bk = useDados('/backup'), sup = useDados<any[]>('/suporte'), cen = useDados('/central'), [horas, setHoras] = useState(24), [link, setLink] = useState<{ link: string; expira_em: string } | null>(null), [copiado, setCopiado] = useState(false), [chave, setChave] = useState(''), ehSuporte = !!(s.usuario as any).suporte;
  const exp = useEnvio(async () => { const l: any[] = []; let d: number | null = 0; while (d !== null) { const p: any = await api(`/exportar/clientes?depois=${d}`); l.push(...p.itens); d = p.proximo; } baixar('clientes.csv', montarCsv(['Nome', 'Telefone', 'CPF ou CNPJ', 'E-mail', 'Endereço', 'Cidade', 'Referência', 'Observações', 'Local', 'Situação'], l.map((x) => [x.nome, x.telefone, x.documento, x.email, x.endereco, x.cidade, x.referencia, x.observacao, x.apelido, x.ativo ? 'Ativo' : 'Arquivado']))); });
  const fazer = useEnvio(async () => { let r = await api('/backup', 'POST', {}); while (!r.pronto) r = await api('/backup', 'POST', { continuar: true }); await bk.recarregar(); });
  const [dia, setDia] = useState(''), baixarBk = useEnvio(async () => { const i = await api(`/backup/${dia}/indice.json`), tabelas: Record<string, any[]> = {}; for (const p of i.partes) (tabelas[p.tabela] ??= []).push(...await api(`/backup/${dia}/${p.nome}`)); baixar(`backup-${dia}.json`, JSON.stringify({ ...i, tabelas }), 'application/json'); });
  const aut = useEnvio(async () => { setLink(await api('/suporte', 'POST', { horas })); setCopiado(false); await sup.recarregar(); }), enc = useEnvio(async () => { await api('/suporte', 'DELETE'); setLink(null); await sup.recarregar(); });
  const ligar = useEnvio(async () => { await api('/central', 'PUT', { chave }); setChave(''); await cen.recarregar(); }), desligar = useEnvio(async () => { await api('/central', 'DELETE'); await cen.recarregar(); });
  const ativo = sup.dados?.find((x) => !x.encerrado_em && x.expira_em > new Date().toISOString()), e = cen.dados?.enviado;
  return <>
    <header className="topo"><h1>Dados e suporte</h1></header>
    <div className="colunas">
      <section className="cartao"><h2>{s.config.rotulos.clientes}</h2><p className="sub">Traga a lista que você já tem ou leve a atual para uma planilha. As ordens saem na tela Relatórios.</p>{exp.erro && <Alerta>{exp.erro.message}</Alerta>}<div className="barra"><Botao onClick={() => setImp(true)}><Upload size={16} />Importar</Botao><Botao tipo="leve" ocupado={exp.ocupado} disabled={ehSuporte} onClick={() => exp.submeter()}><Download size={16} />Exportar</Botao></div></section>
      <section className="cartao"><h2>Backup</h2>{!bk.dados ? (bk.erro ? <Alerta>{bk.erro}</Alerta> : <Carregando />) : !bk.dados.ativo ? <p>O backup precisa do armazenamento de arquivos, que não está ativo neste sistema.</p> : <>
        <p className="sub">Feito sozinho todo dia, com os 14 mais recentes guardados. Baixe uma cópia de vez em quando e guarde fora daqui. As fotos e o histórico de posições não entram no arquivo.</p>
        <p>{bk.dados.lista[0] ? <>Último: <strong>{dataHora(bk.dados.lista[0].em)}</strong> ({tamanho(bk.dados.lista[0].bytes)})</> : 'Nenhum backup ainda.'}</p>{(fazer.erro ?? baixarBk.erro) && <Alerta>{(fazer.erro ?? baixarBk.erro)!.message}</Alerta>}
        {bk.dados.lista.length > 0 && !ehSuporte && <div className="lado"><Campo rotulo="Cópia para baixar">{(p) => <select {...p} value={dia} onChange={(x) => setDia(x.target.value)}><option value="">Escolha</option>{bk.dados.lista.map((b: any) => <option key={b.dia} value={b.dia}>{dataHora(b.em)}</option>)}</select>}</Campo><Botao tipo="leve" disabled={!dia} ocupado={baixarBk.ocupado} onClick={() => baixarBk.submeter()}>Baixar</Botao></div>}
        <div className="barra"><Botao ocupado={fazer.ocupado} onClick={() => fazer.submeter()}>Fazer backup agora</Botao></div></>}</section>
      <section className="cartao"><h2>Acesso de suporte</h2><p className="sub">A ArtiSys só entra aqui se você autorizar. O acesso tem prazo, fica registrado e não pode criar usuários, mudar senhas nem exportar dados.</p>
        {link && <><pre>{link.link}</pre><p>Vale até {dataHora(link.expira_em)}. Envie só para a ArtiSys.</p><Botao onClick={async () => { await navigator.clipboard.writeText(link.link); setCopiado(true); }}><Copy size={16} />{copiado ? 'Copiado' : 'Copiar link'}</Botao></>}
        {ativo && !link && <p><strong>Há um acesso autorizado</strong> até {dataHora(ativo.expira_em)}{ativo.usado_em ? `, usado em ${dataHora(ativo.usado_em)}` : ', ainda não usado'}.</p>}{(aut.erro ?? enc.erro) && <Alerta>{(aut.erro ?? enc.erro)!.message}</Alerta>}
        {ativo ? <Botao tipo="leve" ocupado={enc.ocupado} onClick={() => enc.submeter()}>Encerrar acesso agora</Botao> : !ehSuporte && <div className="lado"><Campo rotulo="Prazo">{(p) => <select {...p} value={horas} onChange={(x) => setHoras(Number(x.target.value))}><option value={1}>1 hora</option><option value={24}>1 dia</option><option value={72}>3 dias</option></select>}</Campo><Botao ocupado={aut.ocupado} onClick={() => aut.submeter()}>Autorizar</Botao></div>}</section>
      <section className="cartao"><h2>Central ArtiSys</h2>{!cen.dados ? (cen.erro ? <Alerta>{cen.erro}</Alerta> : <Carregando />) : <><p className="sub">Avisa a ArtiSys se o sistema está no ar e em qual versão (aqui: {cen.dados.versao}). Vão só estes números, nunca nomes, ordens, fotos ou posições.</p>
        <details><summary>Ver o que é enviado</summary><dl><div><dt>Pessoas com acesso</dt><dd>{e.usuarios}</dd></div><div><dt>Celulares conectados</dt><dd>{e.aparelhos}</dd></div><div><dt>Quantidade de posições em 24 h</dt><dd>{e.posicoes24h}</dd></div><div><dt>Quantidade de ordens em 30 dias</dt><dd>{e.ordens30d}</dd></div><div><dt>Espaço usado</dt><dd>{tamanho(e.bancoBytes)} no banco e {tamanho(e.arquivosBytes)} em arquivos</dd></div><div><dt>Também vão</dt><dd>Versão, nicho, endereço do sistema e data do último backup</dd></div></dl></details>
        {cen.dados.ligada ? <><p>{cen.dados.erro ? <span className="erro">{cen.dados.erro}</span> : `Ligada. Último envio: ${dataHora(cen.dados.ultimo_envio)}.`}</p>{!ehSuporte && <Botao tipo="leve" ocupado={desligar.ocupado} onClick={() => desligar.submeter()}>Desligar</Botao>}</> : !ehSuporte && <form className="lado" onSubmit={ligar.submeter}><Campo rotulo="Chave da Central" erro={ligar.erro?.campos.chave ?? ligar.erro?.message}>{(p) => <input {...p} required autoComplete="off" value={chave} onChange={(x) => setChave(x.target.value)} />}</Campo><Botao type="submit" ocupado={ligar.ocupado}>Ligar</Botao></form>}</>}</section>
    </div>
    {imp && <Importar s={s} aoFechar={() => setImp(false)} />}
  </>;
}
