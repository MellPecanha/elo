-- Quem abre um link informa nome e motivo. O registro continua visível para o paciente
-- depois que o link vence ou é encerrado, por isso não depende de history_shares.
CREATE TABLE share_accesses (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  share_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  label VARCHAR(60) NOT NULL,
  name VARCHAR(80) NOT NULL,
  reason VARCHAR(200) NOT NULL,
  created BIGINT NOT NULL,
  KEY access_account (uid, created),
  CONSTRAINT accesses_account FOREIGN KEY (uid) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
