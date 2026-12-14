-- Saber em Movimento — banco de dados (Neon PostgreSQL)
-- Pode ser executado mais de uma vez: só cria o que ainda não existe.
-- A BNCC e os municípios ficam em /public/data (arquivos versionados, com fonte e versão).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Professores
CREATE TABLE IF NOT EXISTS usuarios (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome            text        NOT NULL CHECK (char_length(nome) BETWEEN 2 AND 120),
  email           text        NOT NULL,
  senha_hash      text        NOT NULL,
  aceite_lgpd_em  timestamptz NOT NULL DEFAULT now(),
  criado_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS usuarios_email_uk ON usuarios (lower(email));

-- Códigos de "esqueci minha senha" (guardados só como hash, valem 15 minutos, uso único)
CREATE TABLE IF NOT EXISTS codigos_recuperacao (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id   uuid        NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  codigo_hash  text        NOT NULL,
  tentativas   int         NOT NULL DEFAULT 0,
  expira_em    timestamptz NOT NULL,
  usado_em     timestamptz,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS codigos_usuario_idx ON codigos_recuperacao (usuario_id, criado_em DESC);

-- Planejamentos: criados do zero ('novo') ou revisados a partir de um texto pronto ('revisado')
CREATE TABLE IF NOT EXISTS planejamentos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id     uuid        NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo           text        NOT NULL DEFAULT 'novo' CHECK (tipo IN ('novo','revisado')),
  titulo         text        NOT NULL CHECK (char_length(titulo) <= 300),
  etapa          text        NOT NULL,
  componente     text        NOT NULL,
  ano            text        NOT NULL,
  habilidades    text[]      NOT NULL DEFAULT '{}',   -- códigos BNCC escolhidos (para buscas e relatórios)
  dados          jsonb       NOT NULL DEFAULT '{}',   -- respostas do professor (tema, realidade, diagnóstico...)
  html           text        NOT NULL DEFAULT '',     -- documento final editado
  bncc_versao    text,                                -- versão da base usada (registro da origem)
  gerado_por     text        NOT NULL DEFAULT 'modelo' CHECK (gerado_por IN ('modelo','ia')),
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS planejamentos_usuario_idx ON planejamentos (usuario_id, atualizado_em DESC);
CREATE INDEX IF NOT EXISTS planejamentos_pasta_idx   ON planejamentos (usuario_id, componente, ano);

-- Autores que o professor acrescenta à própria biblioteca
CREATE TABLE IF NOT EXISTS autores (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id          uuid        NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome                text        NOT NULL CHECK (char_length(nome) BETWEEN 2 AND 160),
  obra                text        NOT NULL CHECK (char_length(obra) BETWEEN 2 AND 300),
  ano                 int         CHECK (ano BETWEEN 1000 AND 2100),
  contribuicao        text        NOT NULL DEFAULT '',
  verificado          boolean     NOT NULL DEFAULT false,
  fonte_verificacao   text,       -- ex.: link do registro no Open Library
  criado_em           timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS autores_usuario_nome_uk ON autores (usuario_id, lower(nome));

-- Recursos didáticos salvos (texto, exercícios, rubrica...)
CREATE TABLE IF NOT EXISTS recursos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id       uuid        NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  planejamento_id  uuid        REFERENCES planejamentos(id) ON DELETE SET NULL,
  tipo             text        NOT NULL,
  titulo           text        NOT NULL DEFAULT '',
  conteudo         text        NOT NULL,
  criado_em        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recursos_usuario_idx ON recursos (usuario_id, criado_em DESC);

-- Histórico de atividades do professor
CREATE TABLE IF NOT EXISTS historico (
  id          bigserial PRIMARY KEY,
  usuario_id  uuid        NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  acao        text        NOT NULL CHECK (char_length(acao) <= 300),
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS historico_usuario_idx ON historico (usuario_id, criado_em DESC);

-- Controle do uso diário da IA gratuita (para não estourar o limite do plano grátis)
CREATE TABLE IF NOT EXISTS uso_ia (
  usuario_id  uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  dia         date NOT NULL DEFAULT current_date,
  chamadas    int  NOT NULL DEFAULT 0,
  PRIMARY KEY (usuario_id, dia)
);

-- Tentativas de login/recuperação por e-mail (proteção contra força bruta)
CREATE TABLE IF NOT EXISTS tentativas_acesso (
  chave      text        NOT NULL,   -- e-mail em minúsculas + tipo
  criado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tentativas_idx ON tentativas_acesso (chave, criado_em DESC);
