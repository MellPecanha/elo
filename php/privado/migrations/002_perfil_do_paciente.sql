-- Data de nascimento e sexo biológico definem o modelo do gêmeo digital.
-- Contas anteriores ficam com NULL e respondem à configuração no próximo acesso.
ALTER TABLE accounts
  ADD COLUMN birth_date CHAR(10) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER name,
  ADD COLUMN sex VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER birth_date;
