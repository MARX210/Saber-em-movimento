// Cadastro, login, sessão, "esqueci minha senha" e direitos LGPD (exportar e excluir dados).
// Uma só função com ?acao=..., para caber no limite de funções do plano gratuito da Vercel.
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { sql, rota, ErroHttp, criarSessao, encerrarSessao, exigirUsuario, txt, emailValido, limitarTentativas, registrar } from '../lib/base.js';

const hashCodigo = c => crypto.createHmac('sha256', process.env.JWT_SECRET || '').update(c).digest('hex');
const emailConfigurado = () => !!(process.env.SMTP_USER && process.env.SMTP_PASS);

async function enviarCodigo(para, nome, codigo) {
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
  await t.sendMail({
    from: process.env.SMTP_FROM || `Saber em Movimento <${process.env.SMTP_USER}>`,
    to: para,
    subject: `Seu código: ${codigo}`,
    text: `Olá, ${nome}.\n\nSeu código para criar uma nova senha no Saber em Movimento é ${codigo}.\nEle vale por 15 minutos e só pode ser usado uma vez.\n\nSe não foi você, ignore este e-mail.`
  });
}

export default rota(['GET', 'POST'], async ({ req, res, body, query }) => {
  const acao = query.acao;

  if (req.method === 'GET' && acao === 'eu') {
    const u = await exigirUsuario(req);
    return { usuario: u, recursos: { ia: !!process.env.GROQ_API_KEY, email: emailConfigurado() } };
  }

  if (req.method === 'GET' && acao === 'exportar') {
    const u = await exigirUsuario(req);
    const [planejamentos, autores, recursos, historico] = await Promise.all([
      sql`SELECT tipo, titulo, etapa, componente, ano, habilidades, dados, html, criado_em, atualizado_em FROM planejamentos WHERE usuario_id = ${u.id}`,
      sql`SELECT nome, obra, ano, contribuicao, verificado, fonte_verificacao, criado_em FROM autores WHERE usuario_id = ${u.id}`,
      sql`SELECT tipo, titulo, conteudo, criado_em FROM recursos WHERE usuario_id = ${u.id}`,
      sql`SELECT acao, criado_em FROM historico WHERE usuario_id = ${u.id} ORDER BY criado_em DESC`
    ]);
    const [perfil] = await sql`SELECT nome, email, aceite_lgpd_em, criado_em FROM usuarios WHERE id = ${u.id}`;
    return { exportado_em: new Date().toISOString(), perfil, planejamentos, autores, recursos, historico };
  }

  if (req.method !== 'POST') throw new ErroHttp(405, 'Método não permitido.');

  if (acao === 'cadastro') {
    const nome = txt(body.nome, 120), email = txt(body.email, 254).toLowerCase(), senha = String(body.senha || '');
    if (nome.length < 2) throw new ErroHttp(400, 'Informe seu nome.');
    if (!emailValido(email)) throw new ErroHttp(400, 'E-mail inválido.');
    if (senha.length < 8) throw new ErroHttp(400, 'A senha precisa ter pelo menos 8 caracteres.');
    if (!body.aceite) throw new ErroHttp(400, 'É preciso aceitar a política de privacidade.');
    await limitarTentativas('cadastro:' + email, 5, 60);
    const hash = await bcrypt.hash(senha, 10);
    const r = await sql`INSERT INTO usuarios (nome, email, senha_hash) VALUES (${nome}, ${email}, ${hash})
      ON CONFLICT DO NOTHING RETURNING id, nome, email`;
    if (!r.length) throw new ErroHttp(409, 'Já existe uma conta com este e-mail.');
    await criarSessao(res, r[0]);
    await registrar(r[0].id, 'Criou a conta');
    return { usuario: r[0] };
  }

  if (acao === 'entrar') {
    const email = txt(body.email, 254).toLowerCase(), senha = String(body.senha || '');
    await limitarTentativas('login:' + email, 8, 15);
    const [u] = await sql`SELECT id, nome, email, senha_hash FROM usuarios WHERE lower(email) = ${email}`;
    if (!u || !(await bcrypt.compare(senha, u.senha_hash))) throw new ErroHttp(401, 'E-mail ou senha incorretos.');
    await criarSessao(res, u);
    return { usuario: { id: u.id, nome: u.nome, email: u.email } };
  }

  if (acao === 'sair') { encerrarSessao(res); return { ok: true }; }

  if (acao === 'esqueci') {
    const email = txt(body.email, 254).toLowerCase();
    if (!emailValido(email)) throw new ErroHttp(400, 'E-mail inválido.');
    if (!emailConfigurado()) throw new ErroHttp(503, 'O envio de e-mail ainda não foi configurado no sistema.');
    await limitarTentativas('esqueci:' + email, 3, 15);
    const [u] = await sql`SELECT id, nome, email FROM usuarios WHERE lower(email) = ${email}`;
    if (u) {
      const codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      await sql`UPDATE codigos_recuperacao SET usado_em = now() WHERE usuario_id = ${u.id} AND usado_em IS NULL`;
      await sql`INSERT INTO codigos_recuperacao (usuario_id, codigo_hash, expira_em)
        VALUES (${u.id}, ${hashCodigo(codigo)}, now() + interval '15 minutes')`;
      await enviarCodigo(u.email, u.nome, codigo);
    }
    // Mesma resposta exista ou não a conta (não revela quem é cadastrado).
    return { ok: true, mensagem: 'Se o e-mail estiver cadastrado, o código chega em instantes.' };
  }

  if (acao === 'redefinir') {
    const email = txt(body.email, 254).toLowerCase(), codigo = txt(body.codigo, 6), senha = String(body.senha || '');
    if (senha.length < 8) throw new ErroHttp(400, 'A nova senha precisa ter pelo menos 8 caracteres.');
    await limitarTentativas('redefinir:' + email, 10, 15);
    const [c] = await sql`SELECT c.id, c.codigo_hash, c.tentativas, u.id AS uid, u.nome, u.email
      FROM codigos_recuperacao c JOIN usuarios u ON u.id = c.usuario_id
      WHERE lower(u.email) = ${email} AND c.usado_em IS NULL AND c.expira_em > now()
      ORDER BY c.criado_em DESC LIMIT 1`;
    if (!c || c.tentativas >= 5) throw new ErroHttp(400, 'Código inválido ou vencido. Peça um novo.');
    const ok = crypto.timingSafeEqual(Buffer.from(c.codigo_hash), Buffer.from(hashCodigo(codigo)));
    if (!ok) {
      await sql`UPDATE codigos_recuperacao SET tentativas = tentativas + 1 WHERE id = ${c.id}`;
      throw new ErroHttp(400, 'Código incorreto.');
    }
    const hash = await bcrypt.hash(senha, 10);
    await sql`UPDATE usuarios SET senha_hash = ${hash}, atualizado_em = now() WHERE id = ${c.uid}`;
    await sql`UPDATE codigos_recuperacao SET usado_em = now() WHERE id = ${c.id}`;
    await criarSessao(res, { id: c.uid, nome: c.nome });
    await registrar(c.uid, 'Redefiniu a senha');
    return { usuario: { id: c.uid, nome: c.nome, email: c.email } };
  }

  if (acao === 'excluir-conta') {
    const u = await exigirUsuario(req);
    const [r] = await sql`SELECT senha_hash FROM usuarios WHERE id = ${u.id}`;
    if (!(await bcrypt.compare(String(body.senha || ''), r.senha_hash))) throw new ErroHttp(401, 'Senha incorreta.');
    await sql`DELETE FROM usuarios WHERE id = ${u.id}`; // apaga tudo em cascata
    encerrarSessao(res);
    return { ok: true };
  }

  throw new ErroHttp(400, 'Ação desconhecida.');
});
