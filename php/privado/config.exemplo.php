<?php
// Copie para config.php, preencha e use permissão 600. Nunca envie config.php ao Git.
return [
    'DB_HOST' => 'localhost',
    'DB_NAME' => '',
    'DB_USER' => '',
    'DB_PASSWORD' => '',
    // Endereço público exato, sem barra no final.
    'ELO_ORIGIN' => 'https://elo.mellpecanha.tech',
    // Pasta privada dos anexos. Precisa ficar fora da raiz pública.
    'ELO_STORAGE_DIR' => __DIR__ . '/documentos',
];
