// Recursos didáticos salvos e histórico de atividades.
// (Juntos numa função só para economizar o limite de funções do plano gratuito da Vercel.)
import { sql, rota, ErroHttp, exigirUsuario, txt, registrar } from '../lib/base.js';

export default rota(['GET', 'POST', 'DELETE'], async ({ req, body, query }) => {
  const u = await exigirUsuario(req);
  const alvo = query.tipo === 'historico' ? 'historico' : 'recursos';

  if (alvo === 'historico') {
    if (req.method === 'GET')
      return sql`SELECT acao, criado_em FROM historico WHERE usuario_id = ${u.id} ORDER BY criado_em DESC LIMIT 30`;
    if (req.method === 'POST') { await registrar(u.id, txt(body.acao, 300)); return { ok: true }; }
    throw new ErroHttp(405, 'Método não permitido.');
  }

  if (req.method === 'GET')
    return sql`SELECT id, tipo, titulo, conteudo, planejamento_id, criado_em FROM recursos
      WHERE usuario_id = ${u.id} ORDER BY criado_em DESC LIMIT 200`;

  if (req.method === 'DELETE') {
    const r = await sql`DELETE FROM recursos WHERE id = ${txt(query.id, 40)} AND usuario_id = ${u.id} RETURNING id`;
    if (!r.length) throw new ErroHttp(404, 'Recurso não encontrado.');
    return { ok: true };
  }

  const tipo = txt(body.tipo, 80), conteudo = txt(body.conteudo, 50000);
  if (!tipo || !conteudo) throw new ErroHttp(400, 'Recurso vazio.');
  const plan = /^[0-9a-f-]{36}$/i.test(String(body.planejamento_id || '')) ? body.planejamento_id : null;
  const [r] = await sql`INSERT INTO recursos (usuario_id, planejamento_id, tipo, titulo, conteudo)
    SELECT ${u.id}, p.id, ${tipo}, ${txt(body.titulo, 300)}, ${conteudo}
    FROM (SELECT ${plan}::uuid AS pid) x LEFT JOIN planejamentos p ON p.id = x.pid AND p.usuario_id = ${u.id}
    RETURNING id`;
  await registrar(u.id, 'Salvou recurso: ' + tipo);
  return r;
});
