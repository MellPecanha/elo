<?php
declare(strict_types=1);
namespace Elo;

/**
 * Porta de exam-review.cjs. As duas versões precisam dar o mesmo parecer;
 * tests/php-review.test.cjs compara os resultados.
 */
final class ExamReview
{
    // Exemplos sintéticos de estrutura documental. Nenhum é registro de paciente.
    private const TRAINING = [
        'report' => [
            'Laudo de exame laboratorial. Hemograma. Resultado hemoglobina g/dL. Hemácias milhões/mm³.',
            'Laboratório de análises. Glicose mg/dL. Resultado da dosagem de glicemia em jejum.',
            'Material soro. Creatinina mg/dL. Ureia mg/dL. Valores de referência.',
            'Hemograma completo. Leucócitos /mm³. Plaquetas /µL. Hematócrito %.',
            'Colesterol total LDL HDL e triglicerídeos mg/dL. Resultados do perfil lipídico.',
            'Sorologia. Material analisado. Resultado não reagente. Antígeno não detectado.',
            'Dosagem de ferritina vitamina B12 TSH. Resultado obtido na amostra.',
            'Glicemia em jejum: 94 mg/dL. Resultado do exame.',
            'Material soro. TGO: 18 U/L. TGP: 20 U/L.',
            'Hemoglobina: 13,8 g/dL. Hematócrito: 41 %.',
            'Sódio: 140 mmol/L. Creatinina: 0,82 mg/dL.',
            'Plaquetas: 210.000 /mm³. TSH: 1,7 mUI/L.',
            'Laudo de ultrassonografia. Achados. Fígado de contornos regulares e dimensões preservadas.',
            'Exame de imagem. Conclusão. Ausência de alterações significativas. Estruturas preservadas.',
            'Radiografia do tórax. Descrição. Campos pulmonares sem opacidades. Silhueta cardíaca preservada.',
            'Ressonância magnética. Impressão diagnóstica. Sinais de alteração de sinal no segmento examinado.',
            'Eletrocardiograma. Conclusão. Ritmo sinusal. Laudo liberado e assinado.',
        ],
        'administrative' => [
            'Comprovante de coleta. Número do protocolo. Local e data do agendamento.',
            'Pedido de exames. Solicito hemograma, glicemia, creatinina e dosagem de colesterol.',
            'Recibo de pagamento. Valor em reais. Taxa do procedimento de imagem.',
            'Guia de autorização de atendimento. Código do convênio. Número da carteira.',
            'Agendamento de consulta. Consultório, dia e hora. Levar documento.',
            'Protocolo para retirada do laudo no laboratório. Resultado disponível no portal.',
            'Solicitação de ultrassonografia. Hipótese clínica e justificativa do pedido.',
            'Orçamento dos exames. Preço e validade da proposta.',
            'Orientações de preparo para coleta de sangue. Jejum e data.',
            'Tabela de valores de referência. Faixas esperadas por idade. Limites de referência.',
            'Modelo de formulário. Preencha o campo de resultado. Aguardando liberação.',
            'Pedido médico. Exames solicitados. Hemograma completo e glicemia em jejum.',
        ],
        'other' => [
            'Contrato de prestação de serviços. Endereço do contratante.',
            'Receita culinária. Ingredientes, medidas e modo de preparo.',
            'Comunicado da escola. Calendário das reuniões e horários.',
            'Nota fiscal de produtos e valor da compra.',
            'Lista de contatos, nome completo e telefone.',
            'Cronograma de atividades e relatório da equipe.',
            'Prescrição de medicamento. Posologia e modo de uso.',
            'Declaração de comparecimento e período de afastamento.',
            'Manual do equipamento. Calibração e especificações técnicas.',
            'Cartão de identificação. Nome, endereço e telefone.',
            'Relato do paciente. Histórico da consulta e encaminhamento.',
            'Formulário de cadastro. Preencha os dados pessoais.',
        ],
    ];

    private const NAME_LABEL = '/(?:^|[|;]\s*|\s{2,})(?:nome\s+(?:completo\s+)?d[oa]\s+)?(?:paciente|benefici[áa]ri[oa])(?:\s*[:=–—-]\s*|\s{2,}|\s*$)/iu';
    private const NEXT_FIELD = '/\s*(?:[|;\t]|\s+(?=(?:data|nasc\.?|idade|sexo|cpf|rg|m[ée]dic[oa]|solicitante|conv[êe]nio|exame|protocolo|coleta|atendimento|registro|resultado|unidade|respons[áa]vel|crm)\b))/iu';
    private const ANALYTE = '/\b(?:hemoglobina(?: glicada)?|hematocrito|hemacias|eritrocitos|leucocitos|plaquetas|glicose|glicemia(?: em jejum)?|ureia|creatinina|colesterol(?: total)?|hdl|ldl|triglicerides|triglicerideos|ferritina|ferro|vitamina [bd]\s*\d*|tsh|t4 livre|tgo|tgp|ast|alt|sodio|potassio|calcio|pcr|proteina c reativa|hiv|sorologia|antigeno|anticorpos?|beta[- ]hcg|sars[- ]cov[- ]2)\b/iu';
    private const UNITS = '/(?:%|(?:mg|mcg|ug|µg|μg|ng|pg|g|mmol|mol|umol|µmol|mui|ui|u|miu|milhoes?)\s*\/\s*(?:dl|ml|l|mm[³3]|µl|ul)|\/\s*(?:mm[³3]|µl|ul)|fl|segundos)\b/iu';
    private const QUALITATIVE = '/^(?:nao (?:reagente|detectad[oa])|reagente|detectad[oa]|positiv[oa]|negativ[oa])\b/u';
    private const ADMINISTRATIVE = '/\b(?:solicitacao|solicitad[oa]s?|solicito|pedido|orcamento|agendamento|protocolo|preparo|objetivo|meta|exemplo de preenchimento|modelo de laudo)\b/u';
    private const REFERENCE = '/\b(?:valor(?:es)? (?:de |da )?referencia|referencia|intervalo de referencia|vr)\b/u';
    private const IMAGING = '/\b(?:ultrassom|ultrassonograf\w*|ecograf\w*|radiograf\w*|ressonancia|tomografia|eletrocardiograma|mamograf\w*|ecocardiograma|raio[s -]*x)\b/u';
    private const FINDINGS = '/^(?:achados|conclusao|impressao(?: diagnostica)?|descricao(?: do exame)?|resultado)\s*[:–—-]\s*/u';
    private const FINDING_LANGUAGE = '/\b(?:preservad[oa]s?|regular(?:es)?|ausencia|ritmo sinusal|opacidades?|nodul[oa]s?|dimensoes|alterac(?:ao|oes)|visualizad[oa]s?|integr[oa]s?|fratura|lesao|ecogenicidade|aspecto habitual|sem sinais)\b/u';

    private static ?array $model = null;
    private static array $vocabulary = [];

    /** \b, \w e \d no JavaScript são ASCII; com /u no PCRE, não. $ precisa ser o fim real. */
    private static function rx(string $pattern): string
    {
        static $cache = [];
        return $cache[$pattern] ??= strtr($pattern, [
            '\b' => '(?:(?<=[A-Za-z0-9_])(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(?=[A-Za-z0-9_]))',
            '\w' => '[A-Za-z0-9_]',
            '\d' => '[0-9]',
        ]) . 'D';
    }

    private static function test(string $pattern, string $value): bool
    {
        return preg_match(self::rx($pattern), $value) === 1;
    }

    private static function find(string $pattern, string $value): ?array
    {
        return preg_match(self::rx($pattern), $value, $m, PREG_OFFSET_CAPTURE) === 1 ? $m[0] : null;
    }

    private static function beforeReference(string $value): string
    {
        return preg_split(self::rx(self::REFERENCE), $value, 2)[0];
    }

    private static function tokens(string $value): array
    {
        $value = Text::fold($value);
        preg_match_all('/[a-z]{3,}/', $value, $m);
        $words = $m[0];
        if (self::test('/\d[0-9.,]*\s*(?:%|(?:[a-zµμ]+)?\s*\/\s*(?:dl|ml|l|mm[3³]|µl|ul)\b)/u', $value)) $words[] = 'medicao_com_unidade';
        return $words;
    }

    private static function classify(string $text): string
    {
        if (self::$model === null) {
            foreach (self::TRAINING as $label => $docs) {
                $words = array_merge(...array_map(self::tokens(...), $docs));
                self::$model[$label] = [array_count_values($words), count($words)];
                self::$vocabulary += array_fill_keys($words, true);
            }
        }
        $words = array_filter(array_unique(self::tokens($text)), fn($w) => isset(self::$vocabulary[$w]));
        $best = -INF;
        $label = 'other';
        if (!$words) return $label;
        foreach (self::$model as $name => [$counts, $total]) {
            $score = 0.0;
            foreach ($words as $w) $score += log((1 + ($counts[$w] ?? 0)) / ($total + count(self::$vocabulary)));
            if ($score > $best) {
                $best = $score;
                $label = $name;
            }
        }
        return $label;
    }

    private static function normalizedName(string $name): string
    {
        return Text::trim(preg_replace(["/[-'’]/u", '/\s+/u'], ' ', Text::fold($name)));
    }

    private static function identity(array $lines, string $patientName): array
    {
        $names = [];
        $incomplete = false;
        foreach ($lines as $i => $line) {
            $section = self::test('/^(?:identificacao|dados|cadastro) (?:do|da) (?:paciente|beneficiari[oa])\s*[:.-]?$/u', Text::fold($lines[$i - 1] ?? ''));
            if ($section) $line = preg_replace('/^nome(?: completo)?[.\s]*:/iu', 'Paciente:', $line);
            preg_match_all(self::rx(self::NAME_LABEL), $line, $labels, PREG_OFFSET_CAPTURE);
            foreach ($labels[0] as $j => [$found, $at]) {
                $start = $at + strlen($found);
                $end = $labels[0][$j + 1][1] ?? strlen($line);
                $value = Text::trim(substr($line, $start, $end - $start));
                if ($value === '') $value = $lines[$i + 1] ?? '';
                $name = Text::trim(preg_split(self::rx(self::NEXT_FIELD), $value, 2)[0]);
                if ($name === '' || Text::length($name) > 100 || !preg_match("/^[\\p{L}\\p{M}.'’ -]+$/Du", $name)
                    || preg_match('/^(?:nome (?:completo|aqui)|n[aã]o informado|desconhecido|identifica[çc][aã]o)$/Diu', $name)) {
                    $incomplete = true;
                    continue;
                }
                $names[self::normalizedName($name)] = $name;
            }
        }
        if (!$names) return ['missing', ''];
        if (count($names) > 1 || $incomplete) return ['ambiguous', ''];
        $documentName = reset($names);
        $found = (string) key($names);
        $expected = self::normalizedName($patientName);
        $a = explode(' ', $found);
        $b = explode(' ', $expected);
        $significant = fn(array $parts) => count(array_filter($parts,
            fn($x) => !in_array($x, ['de', 'da', 'do', 'das', 'dos', 'e'], true) && Text::length($x) > 1 && !str_contains($x, '.')));
        $abbreviated = array_filter($a, fn($x) => str_contains($x, '.') || Text::length($x) === 1 && $x !== 'e');
        if (min($significant($a), $significant($b)) < 2 || $abbreviated) return ['ambiguous', $documentName];
        if ($found === $expected) return ['match', $documentName];
        return [!array_diff($a, $b) || !array_diff($b, $a) ? 'ambiguous' : 'mismatch', $documentName];
    }

    private static function measured(string $line): bool
    {
        $metric = self::find(self::ANALYTE, $line);
        if (!$metric || self::test(self::ADMINISTRATIVE, $line) || self::test(self::REFERENCE, substr($line, 0, $metric[1]))) return false;
        $rest = self::beforeReference(substr($line, $metric[1] + strlen($metric[0])));
        $rest = preg_replace(self::rx('/^[\s.:=–—-]*(?:resultado\b[\s.:=–—-]*)?/u'), '', $rest);
        if (self::test(self::QUALITATIVE, $rest)) return true;
        $number = self::find('/^\d+(?:[.,]\d+)*\s*/u', $rest);
        if (!$number) return false;
        $tail = substr($rest, strlen($number[0]));
        return str_starts_with($tail, '%') || (self::find(self::UNITS, $tail)[1] ?? -1) === 0;
    }

    private static function evidence(array $lines): string
    {
        $context = array_map(Text::fold(...), $lines);
        $first = function (string $pattern, array $items): string {
            foreach ($items as $item) if (self::test($pattern, $item)) return $item;
            return '';
        };
        $labHeading = $first('/^(?:laudo|resultado|exame)s? (?:laboratoria|de analises)/u', $context);
        $examHeading = $first(self::IMAGING, $context);
        if ($first('/^(?:pedido (?:de )?exames?|solicitacao de exame|orcamento|comprovante de |valores de referencia\s*$|tabela de (?:valores|referencia)|modelo de laudo)/u', array_slice($context, 0, 7)) !== '') return '';
        foreach ($lines as $i => $original) {
            $s = $context[$i];
            $prior = $context[$i - 1] ?? '';
            $priorIsHeader = self::test(self::ADMINISTRATIVE, $prior) || self::test(self::REFERENCE, $prior) && !self::measured($prior);
            if (!$priorIsHeader && self::measured($s) && self::classify($labHeading . ' ' . self::beforeReference($s)) === 'report') {
                $at = Text::length(substr($s, 0, self::find(self::ANALYTE, $s)[1]));
                return mb_substr($original, max(0, $at - 35), 260, 'UTF-8');
            }
            if (self::test('/^(?:resultado|dosagem)\s*:/u', $s) && self::test(self::ANALYTE, $prior)
                && !self::test(self::ADMINISTRATIVE, $prior) && !self::test(self::REFERENCE, $prior)) {
                $pair = $prior . ' ' . $s;
                if (self::measured($pair) && self::classify(self::beforeReference($pair)) === 'report') return Text::cut($lines[$i - 1] . ' ' . $original, 260);
            }
            if ($examHeading === '' || !self::test(self::FINDINGS, $s)) continue;
            $inline = preg_replace(self::rx(self::FINDINGS), '', $s);
            $finding = $inline !== '' ? $inline : ($context[$i + 1] ?? '');
            if (Text::length($finding) < 8 || !self::test(self::FINDING_LANGUAGE, $finding) || self::test(self::ADMINISTRATIVE, $finding)
                || self::test(self::REFERENCE, $finding)
                || preg_match('/\?|a preencher|hipotese|avaliar|a esclarecer|aguardando|investigar/', $finding)) continue;
            if (self::classify($examHeading . ' ' . $s . ' ' . $finding) === 'report') {
                return Text::cut($inline !== '' ? $original : $original . ' ' . $lines[$i + 1], 260);
            }
        }
        return '';
    }

    public static function review(string $text, string $patientName): array
    {
        $lines = array_values(array_filter(array_map(Text::trim(...), preg_split('/[\r\n\f]+/', Text::cut($text, 50000))), fn($l) => $l !== ''));
        [$identity, $documentName] = self::identity($lines, $patientName);
        // Um anexo no limite de texto pode ter outras páginas com nomes diferentes.
        if ($identity === 'match' && Text::length($text) >= 50000) $identity = 'ambiguous';
        $evidence = self::evidence($lines);
        $data = $evidence !== '' ? 'found' : ($lines ? 'missing' : 'unreadable');
        $status = $identity === 'mismatch' ? 'mismatch' : ($identity === 'match' && $data === 'found' ? 'compatible' : 'review');
        return compact('status', 'identity', 'data', 'documentName', 'evidence');
    }
}
