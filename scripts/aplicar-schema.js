// Cria as tabelas no Neon. Uso: DATABASE_URL="..." npm run db:schema
import { neon } from '@neondatabase/serverless';
import fs from 'node:fs';
if (!process.env.DATABASE_URL) { console.error('Defina DATABASE_URL'); process.exit(1); }
const sql = neon(process.env.DATABASE_URL);
const texto = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8').replace(/--[^\n]*/g, '');
for (const st of texto.split(';').map(s => s.trim()).filter(Boolean)) await sql.query(st);
console.log('Banco pronto.');
