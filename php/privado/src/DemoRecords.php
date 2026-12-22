<?php
declare(strict_types=1);
namespace Elo;

/** Prontuário fictício da conta de teste. O conteúdo está em demo/prontuario.json, usado também pela versão Node. */
final class DemoRecords
{
    private static function pdf(array $lines): string
    {
        $content = "BT /F1 12 Tf 36 550 Td 19 TL\n" . implode("\nT* ", array_map(fn($l) => "($l) Tj", $lines)) . "\nET";
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
            '<< /Length ' . strlen($content) . " >>\nstream\n$content\nendstream",
        ];
        $pdf = "%PDF-1.4\n";
        $table = '';
        foreach ($objects as $i => $object) {
            $table .= sprintf("%010d 00000 n \n", strlen($pdf));
            $pdf .= ($i + 1) . " 0 obj\n$object\nendobj\n";
        }
        $start = strlen($pdf);
        $pdf .= "xref\n0 6\n0000000000 65535 f \n{$table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n$start\n%%EOF\n";
        return $pdf;
    }

    public static function make(string $patientName): array
    {
        $demo = json_decode(file_get_contents(dirname(__DIR__) . '/demo/prontuario.json'), true, 512, JSON_THROW_ON_ERROR);
        foreach ($demo['records'] as &$record) {
            $record['date'] ??= Habits::dayOffset($record['offset']);
            $record['approximate'] ??= false;
            $day = implode('/', array_reverse(explode('-', $record['date'])));
            $record['attachments'] = array_map(function (array $file) use ($patientName, $day) {
                $text = strtr(implode("\n", $file['lines']), ['{paciente}' => $patientName, '{data}' => $day]);
                $pdf = str_ends_with($file['name'], '.pdf');
                return ['name' => $file['name'], 'mime' => $pdf ? 'application/pdf' : 'text/plain',
                    'bytes' => $pdf ? self::pdf(explode("\n", $text)) : $text, 'text' => $text];
            }, $record['files']);
        }
        return $demo;
    }
}
