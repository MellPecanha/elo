<?php
declare(strict_types=1);
namespace Elo;

final class Api
{
    private const MIB = 1024 * 1024;
    private const SESSION_SECONDS = 8 * 3600;
    private const TYPES = ['exam', 'surgery', 'medication', 'note', 'allergy', 'consultation', 'vaccine'];
    private const SEXES = ['female', 'male'];
    private const STATUSES = ['recorded', 'pending', 'active', 'finished'];
    private const SIGNATURES = [
        'application/pdf' => '%PDF-',
        'image/png' => "\x89PNG\r\n\x1a\n",
        'image/jpeg' => "\xff\xd8\xff",
        'text/plain' => '',
    ];
    private const ID = '([a-f0-9-]{36})';

    private function __construct(
        private Database $db,
        private Documents $documents,
        private Shares $shares,
        private string $origin,
    ) {}

    public static function now(): int
    {
        return (int) floor(microtime(true) * 1000);
    }

    public static function serve(array $config): void
    {
        date_default_timezone_set('America/Sao_Paulo');
        // Memória ou tempo esgotados não passam pelo catch.
        register_shutdown_function(function () {
            $error = error_get_last();
            if ($error && in_array($error['type'], [E_ERROR, E_CORE_ERROR, E_COMPILE_ERROR], true) && !headers_sent()) {
                self::json(500, ['error' => 'Não foi possível concluir a operação.']);
            }
        });
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        header_remove('X-Powered-By');
        try {
            $db = new Database($config);
            (new self($db, new Documents($config['ELO_STORAGE_DIR']), new Shares($db), $config['ELO_ORIGIN']))->route();
        } catch (Failure $error) {
            self::json($error->status, ['error' => $error->getMessage()]);
        } catch (\Throwable $error) {
            // A mensagem pode conter dados do paciente; o log recebe só a origem.
            error_log('Elo: ' . $error::class . ' (' . $error->getCode() . ') em ' . basename($error->getFile()) . ':' . $error->getLine());
            self::json(500, ['error' => 'Não foi possível concluir a operação.']);
        }
    }

    private static function json(int $status, array $data): void
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo Text::json($data);
    }

    private function sendFile(array $file): void
    {
        $bytes = $this->documents->read($file['id']);
        header('Content-Type: ' . $file['mime']);
        header("Content-Disposition: attachment; filename*=UTF-8''" . rawurlencode($file['name']));
        header('Content-Length: ' . strlen($bytes));
        echo $bytes;
    }

    private function body(int $limit): object
    {
        if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
            throw new Failure(415, 'Envie os dados no formato JSON.');
        }
        $size = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        $accepted = ini_parse_quantity(ini_get('post_max_size') ?: '0');
        if ($size > $limit || $accepted > 0 && $size > $accepted) throw new Failure(413, 'O envio excede o tamanho permitido.');
        $raw = file_get_contents('php://input', false, null, 0, $limit + 1);
        if (strlen($raw) > $limit) throw new Failure(413, 'O envio excede o tamanho permitido.');
        $data = json_decode($raw, false, 32);
        if (json_last_error() !== JSON_ERROR_NONE) throw new Failure(400, 'JSON inválido.');
        if (!is_object($data)) throw new Failure(400, 'Dados inválidos.');
        return $data;
    }

    private static function text(mixed $value, int $max, string $label, bool $required = true): string
    {
        $value = is_string($value) ? Text::trim($value) : null;
        if ($value === null || Text::length($value) > $max || $required && $value === '') {
            throw new Failure(400, 'Confira o campo ' . $label . '.');
        }
        return $value;
    }

    private static function cpf(mixed $value): string
    {
        if (!is_string($value) || !preg_match('/^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/D', trim($value))) return '';
        $cpf = preg_replace('/\D/', '', $value);
        if (preg_match('/^(\d)\1+$/', $cpf)) return '';
        foreach ([9, 10] as $n) {
            $sum = 0;
            for ($i = 0; $i < $n; $i++) $sum += (int) $cpf[$i] * ($n + 1 - $i);
            if ($sum * 10 % 11 % 10 !== (int) $cpf[$n]) return '';
        }
        return $cpf;
    }

    /** bcrypt lê só 72 bytes; o resumo prévio preserva senhas de até 128 caracteres. */
    private static function digest(string $password): string
    {
        return base64_encode(hash('sha384', $password, true));
    }

    private function limit(string $key, int $max): void
    {
        $now = self::now();
        $bucket = hash('sha256', $key);
        $this->db->run('DELETE FROM rate_limits WHERE expires<=?', [$now]);
        $this->db->run('INSERT INTO rate_limits(bucket,hits,expires) VALUES(?,1,?) ON DUPLICATE KEY UPDATE hits=hits+1', [$bucket, $now + 15 * 60 * 1000]);
        if (($this->db->one('SELECT hits FROM rate_limits WHERE bucket=?', [$bucket])['hits'] ?? 0) > $max) {
            throw new Failure(429, 'Muitas tentativas. Tente novamente em alguns minutos.');
        }
    }

    private function cookie(string $value, int $age): void
    {
        setcookie('elo_session', $value, [
            'expires' => $age ? time() + $age : 1,
            'path' => '/',
            'secure' => str_starts_with($this->origin, 'https://'),
            'httponly' => true,
            'samesite' => 'Strict',
        ]);
    }

    private static function user(array $account): array
    {
        return ['id' => $account['id'], 'name' => $account['name'], 'birthDate' => $account['birth_date'], 'sex' => $account['sex']];
    }

    private static function view(array $account): array
    {
        return [
            'user' => self::user($account),
            'habits' => $account['habits'] === null ? null : json_decode($account['habits']),
            'revision' => $account['revision'],
        ];
    }

    private function route(): void
    {
        $path = explode('?', $_SERVER['REQUEST_URI'])[0];
        $method = $_SERVER['REQUEST_METHOD'];
        $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
        if ($origin !== null && $origin !== $this->origin || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') {
            throw new Failure(403, 'Origem não permitida.');
        }
        if ($path === '/api/shared' && $method === 'POST') {
            $input = $this->body(4096);
            $shared = $this->shares->read($input->token ?? null);
            if (property_exists($input, 'visitor')) {
                $this->limit('share:' . ($_SERVER['REMOTE_ADDR'] ?? ''), 60);
                self::json(201, ['access' => $this->shares->justify($shared, $input->visitor)]);
                return;
            }
            $this->shares->requireAccess($shared, $input->access ?? null);
            if (property_exists($input, 'file')) {
                $this->sendFile($this->shares->file($shared, $input->file));
                return;
            }
            unset($shared['id'], $shared['uid'], $shared['label'], $shared['opens'], $shared['preview']);
            self::json(200, $shared);
            return;
        }
        if ($method === 'POST' && ($path === '/api/register' || $path === '/api/login')) {
            $this->authenticate($path === '/api/register');
            return;
        }
        $token = $_COOKIE['elo_session'] ?? '';
        $account = is_string($token) && $token !== ''
            ? $this->db->one('SELECT a.id,a.name,a.birth_date,a.sex,a.habits,a.revision FROM accounts a JOIN sessions s ON s.uid=a.id WHERE s.token_hash=? AND s.expires>?',
                [hash('sha256', $token), self::now()])
            : null;
        if (!$account) throw new Failure(401, 'Entre para acessar sua conta.');
        $uid = $account['id'];
        if ($path === '/api/session' && $method === 'GET') {
            self::json(200, self::view($account));
            return;
        }
        if (($_SERVER['HTTP_X_ELO_USER'] ?? '') !== $uid) throw new Failure(403, 'A conta ativa mudou. Entre novamente.');

        $id = null;
        $match = function (string $pattern) use ($path, &$id): bool {
            if (!preg_match('~^' . $pattern . '$~D', $path, $m)) return false;
            $id = $m[1] ?? null;
            return true;
        };
        if ($match('/api/logout') && $method === 'POST') {
            $this->db->run('DELETE FROM sessions WHERE token_hash=?', [hash('sha256', $token)]);
            $this->cookie('', 0);
            self::json(200, ['ok' => true]);
        } elseif ($match('/api/profile') && $method === 'PUT') {
            $this->saveProfile($account);
        } elseif ($match('/api/habits') && $method === 'PUT') {
            $this->saveHabits($uid);
        } elseif ($match('/api/shares') && $method === 'GET') {
            self::json(200, $this->shares->options($uid));
        } elseif ($match('/api/shares') && $method === 'POST') {
            $link = $this->shares->create($account, $this->body(256 * 1024));
            self::json(201, ['id' => $link['id'], 'expires' => $link['expires'], 'preview' => $link['preview'], 'url' => $this->origin . '/compartilhado#' . $link['token']]);
        } elseif ($match('/api/shares/' . self::ID) && $method === 'DELETE') {
            $this->shares->revoke($uid, $id);
            self::json(200, ['ok' => true]);
        } elseif ($match('/api/exam-review') && $method === 'POST') {
            $this->previewReview($account);
        } elseif ($match('/api/files/' . self::ID . '/review') && $method === 'POST') {
            $reading = $this->refreshReading($uid, $id) ?? throw new Failure(404, 'Anexo de exame não encontrado.');
            self::json(200, ['review' => self::decision($reading, $account['name'])]);
        } elseif ($match('/api/files/' . self::ID . '/accept') && $method === 'POST') {
            self::json(200, ['acceptance' => $this->accept($account, $id)]);
        } elseif ($match('/api/files/' . self::ID . '/accept') && $method === 'DELETE') {
            if (!$this->examFile($uid, $id)) throw new Failure(404, 'Anexo de exame não encontrado.');
            $this->db->run('DELETE FROM exam_acceptances WHERE file_id=?', [$id]);
            self::json(200, ['acceptance' => null]);
        } elseif ($match('/api/files/' . self::ID) && $method === 'GET') {
            $this->sendFile($this->ownFile($uid, $id));
        } elseif ($match('/api/records') && $method === 'GET') {
            self::json(200, ['records' => $this->records($account)]);
        } elseif ($match('/api/records') && $method === 'POST') {
            self::json(201, ['record' => $this->saveRecord($account, null)]);
        } elseif ($match('/api/records/' . self::ID) && $method === 'PUT') {
            self::json(200, ['record' => $this->saveRecord($account, $id)]);
        } elseif ($match('/api/records/' . self::ID) && $method === 'DELETE') {
            $this->deleteRecord($uid, $id);
            self::json(200, ['ok' => true]);
        } else {
            throw new Failure(404, 'Recurso não encontrado.');
        }
    }

    private function authenticate(bool $register): void
    {
        $input = $this->body(8192);
        $cpf = self::cpf($input->cpf ?? null);
        $password = $input->password ?? null;
        $ip = $_SERVER['REMOTE_ADDR'] ?? 'local';
        $this->limit($ip, 90);
        if ($cpf !== '') $this->limit($ip . ':' . $cpf, 24);
        if ($register && $cpf === '') throw new Failure(400, 'Informe um CPF válido.');
        if (!is_string($password) || Text::length($password) < 10 || Text::length($password) > 128) {
            throw new Failure($register ? 400 : 401, $register ? 'A senha deve ter de 10 a 128 caracteres.' : 'CPF ou senha incorretos.');
        }
        $account = $this->db->one('SELECT * FROM accounts WHERE cpf=?', [$cpf]);
        if ($register) {
            $name = self::text($input->name ?? null, 60, 'nome');
            $taken = new Failure(409, 'Não foi possível cadastrar este CPF. Tente entrar.');
            if ($account) throw $taken;
            $hash = password_hash(self::digest($password), PASSWORD_BCRYPT, ['cost' => 12]);
            $account = ['id' => Text::uuid(), 'name' => $name, 'birth_date' => null, 'sex' => null, 'habits' => null, 'revision' => 0];
            $openSession = ($input->session ?? null) !== false;
            $written = [];
            try {
                $this->db->transaction(function () use ($account, $cpf, $hash, $input, $openSession, &$written) {
                    $this->db->run('INSERT INTO accounts(id,cpf,name,password_hash) VALUES(?,?,?,?)', [$account['id'], $cpf, $account['name'], $hash]);
                    if (($input->demoData ?? null) === true && !$openSession) $this->seedDemo($account, $written);
                });
            } catch (\Throwable $error) {
                $this->documents->delete($written);
                throw $error instanceof \PDOException && ($error->errorInfo[1] ?? 0) === 1062 ? $taken : $error;
            }
            if (!$openSession) {
                self::json(201, ['ok' => true]);
                return;
            }
        } else {
            // O hash fixo mantém o tempo de resposta parecido quando o CPF não existe.
            $hash = $account['password_hash'] ?? '$2y$12$uJ7Zk1gq0mXo8C9n3sV5UeQm1vN0b6yT2dR4wK8hL5pA7fG3xE9iS';
            if (!password_verify(self::digest($password), $hash) || !$account) throw new Failure(401, 'CPF ou senha incorretos.');
        }
        $token = bin2hex(random_bytes(32));
        $this->db->run('DELETE FROM sessions WHERE expires<=?', [self::now()]);
        $this->db->run('INSERT INTO sessions(token_hash,uid,expires) VALUES(?,?,?)', [hash('sha256', $token), $account['id'], self::now() + self::SESSION_SECONDS * 1000]);
        $this->cookie($token, self::SESSION_SECONDS);
        self::json($register ? 201 : 200, self::view($account));
    }

    private function seedDemo(array $account, array &$written): void
    {
        $demo = DemoRecords::make($account['name']);
        $this->db->run('UPDATE accounts SET birth_date=?,sex=?,habits=?,revision=revision+1 WHERE id=?',
            [$demo['birthDate'], $demo['sex'], Text::json(Habits::demo($account['name'])), $account['id']]);
        foreach ($demo['records'] as $item) {
            $rid = Text::uuid();
            $this->insertRecord($rid, $account['id'], $item['type'], $item['title'], $item['date'], (int) $item['approximate'], $item['status'], $item['notes']);
            foreach ($item['attachments'] as $file) {
                $file['id'] = $written[] = Text::uuid();
                $this->insertFile($rid, $file);
            }
        }
    }

    private function saveProfile(array $account): void
    {
        $input = $this->body(1024);
        $birthDate = $input->birthDate ?? null;
        $sex = $input->sex ?? null;
        if (!Habits::isDate($birthDate) || $birthDate > Habits::dayOffset(0) || $birthDate < Habits::oldestBirth()) {
            throw new Failure(400, 'Confira a data de nascimento.');
        }
        if (!in_array($sex, self::SEXES, true)) throw new Failure(400, 'Informe o sexo biológico.');
        $this->db->run('UPDATE accounts SET birth_date=?,sex=? WHERE id=?', [$birthDate, $sex, $account['id']]);
        self::json(200, ['user' => self::user(['birth_date' => $birthDate, 'sex' => $sex] + $account)]);
    }

    private function saveHabits(string $uid): void
    {
        $input = $this->body(4 * self::MIB);
        $revision = $input->revision ?? null;
        if (!is_int($revision)) throw new Failure(400, 'Dados de hábitos inválidos.');
        $habits = Habits::validate($input->habits ?? null);
        if ($habits['profile']['demo']) throw new Failure(400, 'A conta pessoal requer um perfil individual.');
        $saved = $this->db->run('UPDATE accounts SET habits=?,revision=revision+1 WHERE id=? AND revision=?', [Text::json($habits), $uid, $revision]);
        if (!$saved->rowCount()) throw new Failure(409, 'Os hábitos foram atualizados em outra aba. Recarregue para continuar.');
        self::json(200, ['revision' => $revision + 1]);
    }

    private static function decodeAttachment(object $item): array
    {
        $name = self::text($item->name ?? null, 200, 'nome do arquivo');
        $mime = $item->mime ?? null;
        if (!is_string($mime) || !isset(self::SIGNATURES[$mime]) || preg_match('/[\x00-\x1f\x7f\/\\\\]/', $name)) {
            throw new Failure(400, 'Use um arquivo PDF, PNG, JPEG ou TXT com nome válido.');
        }
        $encoded = $item->base64 ?? null;
        if (!is_string($encoded) || $encoded === '' || strlen($encoded) > 4 * (int) ceil(4 * self::MIB / 3)) {
            throw new Failure(400, 'Cada anexo pode ter até 4 MB e precisa conter dados.');
        }
        $bytes = base64_decode($encoded, true);
        if ($bytes === false || $bytes === '' || strlen($bytes) > 4 * self::MIB || strlen($encoded) % 4) {
            throw new Failure(400, 'Conteúdo de arquivo inválido.');
        }
        if (!str_starts_with($bytes, self::SIGNATURES[$mime])) {
            throw new Failure(400, 'O conteúdo do arquivo não corresponde ao tipo informado.');
        }
        if ($mime === 'text/plain') {
            if (!mb_check_encoding($bytes, 'UTF-8')) throw new Failure(400, 'Salve o arquivo TXT em UTF-8.');
            if (str_contains($bytes, "\0")) throw new Failure(400, 'O arquivo TXT contém dados binários.');
        }
        return ['id' => Text::uuid(), 'name' => $name, 'mime' => $mime, 'bytes' => $bytes];
    }

    private static function decision(array $reading, string $patientName): array
    {
        $result = ExamReview::review($reading['text'], $patientName);
        if (!$reading['complete'] && $result['status'] === 'compatible') $result['status'] = 'review';
        return $result + ['method' => $reading['method'], 'complete' => $reading['complete'], 'patientName' => $patientName];
    }

    private function ownFile(string $uid, string $id): array
    {
        return $this->db->one('SELECT f.id,f.name,f.mime FROM files f JOIN records r ON r.id=f.rid WHERE f.id=? AND r.uid=?', [$id, $uid])
            ?? throw new Failure(404, 'Anexo não encontrado.');
    }

    private function examFile(string $uid, string $id, bool $lock = false): ?array
    {
        return $this->db->one("SELECT f.id,f.mime,f.text,x.method,x.complete FROM files f JOIN records r ON r.id=f.rid
            LEFT JOIN exam_readings x ON x.file_id=f.id WHERE f.id=? AND r.uid=? AND r.type='exam'" . ($lock ? ' FOR UPDATE' : ''), [$id, $uid]);
    }

    private function storeReading(string $id, array $reading): void
    {
        $this->db->run('REPLACE INTO exam_readings(file_id,method,complete) VALUES(?,?,?)', [$id, $reading['method'], (int) $reading['complete']]);
    }

    private function refreshReading(string $uid, string $id): ?array
    {
        $file = $this->examFile($uid, $id);
        if (!$file) return null;
        $reading = ExamText::read($this->documents->read($id), $file['mime']);
        return $this->db->transaction(function () use ($uid, $id, $reading) {
            if (!$this->examFile($uid, $id, true)) return null;
            $this->db->run('UPDATE files SET text=? WHERE id=?', [$reading['text'], $id]);
            $this->storeReading($id, $reading);
            return $reading;
        });
    }

    private function previewReview(array $account): void
    {
        $input = $this->body(6 * self::MIB);
        if (is_string($input->fileId ?? null)) {
            $file = $this->ownFile($account['id'], $input->fileId);
            $file['bytes'] = $this->documents->read($file['id']);
        } else {
            $file = self::decodeAttachment($input);
        }
        self::json(200, ['review' => self::decision(ExamText::read($file['bytes'], $file['mime']), $account['name'])]);
    }

    private function accept(array $account, string $id): array
    {
        $file = $this->examFile($account['id'], $id) ?? throw new Failure(404, 'Anexo de exame não encontrado.');
        if ($file['method'] === null) $this->refreshReading($account['id'], $id);
        return $this->db->transaction(function () use ($account, $id) {
            $file = $this->examFile($account['id'], $id, true) ?? throw new Failure(404, 'Anexo de exame não encontrado.');
            if ($file['method'] === null || self::decision(['complete' => (bool) $file['complete']] + $file, $account['name'])['status'] !== 'review') {
                throw new Failure(409, 'Somente exames que aguardam conferência podem receber o aceite.');
            }
            $this->db->run('INSERT INTO exam_acceptances(file_id,accepted_at,accepted_by) VALUES(?,?,?) ON DUPLICATE KEY UPDATE file_id=file_id',
                [$id, (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z'), $account['name']]);
            return $this->db->one('SELECT accepted_at AS acceptedAt,accepted_by AS acceptedBy FROM exam_acceptances WHERE file_id=?', [$id]);
        });
    }

    private function records(array $account, ?string $id = null): array
    {
        $filter = $id ? ' AND r.id=?' : '';
        $args = $id ? [$account['id'], $id] : [$account['id']];
        $pending = $this->db->all("SELECT f.id FROM files f JOIN records r ON r.id=f.rid LEFT JOIN exam_readings x ON x.file_id=f.id
            WHERE x.file_id IS NULL AND r.type='exam' AND r.uid=?" . $filter, $args);
        foreach ($pending as $file) {
            try {
                $this->refreshReading($account['id'], $file['id']);
            } catch (\RuntimeException) {
                // Um anexo ausente no disco não pode impedir a abertura do prontuário.
                error_log('Elo: leitura pendente não concluída: ' . $file['id']);
            }
        }
        $records = [];
        foreach ($this->db->all('SELECT r.id,type,title,date,approximate,status,notes,revision FROM records r WHERE uid=?' . $filter . ' ORDER BY date DESC,r.seq DESC', $args) as $r) {
            $records[$r['id']] = ['approximate' => (bool) $r['approximate']] + $r + ['attachments' => []];
        }
        $files = $this->db->all('SELECT f.id,rid,name,mime,size,text,x.method,x.complete,a.accepted_at,a.accepted_by
            FROM files f JOIN records r ON r.id=f.rid LEFT JOIN exam_readings x ON x.file_id=f.id
            LEFT JOIN exam_acceptances a ON a.file_id=f.id WHERE r.uid=?' . $filter . ' ORDER BY f.seq', $args);
        foreach ($files as $f) {
            if (!isset($records[$f['rid']])) continue;
            $exam = $records[$f['rid']]['type'] === 'exam';
            $file = ['id' => $f['id'], 'name' => $f['name'], 'mime' => $f['mime'], 'size' => $f['size'], 'text' => $f['text']];
            $file['acceptance'] = $exam && $f['accepted_at'] !== null ? ['acceptedAt' => $f['accepted_at'], 'acceptedBy' => $f['accepted_by']] : null;
            if ($exam) {
                $file['review'] = self::decision(['text' => $f['text'], 'method' => $f['method'] ?? 'unreadable', 'complete' => (bool) $f['complete']], $account['name']);
            }
            $records[$f['rid']]['attachments'][] = $file;
        }
        return array_values($records);
    }

    private function insertRecord(string $id, string $uid, string|int ...$fields): void
    {
        $this->db->run('INSERT INTO records(id,uid,type,title,date,approximate,status,notes) VALUES(?,?,?,?,?,?,?,?)', [$id, $uid, ...$fields]);
    }

    private function insertFile(string $rid, array $file): void
    {
        $this->documents->write($file['id'], $file['bytes']);
        $this->db->run('INSERT INTO files(id,rid,name,mime,size,text) VALUES(?,?,?,?,?,?)',
            [$file['id'], $rid, $file['name'], $file['mime'], strlen($file['bytes']), $file['text']]);
    }

    private function saveRecord(array $account, ?string $id): array
    {
        $uid = $account['id'];
        $d = $this->body(17 * self::MIB);
        $title = self::text($d->title ?? null, 180, 'título');
        $notes = self::text($d->notes ?? '', 20000, 'observações', false);
        $type = $d->type ?? null;
        $status = $d->status ?? null;
        $date = $d->date ?? null;
        if (!in_array($type, self::TYPES, true) || !in_array($status, self::STATUSES, true) || !Habits::isDate($date)) {
            throw new Failure(400, 'Confira o tipo, a data e a situação do registro.');
        }
        // Sem dia e mês conhecidos, só o ano vale.
        $approximate = $d->approximate ?? false;
        if ($approximate) $date = substr($date, 0, 4) . '-01-01';
        if (!is_bool($approximate) || $approximate && (int) $date > (int) date('Y')) {
            throw new Failure(400, 'Use a data aproximada só para o que já aconteceu.');
        }
        $attachments = $d->attachments ?? [];
        if (!is_array($attachments) || count($attachments) > 3 || array_filter($attachments, fn($f) => !is_object($f))) {
            throw new Failure(400, 'Use até três anexos por registro.');
        }
        $mismatch = fn(string $name) => new Failure(422, 'O nome do paciente em ' . $name . ' diverge do cadastro. Remova o anexo ou escolha o arquivo correto.');
        $keep = [];
        $fresh = [];
        foreach ($attachments as $item) {
            if (property_exists($item, 'id')) {
                if (!is_string($item->id) || in_array($item->id, $keep, true)) throw new Failure(400, 'Anexo inválido.');
                $keep[] = $item->id;
                continue;
            }
            $file = self::decodeAttachment($item);
            unset($item->base64);
            $reading = ExamText::read($file['bytes'], $file['mime']);
            $file['text'] = $reading['text'];
            if ($type === 'exam') {
                $file['reading'] = $reading;
                if (self::decision($reading, $account['name'])['status'] === 'mismatch') throw $mismatch($file['name']);
            }
            $fresh[] = $file;
        }
        if ($id && $keep && $type === 'exam') {
            $previous = $this->db->one('SELECT type FROM records WHERE id=? AND uid=?', [$id, $uid]);
            if ($previous && $previous['type'] !== 'exam') {
                foreach ($keep as $fid) {
                    $file = $this->db->one('SELECT name,mime FROM files WHERE id=? AND rid=?', [$fid, $id]) ?? throw new Failure(400, 'Escolha um anexo deste registro.');
                    $reading = ExamText::read($this->documents->read($fid), $file['mime']);
                    if (self::decision($reading, $account['name'])['status'] === 'mismatch') throw $mismatch($file['name']);
                }
            }
        }
        $rid = $id ?? Text::uuid();
        $removed = [];
        try {
            $this->db->transaction(function () use ($d, $id, $rid, $uid, $type, $title, $date, $approximate, $status, $notes, $keep, $fresh, &$removed) {
                if ($id) {
                    $current = $this->db->one('SELECT revision FROM records WHERE id=? AND uid=? FOR UPDATE', [$id, $uid]) ?? throw new Failure(404, 'Registro não encontrado.');
                    if (property_exists($d, 'revision') && $d->revision !== $current['revision']) {
                        throw new Failure(409, 'Este registro foi alterado. Reabra o prontuário antes de salvar.');
                    }
                    $this->db->run('UPDATE records SET revision=revision+1,type=?,title=?,date=?,approximate=?,status=?,notes=? WHERE id=?', [$type, $title, $date, (int) $approximate, $status, $notes, $id]);
                } else {
                    $this->insertRecord($rid, $uid, $type, $title, $date, (int) $approximate, $status, $notes);
                }
                $existing = array_column($this->db->all('SELECT id FROM files WHERE rid=?', [$rid]), 'id');
                if (array_diff($keep, $existing)) throw new Failure(400, 'Escolha um anexo deste registro.');
                $removed = array_diff($existing, $keep);
                foreach ($removed as $fid) $this->db->run('DELETE FROM files WHERE id=?', [$fid]);
                foreach ($fresh as $file) {
                    $this->insertFile($rid, $file);
                    if (isset($file['reading'])) $this->storeReading($file['id'], $file['reading']);
                }
            });
        } catch (\Throwable $error) {
            $this->documents->delete(array_column($fresh, 'id'));
            throw $error;
        }
        $this->documents->delete($removed);
        return $this->records($account, $rid)[0];
    }

    private function deleteRecord(string $uid, string $id): void
    {
        $files = $this->db->transaction(function () use ($uid, $id) {
            $current = $this->db->one('SELECT revision FROM records WHERE id=? AND uid=? FOR UPDATE', [$id, $uid]) ?? throw new Failure(404, 'Registro não encontrado.');
            $expected = $_SERVER['HTTP_IF_MATCH'] ?? null;
            if ($expected !== null && $expected !== (string) $current['revision']) {
                throw new Failure(409, 'Este registro foi alterado. Reabra o prontuário antes de excluir.');
            }
            $files = array_column($this->db->all('SELECT id FROM files WHERE rid=?', [$id]), 'id');
            $this->db->run('DELETE FROM records WHERE id=?', [$id]);
            return $files;
        });
        $this->documents->delete($files);
    }
}
