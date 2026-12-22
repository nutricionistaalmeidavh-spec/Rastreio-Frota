import { useState, type ReactNode } from 'react';
import { derivarSenha, SENHA_MINIMA } from '../../../core/senha.ts';
import type { Config } from '../../../core/config.ts';
import { api } from '../api.ts';
import { Alerta, Botao, Campo, Marca, useEnvio } from '../ui.tsx';

export const conferirSenha = (s: string, repetir?: string) => {
  if (s.length < SENHA_MINIMA) throw new Error(`Use uma senha com pelo menos ${SENHA_MINIMA} caracteres.`);
  if (repetir !== undefined && s !== repetir) throw new Error('As duas senhas estão diferentes.');
};

const RUAS = Array.from({ length: 17 }, (_, i) => i * 90 - 360);
/** Entrada do sistema: um trajeto pela cidade, na cor da empresa, ao lado do formulário. */
export const Moldura = ({ children }: { children: ReactNode }) => <main className="entrada">
  <svg className="cidade" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" aria-hidden><g transform="rotate(-17 400 500)">
    <path className="rua" d={RUAS.map((x) => `M${x} -400V1500M-400 ${x}H1300`).join('')} /><path className="avenida" d="M-400 720H1300M450 -400V1500" /><path className="praca" d="M463 373h74v74h-74zM103 193h164v74H103z" />
    <path className="trajeto" pathLength={1} d="M180 810V630H360V450H540V270H630" />
    {[[180, 810], [360, 630], [540, 450], [630, 270]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === 3 ? 19 : 12} className={i === 3 ? 'chegada' : ''} style={{ animationDelay: `${0.15 + i * 0.3}s` }} />)}</g></svg>
  <div className="acesso">{children}</div></main>;

export function Entrar({ marca, primeiro, pronto }: { marca: Config['marca']; primeiro: boolean; pronto: () => void }) {
  const [f, setF] = useState({ codigo: '', nome: '', email: '', senha: '', repetir: '' });
  const m = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const { ocupado, erro, submeter } = useEnvio(async () => {
    if (primeiro) conferirSenha(f.senha, f.repetir);
    const senha = await derivarSenha(f.email, f.senha);
    await (primeiro ? api('/primeiro-acesso', 'POST', { codigo: f.codigo, nome: f.nome, email: f.email, senha }) : api('/entrar', 'POST', { email: f.email, senha }));
    pronto();
  });
  return (
    <Moldura><form className="form" onSubmit={submeter}>
      <Marca marca={marca} />
      <h1>{primeiro ? 'Primeiro acesso' : 'Entrar'}</h1>
      {primeiro && <p>Crie a conta do administrador. O código veio junto com a entrega do sistema.</p>}
      {erro && <Alerta>{erro.message}</Alerta>}
      {primeiro && <>
        <Campo rotulo="Código de primeiro acesso" erro={erro?.campos.codigo}>{(p) => <input {...p} required autoComplete="off" value={f.codigo} onChange={m('codigo')} />}</Campo>
        <Campo rotulo="Seu nome" erro={erro?.campos.nome}>{(p) => <input {...p} required autoComplete="name" value={f.nome} onChange={m('nome')} />}</Campo>
      </>}
      <Campo rotulo="E-mail" erro={erro?.campos.email}>{(p) => <input {...p} required type="email" autoComplete="username" value={f.email} onChange={m('email')} />}</Campo>
      <Campo rotulo="Senha" dica={primeiro ? `Pelo menos ${SENHA_MINIMA} caracteres.` : undefined}>{(p) => <input {...p} required type="password" autoComplete={primeiro ? 'new-password' : 'current-password'} value={f.senha} onChange={m('senha')} />}</Campo>
      {primeiro && <Campo rotulo="Repita a senha">{(p) => <input {...p} required type="password" autoComplete="new-password" value={f.repetir} onChange={m('repetir')} />}</Campo>}
      <Botao type="submit" ocupado={ocupado}>{primeiro ? 'Criar conta e entrar' : 'Entrar'}</Botao>
    </form></Moldura>
  );
}

export function TrocarSenha({ email, obrigatoria, pronto }: { email: string; obrigatoria?: boolean; pronto: () => void }) {
  const [f, setF] = useState({ atual: '', nova: '', repetir: '' });
  const m = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const { ocupado, erro, submeter } = useEnvio(async () => {
    conferirSenha(f.nova, f.repetir);
    await api('/senha', 'POST', { atual: await derivarSenha(email, f.atual), nova: await derivarSenha(email, f.nova) });
    pronto();
  });
  return (
    <form className="form" onSubmit={submeter}>
      {obrigatoria && <p>Você entrou com uma senha provisória. Crie a sua para continuar.</p>}
      {erro && <Alerta>{erro.message}</Alerta>}
      <Campo rotulo={obrigatoria ? 'Senha provisória' : 'Senha atual'} erro={erro?.campos.atual}>{(p) => <input {...p} required type="password" autoComplete="current-password" value={f.atual} onChange={m('atual')} />}</Campo>
      <Campo rotulo="Nova senha" erro={erro?.campos.nova} dica={`Pelo menos ${SENHA_MINIMA} caracteres.`}>{(p) => <input {...p} required type="password" autoComplete="new-password" value={f.nova} onChange={m('nova')} />}</Campo>
      <Campo rotulo="Repita a nova senha">{(p) => <input {...p} required type="password" autoComplete="new-password" value={f.repetir} onChange={m('repetir')} />}</Campo>
      <div className="acoes"><Botao type="submit" ocupado={ocupado}>Salvar senha</Botao></div>
    </form>
  );
}
