import { useState } from 'react';
import { Copy, FileText, Plus } from 'lucide-react';
import { derivarSenha } from '../../../core/senha.ts';
import { api, quandoFoi, useDados } from '../api.ts';
import { Alerta, Botao, Campo, Carregando, Dialogo, Falhou, feito, Pessoa, Seta, useEnvio } from '../ui.tsx';
import type { Sessao } from './Ordens.tsx';

const provisoria = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789', l: string[] = []; while (l.length < 12) { const [n] = crypto.getRandomValues(new Uint8Array(1)); if (n! < 248) l.push(a[n! % 31]!); } return l.join('').replace(/(.{4})(?=.)/g, '$1-'); };

function SenhaPronta({ nome, email, senha }: { nome: string; email: string; senha: string }) {
  const [ok, setOk] = useState(false), texto = `Acesso ao sistema\nEndereço: ${location.origin}\nE-mail: ${email}\nSenha provisória: ${senha}`;
  return <div className="form"><p>Envie para {nome}. A senha aparece só agora e será trocada no primeiro acesso.</p><pre>{texto}</pre><div className="acoes"><Botao onClick={async () => { await navigator.clipboard.writeText(texto); setOk(true); }}><Copy size={16} />{ok ? 'Copiado' : 'Copiar acesso'}</Botao></div></div>;
}

function FormPessoa({ s, atual, equipes, aoFechar, mudou }: { s: Sessao; atual?: any; equipes: any[]; aoFechar: () => void; mudou: () => void }) {
  const [id] = useState(() => atual?.id ?? crypto.randomUUID()), [senha, setSenha] = useState('');
  const [f, setF] = useState({ nome: atual?.nome ?? '', email: atual?.email ?? '', telefone: atual?.telefone ?? '', perfil: atual?.perfil ?? 'tecnico', equipe_id: atual?.equipe_id ?? '', ve_dinheiro: !!atual?.ve_dinheiro, aprova: !!atual?.aprova }), eu = atual?.id === s.usuario.id;
  const m = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const salvar = async (ativo: boolean) => {
    const d = { ...f, equipe_id: f.equipe_id || null };
    if (atual) { await api(`/usuarios/${id}`, 'PUT', { ...d, ativo }); mudou(); aoFechar(); feito('Alterações salvas'); return; }
    const p = provisoria(); await api('/usuarios', 'POST', { ...d, id, senha: await derivarSenha(f.email, p) }); mudou(); setSenha(p);
  };
  const { ocupado, erro, submeter } = useEnvio(() => salvar(atual ? !!atual.ativo : true)), des = useEnvio(() => salvar(!atual?.ativo));
  const nova = useEnvio(async () => { const p = provisoria(); await api(`/usuarios/${id}/senha`, 'POST', { senha: await derivarSenha(f.email, p) }); setSenha(p); });
  const e = erro ?? des.erro ?? nova.erro, termo = useEnvio(async () => { await (await import('../pdf.ts')).pdfTermo(atual.nome, s.config); });
  return (
    <Dialogo titulo={senha ? 'Acesso criado' : atual ? atual.nome : 'Adicionar pessoa'} aoFechar={aoFechar}>
      {senha ? <SenhaPronta nome={f.nome} email={f.email} senha={senha} /> : <form className="form" onSubmit={submeter}><div className="grade">
        <Campo rotulo="Nome *" erro={e?.campos.nome} inteiro>{(p) => <input {...p} required value={f.nome} onChange={m('nome')} />}</Campo>
        <Campo rotulo="E-mail *" erro={e?.campos.email} dica={atual ? 'O e-mail de acesso não muda.' : undefined}>{(p) => <input {...p} required type="email" disabled={!!atual} value={f.email} onChange={m('email')} />}</Campo>
        <Campo rotulo="Telefone">{(p) => <input {...p} type="tel" value={f.telefone} onChange={m('telefone')} />}</Campo>
        <Campo rotulo="Acesso">{(p) => <select {...p} disabled={eu} value={f.perfil} onChange={m('perfil')}><option value="tecnico">{s.config.rotulos.tecnico}</option><option value="admin">Administrador</option></select>}</Campo>
        <Campo rotulo="Equipe">{(p) => <select {...p} value={f.equipe_id} onChange={m('equipe_id')}><option value="">Sem equipe</option>{equipes.filter((x) => x.ativo || x.id === f.equipe_id).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>}</Campo>
        {f.perfil === 'admin' && !!s.usuario.ve_dinheiro && <label className="marcar inteiro"><input type="checkbox" disabled={eu} checked={f.ve_dinheiro} onChange={(e) => setF({ ...f, ve_dinheiro: e.target.checked, aprova: e.target.checked && f.aprova })} />Pode ver vendas, contas e estoque da loja</label>}
        {f.perfil === 'admin' && f.ve_dinheiro && !!s.usuario.aprova && <label className="marcar inteiro"><input type="checkbox" disabled={eu} checked={f.aprova} onChange={(e) => setF({ ...f, aprova: e.target.checked })} />Pode aprovar descontos e orçamentos da loja</label>}
      </div>{atual && s.config.rastreio.ativo && <Botao tipo="leve" ocupado={termo.ocupado} onClick={() => termo.submeter()}><FileText size={16} />Termo de localização em PDF</Botao>}{atual && <Aparelhos id={id} />}{(e ?? termo.erro) && <Alerta>{(e ?? termo.erro)!.message}</Alerta>}
        <div className="acoes fixas">{atual && !eu && <><Botao tipo="leve" ocupado={des.ocupado} onClick={() => des.submeter()}>{atual.ativo ? 'Desativar' : 'Reativar'}</Botao><Botao tipo="leve" ocupado={nova.ocupado} onClick={() => nova.submeter()}>Gerar nova senha</Botao></>}<Botao type="submit" ocupado={ocupado}>Salvar</Botao></div></form>}
    </Dialogo>
  );
}

/** A pergunta nasce no fim da janela, atrás do botão fixo: traz para a vista. */
const mostrar = (e: HTMLElement | null) => e?.scrollIntoView({ block: 'center' });
function Aparelhos({ id }: { id: string }) {
  const { dados, erro, recarregar } = useDados<any[]>(`/usuarios/${id}/aparelhos`), [alvo, setAlvo] = useState<any>(null);
  const { ocupado, erro: falha, submeter } = useEnvio(async () => { await api(`/usuarios/${id}/aparelhos/${alvo.id}`, 'PUT', { bloqueado: !alvo.bloqueado_em }); setAlvo(null); await recarregar(); feito(alvo.bloqueado_em ? 'Aparelho liberado' : 'Aparelho bloqueado'); });
  if (erro) return <Alerta>{erro}</Alerta>;
  if (!dados?.length) return null;
  return <section className="aparelhos"><h3>Aparelhos</h3>{falha && <Alerta>{falha.message}</Alerta>}<ul className="fatos">{dados.map((a) => <li key={a.id}><span><strong>{a.nome}</strong><small>{a.este ? 'Este aparelho' : a.bloqueado_em ? `Bloqueado ${quandoFoi(a.bloqueado_em)}` : `${a.conectado ? 'Conectado' : 'Desconectado'}, aberto ${quandoFoi(a.visto_em)}`}</small></span>{!a.este && <Botao tipo="leve" onClick={() => setAlvo(a)}>{a.bloqueado_em ? 'Liberar' : 'Bloquear'}</Botao>}</li>)}</ul>
    {alvo && <div className="aviso confirma" ref={mostrar}><p>{alvo.bloqueado_em ? <>Liberar <strong>{alvo.nome}</strong>? A pessoa poderá entrar nele de novo.</> : <>Bloquear <strong>{alvo.nome}</strong>? Ele sai do sistema na próxima vez que se conectar e não entra mais, nem com a senha certa. Se a senha pode ter sido vista, gere uma nova também.</>}</p><div className="barra"><Botao tipo="leve" onClick={() => setAlvo(null)}>Voltar</Botao><Botao tipo={alvo.bloqueado_em ? 'principal' : 'perigo'} ocupado={ocupado} onClick={() => submeter()}>{alvo.bloqueado_em ? 'Liberar' : 'Bloquear'}</Botao></div></div>}</section>;
}

function FormEquipe({ atual, aoFechar, mudou }: { atual?: any; aoFechar: () => void; mudou: () => void }) {
  const [id] = useState(() => atual?.id ?? crypto.randomUUID()), [nome, setNome] = useState(atual?.nome ?? '');
  const salvar = async (ativo: boolean) => { await (atual ? api(`/equipes/${id}`, 'PUT', { nome, ativo }) : api('/equipes', 'POST', { id, nome })); mudou(); aoFechar(); feito('Equipe salva'); };
  const { ocupado, erro, submeter } = useEnvio(() => salvar(atual ? !!atual.ativo : true)), des = useEnvio(() => salvar(!atual?.ativo));
  return <Dialogo titulo={atual ? 'Editar equipe' : 'Criar equipe'} aoFechar={aoFechar}><form className="form" onSubmit={submeter}><Campo rotulo="Nome da equipe" erro={erro?.campos.nome}>{(p) => <input {...p} required value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>{(erro ?? des.erro) && <Alerta>{(erro ?? des.erro)!.message}</Alerta>}<div className="acoes fixas">{atual && <Botao tipo="leve" ocupado={des.ocupado} onClick={() => des.submeter()}>{atual.ativo ? 'Desativar' : 'Reativar'}</Botao>}<Botao type="submit" ocupado={ocupado}>Salvar</Botao></div></form></Dialogo>;
}

export function Equipe({ s }: { s: Sessao }) {
  const p = useDados<any[]>('/usuarios'), e = useDados<any[]>('/equipes'), [pessoa, setPessoa] = useState<any>(null), [eq, setEq] = useState<any>(null);
  if (p.erro || e.erro) return <Falhou erro={(p.erro ?? e.erro)!} tentar={() => { void p.recarregar(); void e.recarregar(); }} />;
  if (!p.dados || !e.dados) return <Carregando />;
  return (
    <>
      <header className="topo"><h1>Equipe</h1><Botao onClick={() => setPessoa({})}><Plus size={18} />Adicionar pessoa</Botao></header>
      <div className="lista">{p.dados.map((u) => <button key={u.id} className={`linha simples gente${u.ativo ? '' : ' apagada'}`} onClick={() => setPessoa(u)}><Pessoa nome={u.nome} /><span className="quem"><strong>{u.nome}</strong><small>{u.email}</small></span><span className="resp"><span>{u.perfil === 'admin' ? 'Administrador' : s.config.rotulos.tecnico}</span><small>{u.ativo ? u.equipe ?? 'Sem equipe' : 'Sem acesso'}</small></span></button>)}</div>
      <header className="topo menor"><h2>Equipes</h2><Botao tipo="leve" onClick={() => setEq({})}><Plus size={16} />Criar equipe</Botao></header>
      {e.dados.length ? <div className="lista">{e.dados.map((x) => <button key={x.id} className={`linha simples${x.ativo ? '' : ' apagada'}`} onClick={() => setEq(x)}><span className="quem"><strong>{x.nome}</strong><small>{p.dados!.filter((u) => u.equipe_id === x.id && u.ativo).map((u) => u.nome).join(', ') || 'Ninguém ainda'}{x.ativo ? '' : ' (desativada)'}</small></span><Seta /></button>)}</div> : <p className="sub">Use equipes quando duas ou mais pessoas atendem juntas.</p>}
      {pessoa && <FormPessoa s={s} atual={pessoa.id ? pessoa : undefined} equipes={e.dados} aoFechar={() => setPessoa(null)} mudou={p.recarregar} />}
      {eq && <FormEquipe atual={eq.id ? eq : undefined} aoFechar={() => setEq(null)} mudou={() => { void e.recarregar(); void p.recarregar(); }} />}
    </>
  );
}
