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
        foreach ($this->db->all('SELECT id, title, date, revision FROM records WHERE uid=? ORDER BY date DESC, seq DESC', [$uid]) as $r) {
            $records[$r['id']] = $r + ['files' => []];
        }
        foreach ($this->db->all('SELECT f.id, f.rid, f.name FROM files f JOIN records r ON r.id=f.rid WHERE r.uid=? ORDER BY f.seq', [$uid]) as $f) {
            if (isset($records[$f['rid']])) $records[$f['rid']]['files'][] = ['id' => $f['id'], 'name' => $f['name']];
        }
        return array_values($records);
    }

    public function options(string $uid): array
    {
        $this->cleanup();
        return [
            'records' => $this->records($uid),
            'active' => $this->db->all('SELECT id, NULLIF(expires,0) AS expires FROM history_shares WHERE uid=? ORDER BY history_shares.expires', [$uid]),
        ];
    }

    public function create(array $account, object $input): array
    {
        $scope = property_exists($input, 'scope') ? $input->scope : 'selection';
        if (!property_exists($input, 'hours') || !in_array($input->hours, [null, 1, 24, 168, 720], true) || !in_array($scope, ['selection', 'all'], true)) {
            throw new Failure(400, 'Confira o conteúdo e a validade do link.');
        }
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
            $row = $this->db->one('SELECT title,date,type,status,notes,revision FROM records WHERE id=? AND uid=?', [$item->id, $account['id']]);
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
            if (!$includeNotes) unset($row['notes']);
            $clinical[] = $row + ['files' => array_values($files)];
        }
        $habits = array_map(fn($d) => $days[$d] ?? throw new Failure(409, 'Um dia selecionado mudou. Reabra o histórico.'), $dates);
        $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $id = Text::uuid();
        $expires = $input->hours === null ? null : Api::now() + $input->hours * 3600000;
        $this->cleanup();
        $this->db->run('INSERT INTO history_shares(id,token_hash,uid,expires,snapshot) VALUES(?,?,?,?,?)',
            [$id, hash('sha256', $token), $account['id'], $expires ?? 0, Text::json(['clinical' => $clinical, 'habits' => $habits])]);
        return ['id' => $id, 'token' => $token, 'expires' => $expires];
    }

    public function read(mixed $token): array
    {
        $row = is_string($token) && preg_match('/^[A-Za-z0-9_-]{43}$/D', $token)
            ? $this->db->one('SELECT uid, NULLIF(expires,0) AS expires, snapshot FROM history_shares WHERE token_hash=? AND (expires=0 OR expires>?)',
                [hash('sha256', $token), Api::now()])
            : null;
        if (!$row) throw new Failure(404, 'Este link expirou, foi encerrado ou é inválido.');
        return ['uid' => $row['uid'], 'expires' => $row['expires']] + json_decode($row['snapshot'], true);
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
