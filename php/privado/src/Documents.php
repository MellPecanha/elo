<?php
declare(strict_types=1);
namespace Elo;

/** Anexos em disco, fora da raiz pública. O nome em disco é só o UUID. */
final class Documents
{
    public function __construct(private string $root) {}

    private function path(string $id): string
    {
        if (!preg_match('/^[a-f0-9-]{36}$/D', $id)) throw new \LogicException('Identificador inválido.');
        return $this->root . '/' . substr($id, 0, 2) . '/' . $id;
    }

    public function write(string $id, string $bytes): void
    {
        $path = $this->path($id);
        $dir = dirname($path);
        if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) throw new \RuntimeException('Pasta de anexos sem escrita.');
        if (@file_put_contents($path, $bytes, LOCK_EX) !== strlen($bytes)) {
            @unlink($path);
            throw new \RuntimeException('Falha ao gravar anexo.');
        }
        chmod($path, 0600);
    }

    public function read(string $id): string
    {
        $bytes = @file_get_contents($this->path($id));
        if ($bytes === false) throw new \RuntimeException('Anexo ausente no armazenamento.');
        return $bytes;
    }

    public function delete(array $ids): void
    {
        foreach ($ids as $id) {
            if (is_file($this->path($id)) && !@unlink($this->path($id))) error_log('Elo: anexo não removido do disco: ' . $id);
        }
    }
}
