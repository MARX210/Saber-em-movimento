// Biblioteca pessoal de autores, com verificação automática e gratuita da obra
// (Open Library e, se não achar, Google Books). Nada é inventado: sem registro, fica "a verificar".
import { sql, rota, ErroHttp, exigirUsuario, txt, registrar } from '../lib/base.js';

async function buscarJson(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'SaberEmMovimento/1.0' } });
    return r.ok ? await r.json() : null;
  } catch { return null; } finally { clearTimeout(t); }
}

async function verificarObra(nome, obra) {
  const q = new URLSearchParams({ author: nome, title: obra, limit: '1', fields: 'key,title,author_name' });
  const ol = await buscarJson('https://openlibrary.org/search.json?' + q);
  if (ol?.numFound > 0 && ol.docs?.[0]?.key) return 'https://openlibrary.org' + ol.docs[0].key;
  const gq = encodeURIComponent(`intitle:${obra} inauthor:${nome}`);
  const gb = await buscarJson(`https://www.googleapis.com/books/v1/volumes?q=${gq}&maxResults=1`);
  if (gb?.totalItems > 0 && gb.items?.[0]?.volumeInfo?.infoLink) return gb.items[0].volumeInfo.infoLink;
  return null;
}

export default rota(['GET', 'POST', 'DELETE'], async ({ req, body, query }) => {
  const u = await exigirUsuario(req);

  if (req.method === 'GET') {
    return sql`SELECT id, nome, obra, ano, contribuicao, verificado, fonte_verificacao FROM autores
      WHERE usuario_id = ${u.id} ORDER BY nome`;
  }

  if (req.method === 'DELETE') {
    const r = await sql`DELETE FROM autores WHERE id = ${txt(query.id, 40)} AND usuario_id = ${u.id} RETURNING nome`;
    if (!r.length) throw new ErroHttp(404, 'Autor não encontrado.');
    return { ok: true };
  }

  const nome = txt(body.nome, 160), obra = txt(body.obra, 300), contribuicao = txt(body.contribuicao, 1000);
  const ano = body.ano ? Number(body.ano) : null;
  if (nome.length < 2 || obra.length < 2) throw new ErroHttp(400, 'Preencha nome e obra.');
  if (ano !== null && !(Number.isInteger(ano) && ano >= 1000 && ano <= 2100)) throw new ErroHttp(400, 'Ano inválido.');
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM autores WHERE usuario_id = ${u.id}`;
  if (n >= 300) throw new ErroHttp(400, 'Limite de 300 autores atingido.');

  const fonte = await verificarObra(nome, obra);
  const r = await sql`INSERT INTO autores (usuario_id, nome, obra, ano, contribuicao, verificado, fonte_verificacao)
    VALUES (${u.id}, ${nome}, ${obra}, ${ano}, ${contribuicao}, ${!!fonte}, ${fonte})
    ON CONFLICT DO NOTHING RETURNING id, nome, obra, ano, contribuicao, verificado, fonte_verificacao`;
  if (!r.length) throw new ErroHttp(409, 'Esse autor já está na sua biblioteca.');
  await registrar(u.id, 'Adicionou autor: ' + nome);
  return r[0];
});
