<?php
declare(strict_types=1);
namespace Elo;

/** Erro cuja mensagem pode ser mostrada ao paciente. */
final class Failure extends \RuntimeException
{
    public function __construct(public readonly int $status, string $message)
    {
        parent::__construct($message);
    }
}
