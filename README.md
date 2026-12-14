# Saber em Movimento

**Do chão da escola ao conhecimento universal.**

Plataforma de inteligência pedagógica para professores da Educação Básica. O professor parte da realidade dos estudantes, e o sistema ajuda a alinhar o planejamento à BNCC, fundamentar com autores, gerar o plano e os recursos didáticos, e revisar planejamentos que já estão escritos.

## O que o sistema faz

- **Novo planejamento** em 5 etapas: dados, realidade local, diagnóstico da turma, BNCC e autores, plano.
- **Revisar um plano pronto:** confere os códigos da BNCC, aponta o que falta e sugere ajustes sem apagar o texto do professor.
- **BNCC completa** com o texto oficial (MEC, 2018), com fonte e versão. Os códigos são conferidos por regra, nunca pela IA.
- **Município da escola:** dados públicos do IBGE e do INEP para os 5.571 municípios.
- **Autores próprios**, conferidos em catálogos abertos (Open Library e Google Books).
- **IA gratuita (Groq)** só para escrever os textos. Sem chave ou sem limite, o sistema usa os próprios modelos de texto.
- **Projetos:** salvar, abrir, duplicar, excluir e exportar em PDF ou Word.
- **LGPD:** não pede dados de estudantes, avisa quando o texto cita nome ou diagnóstico, oferece política de privacidade, baixar dados e excluir conta.

## Estrutura

```
public/            app (mobile first)
  index.html
  data/bncc.json         BNCC oficial (pacote @bncc/dados, versão dados-2026.08)
  data/municipios.json   municípios (IBGE/INEP, pacote municipios-br)
api/               funções da Vercel
  auth.js          cadastro, login, esqueci a senha, exportar e excluir conta
  planejamentos.js
  autores.js       com verificação em catálogos abertos
  recursos.js      recursos didáticos e histórico
  ia.js            IA gratuita (Groq) com reserva automática
lib/base.js        banco, sessão, validação e limites
db/schema.sql      tabelas do banco (Neon PostgreSQL)
```

## Como publicar (passo a passo)

### 1. Banco de dados (Neon)

O projeto **saber-em-movimento** já foi criado no Neon (região São Paulo) com todas as tabelas.

Para criar em outro banco, rode o arquivo `db/schema.sql` no SQL Editor do Neon, ou rode `DATABASE_URL="..." npm run db:schema`.

### 2. Vercel

1. Em vercel.com, clique em **Add New → Project** e importe o repositório **Saber-em-movimento**.
2. Em **Framework Preset**, escolha **Other**. Não mude mais nada.
3. Em **Environment Variables**, adicione:
   - `DATABASE_URL`: no Neon, abra o projeto **saber-em-movimento**, clique em **Connect** e copie a conexão.
   - `JWT_SECRET`: um texto aleatório com pelo menos 32 caracteres.
4. Clique em **Deploy**.

### 3. IA gratuita (opcional)

1. Crie uma conta em console.groq.com e gere uma chave de API.
2. Na Vercel, adicione a variável `GROQ_API_KEY` e faça um novo deploy.
3. O limite padrão é de 25 usos de IA por professor por dia. Para mudar, use a variável `IA_LIMITE_DIA`.

### 4. "Esqueci minha senha" por e-mail (opcional)

1. No Gmail, crie uma **senha de app** (Conta Google → Segurança → Senhas de app).
2. Na Vercel, adicione `SMTP_USER` (o e-mail) e `SMTP_PASS` (a senha de app) e faça um novo deploy.

No Perfil do app, a seção **Como o sistema funciona** mostra o que está ativo.

## Segurança

- Senhas guardadas com bcrypt. Login por cookie HttpOnly.
- Limite de tentativas de login e de recuperação de senha.
- Código de recuperação com 15 minutos de validade e uso único.
- Cada professor só acessa os próprios dados.
- Nenhuma chave de API fica no navegador.
