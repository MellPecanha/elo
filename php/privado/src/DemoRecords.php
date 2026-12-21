<?php
declare(strict_types=1);
namespace Elo;

/** Prontuário fictício da conta de teste. Mesmo conteúdo de demo-records.cjs. */
final class DemoRecords
{
    private static function text(string $name, array $lines): array
    {
        $text = implode("\n", $lines);
        return ['name' => $name, 'mime' => 'text/plain', 'bytes' => $text, 'text' => $text];
    }

    private static function receipt(string $day): array
    {
        $lines = [
            'Comprovante de coleta',
            'Exemplo ficticio para demonstracao.',
            'Protocolo da coleta: ELO-4827.',
            "Data da coleta: $day.",
            'Local: Unidade Horizonte, sala 3.',
        ];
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
        return ['name' => 'comprovante-coleta.pdf', 'mime' => 'application/pdf', 'bytes' => $pdf, 'text' => implode("\n", $lines)];
    }

    public static function make(string $patientName): array
    {
        $br = fn(int $offset) => implode('/', array_reverse(explode('-', Habits::dayOffset($offset))));
        $event = fn(string $type, string $title, int $offset, string $status, string $note, array $attachments = []) => [
            'type' => $type, 'title' => $title, 'date' => Habits::dayOffset($offset), 'status' => $status,
            'notes' => 'Exemplo fictício. ' . $note, 'attachments' => $attachments,
        ];
        return [
            $event('surgery', 'Artroscopia de joelho', -330, 'finished', 'Procedimento registrado a partir do comprovante de internação.', [
                self::text('comprovante-internacao.txt', [
                    'Comprovante de internação fictício para demonstração.',
                    'Procedimento registrado: artroscopia de joelho.',
                    'Unidade fictícia: Hospital Mirante.',
                    'Protocolo de internação: MIR-2036.',
                    'Data de entrada: ' . $br(-330) . '.',
                ]),
            ]),
            $event('allergy', 'Relato de sensibilidade a adesivo', -240, 'recorded', 'Relato simulado do paciente sobre contato com adesivo de curativo.'),
            $event('medication', 'Medicamento de exemplo A', -90, 'finished', 'O registro anterior foi encerrado na revisão do histórico de medicamentos.'),
            $event('consultation', 'Consulta de acompanhamento', -35, 'finished', 'Atendimento realizado na Unidade Horizonte. O histórico foi revisado durante o encontro.'),
            $event('medication', 'Medicamento de exemplo B', -30, 'active', 'Item listado como em uso na ficha de acompanhamento fictícia.'),
            $event('exam', 'Hemograma de acompanhamento', -8, 'recorded', 'Coleta registrada. O comprovante identifica o protocolo e o local da coleta.', [
                self::receipt($br(-8)),
                self::text('hemograma-exemplo.txt', [
                    'Laudo laboratorial fictício para demonstração',
                    'Paciente: ' . $patientName,
                    'Hemoglobina: 13,8 g/dL',
                    'Hematócrito: 41 %',
                    'Origem: laboratório fictício da Unidade Horizonte.',
                ]),
            ]),
            $event('exam', 'Ultrassonografia agendada', 4, 'pending', 'Exame agendado na Unidade Horizonte. O laudo ainda não foi anexado.'),
            $event('consultation', 'Consulta de retorno', 12, 'pending', 'Retorno agendado. Os detalhes do atendimento constam no comprovante.', [
                self::text('agendamento-retorno.txt', [
                    'Agendamento fictício para demonstração.',
                    'Data do retorno: ' . $br(12) . '.',
                    'Horário do retorno: 14h30.',
                    'Local: Clínica Jardim, consultório 2.',
                    'Protocolo do retorno: JAR-619.',
                ]),
            ]),
        ];
    }
}
