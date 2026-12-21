<?php
declare(strict_types=1);
namespace Elo;

use Smalot\PdfParser\Config;
use Smalot\PdfParser\Parser;

/** Leitura de texto sem processos externos. Imagens e PDFs digitalizados seguem para revisão. */
final class ExamText
{
    public const LIMIT = 50000;
    private const PAGES = 12;

    /** @return array{text:string,method:string,complete:bool} */
    public static function read(string $bytes, string $mime): array
    {
        if ($mime === 'text/plain') return self::result($bytes, 'text', true);
        if ($mime !== 'application/pdf') return self::result('', 'unreadable', false);
        try {
            $config = new Config();
            $config->setRetainImageContent(false);
            $config->setDecodeMemoryLimit(32 * 1024 * 1024);
            $pages = (new Parser([], $config))->parseContent($bytes)->getPages();
            $complete = count($pages) <= self::PAGES;
            $text = [];
            foreach (array_slice($pages, 0, self::PAGES) as $page) {
                $content = str_replace("\0", '', mb_scrub($page->getText(), 'UTF-8'));
                if (Text::trim($content) === '') $complete = false;
                $text[] = $content;
            }
            return self::result(implode("\n\n", $text), 'pdf', $complete);
        } catch (\Throwable) {
            return self::result('', 'unreadable', false);
        }
    }

    private static function result(string $text, string $method, bool $complete): array
    {
        $text = Text::trim($text);
        if ($text === '') return ['text' => '', 'method' => 'unreadable', 'complete' => false];
        return ['text' => Text::cut($text, self::LIMIT), 'method' => $method, 'complete' => $complete && Text::length($text) <= self::LIMIT];
    }
}
