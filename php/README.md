# Elo em PHP para hospedagem compartilhada

API em PHP 8.3 com MySQL. Não usa Node, processos externos nem tarefas permanentes no servidor. O Node é necessário apenas para gerar o pacote no computador.

| Caminho | Conteúdo |
| --- | --- |
| `api/index.php` | Ponto de entrada de `/api/*`. Vai para a raiz pública |
| `publico.htaccess` | Modelo do `.htaccess`. O build preenche o endereço e os hashes da CSP |
| `privado/` | Código, dependências, migrations e configuração. Fica fora da raiz pública |
| `teste/` | Apache, PHP 8.3 e MySQL em contêineres para uso local |

## Rodar localmente

```sh
composer install --no-dev --working-dir=php/privado
npm run build:hostgator
docker compose -p elo-local -f php/teste/compose.yml up -d --build --wait
```

Abra http://127.0.0.1:8095. Os dados são temporários. Depois de alterar o código, gere o pacote novamente e recrie os contêineres com `--force-recreate`.

Para testar e encerrar:

```sh
ELO_PHP_URL=http://127.0.0.1:8095 node --test tests/php-api.test.cjs
docker compose -p elo-local -f php/teste/compose.yml down
```

## Publicar na HostGator

1. Execute `npm run build:hostgator`. O pacote fica em `dist/hostgator`.
2. No cPanel, crie o subdomínio `elo.mellpecanha.tech`, anote a raiz dele, selecione PHP 8.3 e ative o SSL. Confirme que `pdo_mysql` e `mbstring` estão ativas.
3. Crie o banco e o usuário MySQL e associe os dois com todos os privilégios.
4. No phpMyAdmin, selecione o banco e importe os arquivos de `elo-privado/migrations` em ordem numérica, cada um uma única vez.
5. Envie `elo-privado.zip` para `/home/USUARIO` e extraia. A pasta `elo-privado` precisa ficar em uma das quatro pastas acima da raiz do subdomínio, fora de `public_html`.
6. Copie `config.exemplo.php` para `config.php`, preencha os valores e aplique a permissão 600. Em `elo-privado`, aplique 700.
7. Envie `publico.zip` para a raiz do subdomínio, extraia e apague o arquivo `.zip`. Confira se `.htaccess` e `api/.user.ini` foram extraídos.

Nas atualizações, faça backup do banco e importe primeiro as migrations novas. Depois, substitua os arquivos públicos, `demo/`, `src/` e `vendor/` e preserve `config.php` e `documentos/`. O backup precisa incluir o banco e a pasta `documentos/`.

## Diferenças em relação ao servidor Node

- Fotos e PDFs digitalizados seguem para revisão, sem OCR. PDFs com texto são lidos em PHP.
- As senhas usam bcrypt. Contas do SQLite local não são migradas.
- A sessão guarda no banco apenas o hash do token.
- `exam-review.cjs` e `privado/src/ExamReview.php` precisam mudar juntos. `tests/php-review.test.cjs` compara os pareceres.
