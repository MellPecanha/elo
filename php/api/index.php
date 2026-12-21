<?php
declare(strict_types=1);
// Ponto de entrada de /api/*. O código e a configuração ficam em elo-privado,
// procurada nas pastas acima da raiz pública.
ini_set('display_errors', '0');
$private = getenv('ELO_PRIVATE_DIR') ?: null;
for ($dir = dirname(__DIR__, 2), $i = 0; !$private && $i < 4; $i++, $dir = dirname($dir)) {
    if (@is_file($dir . '/elo-privado/config.php')) $private = $dir . '/elo-privado';
}
if (!$private || !is_file($private . '/vendor/autoload.php')) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    error_log('Elo: elo-privado/config.php ou vendor/ não encontrado.');
    exit('{"error":"O Elo está em configuração. Tente novamente mais tarde."}');
}
require $private . '/vendor/autoload.php';
Elo\Api::serve(require $private . '/config.php');
