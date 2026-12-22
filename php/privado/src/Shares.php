<?php
declare(strict_types=1);
namespace Elo;

/** Links de leitura do histórico. Só o hash do token fica no banco. */
final class Shares
{
    public function __construct(private Database $db) {}

    private function cleanup(): void
    {
        $this->db->run('DELETE FROM history_shares WHERE expires > 0 AND expires <= ?', [Api::now()]);
    }

    private function records(string $uid): array
    {
        $records = [];
        foreach ($this->db->all('SELECT id, title, date, approximate, type, revision FROM records WHERE uid=? ORDER BY date DESC, seq DESC', [$uid]) as $r) {
            $records[$r['id']] = ['approximate' => (bool) $r['approximate']] + $r + ['files' => []];
        }
        foreach ($this->db->all('SELECT f.id, f.rid, f.name FROM files f JOIN records r ON r.id=f.rid WHERE r.uid=? ORDER BY f.seq', [$uid]) as $f) {
            if (isset($records[$f['rid']])) $records[$f['rid']]['files'][] = ['id' => $f['id'], 'name' => $f['name']];
        }
        return array_values($records);
    }

    public function options(string $uid): array
    {
        $this->cleanup();
        $visits = array_column($this->db->all('SELECT share_id, COUNT(*) AS total FROM share_accesses WHERE uid=? GROUP BY share_id', [$uid]), 'total', 'share_id');
        $active = [];
        foreach ($this->db->all('SELECT id, NULLIF(expires,0) AS expires, snapshot FROM history_shares WHERE uid=?', [$uid]) as $link) {
            $copy = json_decode($link['snapshot'], true);
            $active[] = [
                'id' => $link['id'], 'expires' => $link['expires'], 'label' => $copy['label'] ?? '', 'created' => $copy['created'] ?? null,
                'records' => count($copy['clinical']), 'files' => array_sum(array_map(fn($r) => count($r['files']), $copy['clinical'])),
                'notes' => (bool) array_filter($copy['clinical'], fn($r) => array_key_exists('notes', $r)), 'days' => count($copy['habits']),
                'visits' => $visits[$link['id']] ?? 0, 'opens' => $copy['opens'] ?? null,
            ];
        }
        usort($active, fn($a, $b) => ($b['created'] ?? 0) <=> ($a['created'] ?? 0));
        return [
            'records' => $this->records($uid),
            'active' => $active,
            'accesses' => $this->db->all('SELECT name, reason, label, created FROM share_accesses WHERE uid=? ORDER BY created DESC LIMIT 50', [$uid]),
        ];
    }

    public function create(array $account, object $input): array
    {
        $scope = property_exists($input, 'scope') ? $input->scope : 'selection';
        if (!property_exists($input, 'hours') || !in_array($input->hours, [null, 1, 24, 168, 720], true) || !in_array($scope, ['selection', 'all'], true)) {
            throw new Failure(400, 'Confira o conteúdo e a validade do link.');
        }
        $label = $input->label ?? '';
        if (!is_string($label) || mb_strlen($label) > 60) throw new Failure(400, 'Use até 60 caracteres para identificar o link.');
        $opens = $input->opens ?? null;
        if ($opens !== null && (!is_int($opens) || $opens < 1 || $opens > 100)) throw new Failure(400, 'Confira quantas vezes o link pode ser aberto.');
        $days = [];
        foreach (json_decode($account['habits'] ?? 'null', true)['records'] ?? [] as $day) $days[$day['date']] = $day;
        $all = $scope === 'all';
        if ($all) {
            $records = array_map(fn($r) => (object) ['id' => $r['id'], 'revision' => $r['revision'], 'files' => array_column($r['files'], 'id')], $this->records($account['id']));
            $dates = array_keys($days);
            rsort($dates, SORT_STRING);
        } else {
            $records = $input->records ?? null;
            $dates = $input->dates ?? null;
        }
        $includeNotes = $all ?: ($input->includeNotes ?? null);
        if (!is_bool($includeNotes) || !is_array($records) || !is_array($dates) || !$records && !$dates
            || array_filter($dates, fn($d) => !is_string($d)) || count(array_unique($dates)) !== count($dates)) {
            throw new Failure(400, 'Escolha pelo menos um registro para compartilhar.');
        }
        $clinical = [];
        $seen = [];
        foreach ($records as $item) {
            if (!is_object($item) || !is_string($item->id ?? null) || isset($seen[$item->id]) || !is_array($item->files ?? null)) {
                throw new Failure(400, 'Seleção de prontuário inválida.');
            }
            $seen[$item->id] = true;
            $row = $this->db->one('SELECT title,date,approximate,type,status,notes,revision FROM records WHERE id=? AND uid=?', [$item->id, $account['id']]);
            if (!$row || $row['revision'] !== ($item->revision ?? null)) {
                throw new Failure(409, 'Um registro mudou. Reabra a seleção antes de compartilhar.');
            }
            $files = [];
            foreach ($item->files as $id) {
                $file = is_string($id) ? $this->db->one('SELECT id,name FROM files WHERE id=? AND rid=?', [$id, $item->id]) : null;
                if (!$file) throw new Failure(400, 'Escolha um anexo do registro selecionado.');
                $files[$id] = $file;
            }
            unset($row['revision']);
            if ($row['approximate']) $row['approximate'] = true;
            else unset($row['approximate']);
            if (!$includeNotes) unset($row['notes']);
            $clinical[] = $row + ['files' => array_values($files)];
        }
        $habits = array_map(fn($d) => $days[$d] ?? throw new Failure(409, 'Um dia selecionado mudou. Reabra o histórico.'), $dates);
        $token = self::token();
        // A prévia deixa o paciente conferir o link sem gastar uma abertura.
        $preview = self::token();
        $id = Text::uuid();
        $created = Api::now();
        $expires = $input->hours === null ? null : $created + $input->hours * 3600000;
        $this->cleanup();
        $this->db->run('INSERT INTO history_shares(id,token_hash,uid,expires,snapshot) VALUES(?,?,?,?,?)',
            [$id, hash('sha256', $token), $account['id'], $expires ?? 0, Text::json(['clinical' => $clinical, 'habits' => $habits,
                'name' => $account['name'], 'birthDate' => $account['birth_date'], 'label' => trim($label), 'created' => $created,
                'opens' => $opens, 'preview' => hash('sha256', $preview)])]);
        return ['id' => $id, 'token' => $token, 'preview' => $preview, 'expires' => $expires];
    }

    public function read(mixed $token): array
    {
        $row = is_string($token) && preg_match('/^[A-Za-z0-9_-]{43}$/D', $token)
            ? $this->db->one('SELECT id, uid, NULLIF(expires,0) AS expires, snapshot FROM history_shares WHERE token_hash=? AND (expires=0 OR expires>?)',
                [hash('sha256', $token), Api::now()])
            : null;
        if (!$row) throw new Failure(404, 'Este link expirou, foi encerrado ou é inválido.');
        $copy = json_decode($row['snapshot'], true);
        // A identificação do link é só do paciente e não segue para quem consulta.
        return ['id' => $row['id'], 'label' => $copy['label'] ?? '', 'opens' => $copy['opens'] ?? null, 'preview' => $copy['preview'] ?? null, 'uid' => $row['uid'], 'expires' => $row['expires'], 'name' => $copy['name'] ?? null, 'birthDate' => $copy['birthDate'] ?? null, 'created' => $copy['created'] ?? null,
            'clinical' => $copy['clinical'], 'habits' => $copy['habits']];
    }

    private static function token(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }

    private function checkOpens(array $share): void
    {
        if ($share['opens'] !== null && $this->db->one('SELECT COUNT(*) AS total FROM share_accesses WHERE uid=? AND share_id=?', [$share['uid'], $share['id']])['total'] >= $share['opens']) {
            throw new Failure(410, 'Este link já foi aberto o número de vezes permitido.');
        }
    }

    /** Um link válido não basta: quem abre informa nome e motivo, que o paciente consulta depois. */
    public function justify(array $share, mixed $visitor): string
    {
        $text = function (string $key, int $min, int $max) use ($visitor): string {
            $value = is_object($visitor) && is_string($visitor->$key ?? null) ? Text::trim($visitor->$key) : '';
            if (Text::length($value) < $min || Text::length($value) > $max) throw new Failure(400, 'Informe seu nome e o motivo do acesso.');
            return $value;
        };
        $name = $text('name', 3, 80);
        $reason = $text('reason', 5, 200);
        $access = self::token();
        // O bloqueio da linha impede que aberturas simultâneas passem do limite.
        $this->db->transaction(function () use ($share, $name, $reason, $access) {
            if (!$this->db->one('SELECT id FROM history_shares WHERE id=? FOR UPDATE', [$share['id']])) throw new Failure(404, 'Este link expirou, foi encerrado ou é inválido.');
            $this->checkOpens($share);
            $this->db->run('INSERT INTO share_accesses(token_hash,uid,share_id,label,name,reason,created) VALUES(?,?,?,?,?,?,?)',
                [hash('sha256', $access), $share['uid'], $share['id'], $share['label'], $name, $reason, Api::now()]);
        });
        return $access;
    }

    public function requireAccess(array $share, mixed $access): void
    {
        $since = Api::now() - 12 * 3600000;
        $hash = is_string($access) ? hash('sha256', $access) : null;
        if ($hash !== null && $hash === $share['preview'] && $share['created'] > $since) return;
        if ($hash === null || !$this->db->one('SELECT share_id FROM share_accesses WHERE token_hash=? AND share_id=? AND created>?',
            [$hash, $share['id'], $since])) {
            $this->checkOpens($share);
            throw new Failure(403, 'Informe seu nome e o motivo para abrir este histórico.');
        }
    }

    public function file(array $share, mixed $id): array
    {
        foreach ($share['clinical'] as $record) {
            if (!is_string($id) || !in_array($id, array_column($record['files'], 'id'), true)) continue;
            $file = $this->db->one('SELECT f.id,f.name,f.mime FROM files f JOIN records r ON r.id=f.rid WHERE f.id=? AND r.uid=?', [$id, $share['uid']]);
            if ($file) return $file;
        }
        throw new Failure(404, 'Anexo indisponível.');
    }

    public function revoke(string $uid, string $id): void
    {
        if (!$this->db->run('DELETE FROM history_shares WHERE uid=? AND id=?', [$uid, $id])->rowCount()) {
            throw new Failure(404, 'Link indisponível.');
        }
    }
}
