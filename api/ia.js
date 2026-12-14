// IA gratuita (Groq) só para ESCREVER textos. Habilidades da BNCC e referências nunca vêm da IA:
// elas são escolhidas por regra na base oficial e chegam aqui prontas. Se a IA falhar ou o limite
// diário acabar, a resposta é 503 e o app usa os modelos de texto do próprio sistema.
import { sql, rota, ErroHttp, exigirUsuario, txt } from '../lib/base.js';

const MODELOS = [process.env.GROQ_MODEL, 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'qwen/qwen3-32b'].filter(Boolean);
const LIMITE_DIA = Number(process.env.IA_LIMITE_DIA || 25);

const REGRAS = `Você é a inteligência pedagógica do "Saber em Movimento", que apoia professores da Educação Básica no Brasil.
Escreva em português do Brasil, claro e prático, para o professor aplicar em sala.
Metodologia obrigatória, em cinco movimentos: realidade concreta → problematização → conhecimento sistematizado → ampliação (local, regional, nacional, global) → intervenção na realidade.
Regras:
- Use SOMENTE os códigos da BNCC e os autores que vierem na entrada. Nunca invente códigos, autores, obras, citações ou dados.
- Parta da realidade local informada (município, comunidade, problemas, saberes).
- Diferencie atividades conforme o diagnóstico da turma, sem rotular estudantes.
- Não cite nomes de estudantes nem diagnósticos.
- O professor decide: escreva como proposta editável.
Responda APENAS com um objeto JSON válido, sem texto fora dele.`;

const FORMATOS = {
  plano: `{"justificativa": "2 parágrafos curtos", "objetivos": ["4 a 6 objetivos começando com verbo no infinitivo"], "conteudos": ["4 a 6 itens"], "metodologia": "1 parágrafo com os 5 movimentos aplicados ao tema e à turma", "atividades": ["exatamente N itens, um por aula, no formato 'Aula X – ...'"], "recursos": "1 frase", "avaliacao": "1 parágrafo", "intervencao": "1 parágrafo com recomposição e aprofundamento"}`,
  recurso: `{"texto": "o recurso completo, pronto para imprimir, com quebras de linha \\n"}`,
  revisao: `{"pontos_fortes": ["2 a 4 itens"], "melhorias": ["3 a 6 sugestões concretas, citando o trecho do plano a que se referem"], "coerencia": "1 parágrafo avaliando se objetivos, metodologia e avaliação conversam entre si"}`
};

async function chamarGroq(modelo, mensagens) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify({ model: modelo, messages: mensagens, temperature: 0.5, max_tokens: 2500, response_format: { type: 'json_object' } })
    });
    if (r.status === 404 || r.status === 400) return { trocar: true };
    if (r.status === 429) return { limite: true };
    if (!r.ok) return { trocar: true };
    const j = await r.json();
    return { texto: j.choices?.[0]?.message?.content || '' };
  } catch { return { trocar: true }; } finally { clearTimeout(t); }
}

export const config = { maxDuration: 30 };

export default rota(['POST'], async ({ req, body }) => {
  const u = await exigirUsuario(req);
  if (!process.env.GROQ_API_KEY) throw new ErroHttp(503, 'IA não configurada.');
  const tipo = body.tipo;
  if (!FORMATOS[tipo]) throw new ErroHttp(400, 'Tipo inválido.');

  const [{ chamadas }] = await sql`INSERT INTO uso_ia (usuario_id) VALUES (${u.id})
    ON CONFLICT (usuario_id, dia) DO UPDATE SET chamadas = uso_ia.chamadas + 1 RETURNING chamadas`;
  if (chamadas > LIMITE_DIA) throw new ErroHttp(503, 'Limite diário da IA atingido. Usei o modelo do sistema.');

  const entrada = txt(JSON.stringify(body.entrada || {}), 12000);
  let formato = FORMATOS[tipo];
  if (tipo === 'plano') formato = formato.replace('exatamente N', 'exatamente ' + Math.min(12, Math.max(1, Number(body.aulas) || 4)));
  const msgs = [
    { role: 'system', content: REGRAS },
    { role: 'user', content: `Tarefa: ${tipo === 'plano' ? 'escrever as partes de texto de um planejamento' : tipo === 'recurso' ? 'criar o recurso didático "' + txt(body.recurso, 80) + '"' : 'fazer a leitura pedagógica de um planejamento que o professor já escreveu'}.\nEntrada (JSON):\n${entrada}\n\nFormato da resposta:\n${formato}` }
  ];

  for (const m of MODELOS) {
    const r = await chamarGroq(m, msgs);
    if (r.limite) break;
    if (r.trocar) continue;
    try {
      const j = JSON.parse(r.texto.replace(/^```(json)?|```$/g, '').trim());
      return { modelo: m, resultado: j };
    } catch { continue; }
  }
  throw new ErroHttp(503, 'IA indisponível agora. Usei o modelo do sistema.');
});
