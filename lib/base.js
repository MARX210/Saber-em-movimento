// Utilitários compartilhados pelas funções da API (Vercel).
import { neon } from '@neondatabase/serverless';
import { SignJWT, jwtVerify } from 'jose';

let _sql;
export const sql = (...a) => {
  if (!_sql) {
    if (!process.env.DATABASE_URL) throw new ErroHttp(500, 'DATABASE_URL não configurada.');
    _sql = neon(process.env.DATABASE_URL);
  }
  return _sql(...a);
};

export class ErroHttp extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

const COOKIE = 'sem_sessao';
const DIAS = 30;
const segredo = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new ErroHttp(500, 'JWT_SECRET precisa ter pelo menos 32 caracteres.');
  return new TextEncoder().encode(s);
};

export async function criarSessao(res, usuario) {
  const token = await new SignJWT({ nome: usuario.nome })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(usuario.id)
    .setIssuedAt()
    .setExpirationTime(`${DIAS}d`)
    .sign(segredo());
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DIAS * 86400}`);
}

export function encerrarSessao(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}

function lerCookie(req) {
  const c = req.headers.cookie || '';
  const m = c.split(/;\s*/).find(x => x.startsWith(COOKIE + '='));
  return m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : null;
}

/** Devolve o id do usuário logado ou lança 401. */
export async function exigirUsuario(req) {
  const t = lerCookie(req);
  if (!t) throw new ErroHttp(401, 'Faça login para continuar.');
  try {
    const { payload } = await jwtVerify(t, segredo());
    const [u] = await sql`SELECT id, nome, email FROM usuarios WHERE id = ${payload.sub}`;
    if (!u) throw new Error('sem usuário');
    return u;
  } catch {
    throw new ErroHttp(401, 'Sua sessão expirou. Entre de novo.');
  }
}

/**
 * Envolve um handler: trata erros, exige JSON em métodos que alteram dados
 * (proteção simples contra CSRF) e impede cache de respostas privadas.
 */
export function rota(metodos, fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      if (!metodos.includes(req.method)) throw new ErroHttp(405, 'Método não permitido.');
      if (req.method !== 'GET' && !String(req.headers['content-type'] || '').includes('application/json'))
        throw new ErroHttp(415, 'Envie os dados em JSON.');
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const out = await fn({ req, res, body, query: req.query || {} });
      if (!res.headersSent) res.status(200).json(out ?? { ok: true });
    } catch (e) {
      const st = e.status || 500;
      if (st === 500) console.error(e);
      if (!res.headersSent) res.status(st).json({ erro: st === 500 && !e.status ? 'Erro inesperado. Tente de novo.' : e.message });
    }
  };
}

// Validação simples de texto
export const txt = (v, max = 5000) => String(v ?? '').trim().slice(0, max);
export const emailValido = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);

/** Bloqueia excesso de tentativas por chave (ex.: e-mail) numa janela de minutos. */
export async function limitarTentativas(chave, max, minutos) {
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM tentativas_acesso
    WHERE chave = ${chave} AND criado_em > now() - make_interval(mins => ${minutos})`;
  if (n >= max) throw new ErroHttp(429, `Muitas tentativas. Espere ${minutos} minutos e tente de novo.`);
  await sql`INSERT INTO tentativas_acesso (chave) VALUES (${chave})`;
  // limpeza ocasional
  if (Math.random() < 0.05) await sql`DELETE FROM tentativas_acesso WHERE criado_em < now() - interval '1 day'`;
}

export async function registrar(usuarioId, acao) {
  await sql`INSERT INTO historico (usuario_id, acao) VALUES (${usuarioId}, ${txt(acao, 300)})`;
}
