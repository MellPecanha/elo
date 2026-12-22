-- Fatos antigos podem ter só o ano. Nesse caso, date guarda o dia 1º de janeiro
-- e approximate indica que dia e mês não são conhecidos.
ALTER TABLE records
  ADD COLUMN approximate TINYINT(1) NOT NULL DEFAULT 0 AFTER date;
