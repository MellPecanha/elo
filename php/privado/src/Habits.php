<?php
declare(strict_types=1);
namespace Elo;

use DateTimeImmutable;

/** Mesmas regras de validateHabits e makeDemo em data.js. */
final class Habits
{
    private const MISSIONS = ['walk', 'water', 'pause'];

    public static function dayOffset(int $days): string
    {
        return (new DateTimeImmutable('today 12:00'))->modify(sprintf('%+d days', $days))->format('Y-m-d');
    }

    /** Limite para recusar datas de nascimento digitadas com o ano errado. */
    public static function oldestBirth(): string
    {
        return ((int) date('Y') - 130) . '-01-01';
    }

    public static function isDate(mixed $value): bool
    {
        return is_string($value) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $m) === 1
            && checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
    }

    private static function reject(): never
    {
        throw new Failure(400, 'Dados de hábitos inválidos.');
    }

    private static function date(mixed $value): string
    {
        return self::isDate($value) ? $value : self::reject();
    }

    private static function number(mixed $value, float $min, float $max, bool $integer = false): int|float
    {
        if (is_string($value)) {
            $value = str_replace(',', '.', trim($value));
            if (!is_numeric($value)) self::reject();
            $value = (float) $value;
        }
        if (!is_int($value) && !is_float($value) || $value < $min || $value > $max) self::reject();
        if ($integer && floor((float) $value) !== (float) $value) self::reject();
        return $integer ? (int) $value : $value;
    }

    private static function label(mixed $value, int $max): string
    {
        $value = is_string($value) ? Text::trim($value) : '';
        return $value !== '' && Text::length($value) <= $max ? $value : self::reject();
    }

    public static function validate(mixed $state): array
    {
        $profile = $state->profile ?? null;
        if (!is_object($state) || !is_object($profile) || !is_bool($profile->demo ?? null) || !is_array($state->records ?? null)
            || !is_array($state->reminders ?? null) || !is_object($state->completed ?? null)) self::reject();
        $records = [];
        foreach ($state->records as $r) {
            if (!is_object($r)) self::reject();
            $date = self::date($r->date ?? null);
            if (isset($records[$date])) self::reject();
            $pulse = $r->pulse ?? null;
            $records[$date] = [
                'date' => $date,
                'steps' => self::number($r->steps ?? null, 0, 100000, true),
                'sleep' => self::number($r->sleep ?? null, 0, 24),
                'water' => self::number($r->water ?? null, 0, 20),
                'mood' => self::number($r->mood ?? null, 1, 5, true),
                'pulse' => $pulse === null || $pulse === '' ? null : self::number($pulse, 1, 999, true),
            ];
        }
        ksort($records, SORT_STRING);
        $reminders = [];
        foreach ($state->reminders as $item) {
            $id = $item->id ?? null;
            if (!is_object($item) || !is_string($id) || $id === '' || !is_bool($item->enabled ?? null)
                || !is_string($item->time ?? null) || !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/D', $item->time)
                || in_array($id, array_column($reminders, 'id'), true)) self::reject();
            $reminders[] = ['title' => self::label($item->title ?? null, 80), 'time' => $item->time, 'id' => $id, 'enabled' => $item->enabled];
        }
        $completed = [];
        foreach (get_object_vars($state->completed) as $date => $keys) {
            self::date((string) $date);
            if (!is_array($keys)) self::reject();
            foreach ($keys as $key) if (!in_array($key, self::MISSIONS, true)) self::reject();
            $completed[$date] = array_values(array_unique($keys));
        }
        return [
            'records' => array_values($records),
            'profile' => [
                'name' => self::label($profile->name ?? null, 60),
                'goalSteps' => self::number($profile->goalSteps ?? null, 1, 100000, true),
                'goalSleep' => self::number($profile->goalSleep ?? null, PHP_FLOAT_MIN, 24),
                'goalWater' => self::number($profile->goalWater ?? null, PHP_FLOAT_MIN, 20),
                'demo' => $profile->demo,
            ],
            'reminders' => $reminders,
            'completed' => (object) $completed,
        ];
    }

    /** Quatro semanas fictícias para a conta de teste. */
    public static function demo(string $name): array
    {
        $records = [];
        for ($i = 0; $i < 28; $i++) {
            $d = $i % 7;
            $week = intdiv($i, 7);
            $records[] = [
                'date' => self::dayOffset($i - 27),
                'steps' => [6400, 7650, 5900, 8400, 7100, 9200, 8050][$d] + $week * 190,
                'sleep' => [7, 7.2, 6.8, 7.5, 7.8, 8, 7.5][$d],
                'water' => [1.5, 1.8, 1.7, 2.0, 1.9, 2.2, 1.8][$d],
                'mood' => [3, 4, 3, 4, 4, 5, 4][$d],
                'pulse' => [74, 70, 77, 68, 72, 76, 71][$d] + $week,
            ];
        }
        return [
            'records' => $records,
            'profile' => ['name' => $name, 'goalSteps' => 8000, 'goalSleep' => 8, 'goalWater' => 2, 'demo' => false],
            'reminders' => [
                ['title' => 'Pausa para água', 'time' => '10:00', 'id' => 'water', 'enabled' => true],
                ['title' => 'Caminhada da tarde', 'time' => '17:30', 'id' => 'walk', 'enabled' => true],
            ],
            'completed' => (object) [],
        ];
    }
}
