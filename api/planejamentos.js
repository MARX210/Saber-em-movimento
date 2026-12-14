// Planejamentos do professor: listar, salvar (criar/atualizar) e excluir.
import { sql, rota, ErroHttp, exigirUsuario, txt, registrar } from '../lib/base.js';

const uuid = v => /^[0-9a-f-]{36}$/i.test(String(v || ''));

export default rota(['GET', 'POST', 'DELETE'], async ({ req, body, query }) => {
  const u = await exigirUsuario(req);

  if (req.method === 'GET') {
    return sql`SELECT id, tipo, titulo, etapa, componente, ano, habilidades, dados, html, gerado_por, atualizado_em
      FROM planejamentos WHERE usuario_id = ${u.id} ORDER BY atualizado_em DESC LIMIT 500`;
  }

  if (req.method === 'DELETE') {
    if (!uuid(query.id)) throw new ErroHttp(400, 'Planejamento inválido.');
    const r = await sql`DELETE FROM planejamentos WHERE id = ${query.id} AND usuario_id = ${u.id} RETURNING titulo`;
    if (!r.length) throw new ErroHttp(404, 'Planejamento não encontrado.');
    await registrar(u.id, 'Excluiu: ' + r[0].titulo);
    return { ok: true };
  }

  // POST: cria ou atualiza
  const tipo = body.tipo === 'revisado' ? 'revisado' : 'novo';
  const titulo = txt(body.titulo, 300) || 'Planejamento sem título';
  const etapa = txt(body.etapa, 80), componente = txt(body.componente, 120), ano = txt(body.ano, 40);
  if (!etapa || !componente || !ano) throw new ErroHttp(400, 'Informe etapa, componente e ano.');
  const habilidades = (Array.isArray(body.habilidades) ? body.habilidades : []).map(c => txt(c, 20)).filter(Boolean).slice(0, 100);
  const dados = body.dados && typeof body.dados === 'object' ? body.dados : {};
  const html = txt(body.html, 400000);
  const geradoPor = body.gerado_por === 'ia' ? 'ia' : 'modelo';
  const versao = txt(body.bncc_versao, 40) || null;
  if (JSON.stringify(dados).length > 400000) throw new ErroHttp(413, 'Planejamento grande demais.');

  if (body.id) {
    if (!uuid(body.id)) throw new ErroHttp(400, 'Planejamento inválido.');
    const r = await sql`UPDATE planejamentos SET tipo=${tipo}, titulo=${titulo}, etapa=${etapa}, componente=${componente}, ano=${ano},
        habilidades=${habilidades}, dados=${dados}, html=${html}, gerado_por=${geradoPor}, bncc_versao=${versao}, atualizado_em=now()
      WHERE id = ${body.id} AND usuario_id = ${u.id} RETURNING id, atualizado_em`;
    if (!r.length) throw new ErroHttp(404, 'Planejamento não encontrado.');
    await registrar(u.id, 'Atualizou: ' + titulo);
    return r[0];
  }
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM planejamentos WHERE usuario_id = ${u.id}`;
  if (n >= 500) throw new ErroHttp(400, 'Limite de 500 planejamentos atingido.');
  const [r] = await sql`INSERT INTO planejamentos (usuario_id, tipo, titulo, etapa, componente, ano, habilidades, dados, html, gerado_por, bncc_versao)
    VALUES (${u.id}, ${tipo}, ${titulo}, ${etapa}, ${componente}, ${ano}, ${habilidades}, ${dados}, ${html}, ${geradoPor}, ${versao})
    RETURNING id, atualizado_em`;
  await registrar(u.id, (tipo === 'revisado' ? 'Salvou plano revisado: ' : 'Salvou: ') + titulo);
  return r;
});
