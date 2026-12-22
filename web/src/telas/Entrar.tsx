import { useState } from 'react';
import { derivarSenha, SENHA_MINIMA } from '../../../core/senha.ts';
import type { Config } from '../../../core/config.ts';
import { api } from '../api.ts';
import { Alerta, Botao, Campo, Marca, useEnvio } from '../ui.tsx';

export const conferirSenha = (s: string, repetir?: string) => {
  if (s.length < SENHA_MINIMA) throw new Error(`Use uma senha com pelo menos ${SENHA_MINIMA} caracteres.`);
  if (repetir !== undefined && s !== repetir) throw new Error('As duas senhas estão diferentes.');
};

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
    <main className="entrada"><form className="cartao vidro" onSubmit={submeter}>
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
    </form></main>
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
