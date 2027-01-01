<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\AuditLog;
use App\Auth;
use App\Domain\UserPolicy;
use App\Http;
use App\HttpException;
use App\Repository\AuditLogRepository;
use App\Repository\LoginAttemptRepository;

final class AuditController extends Controller
{
    private const EXPORTABLE_ENTITIES = [
        'ruas', 'jembatan', 'trotoar', 'riwayat', 'dokumen', 'audit', 'pengguna',
    ];

    private const SUPER_ADMIN_ONLY_EXPORT = ['audit', 'pengguna'];

    public function __construct(
        private AuditLogRepository $repo = new AuditLogRepository,
        private LoginAttemptRepository $loginAttempts = new LoginAttemptRepository,
    ) {}

    public function index(): array
    {
        $user = Auth::require(UserPolicy::ROLE_ADMIN);
        $resolved = self::resolveQuery($user, request()->query());
        $result = $this->repo->paginate($resolved['filter']);
        $options = $this->repo->filterOptions($resolved['only_self'] ? (int) $user['id'] : null);

        return [
            'data' => $result['items'],
            'pagination' => $result['pagination'],
            'filters' => $options,
            'login_attempts' => $resolved['include_login_attempts'] ? $this->loginAttempts->recentLast24Hours() : [],
        ];
    }

    public function loginAttempts(): array
    {
        Auth::require(UserPolicy::ROLE_SUPER_ADMIN);

        return ['data' => $this->loginAttempts->recentLast24Hours()];
    }

    public function recordExport(): array
    {
        $user = Auth::require(UserPolicy::ROLE_ADMIN);
        $validated = self::validateExportInput($user, Http::body());
        AuditLog::record('ekspor', $validated['entitas'], 'ekspor', null, $validated['meta'], 'berhasil', $user);

        return ['ok' => true];
    }

    /**
     * Memetakan filter query GET /api/audit sesuai role pengguna.
     * Admin selalu dibatasi ke user_id miliknya sendiri dan tidak menerima login_attempts.
     *
     * @return array{filter: array, only_self: bool, include_login_attempts: bool}
     */
    public static function resolveQuery(array $user, array $query): array
    {
        $isSuperAdmin = ($user['role'] ?? '') === UserPolicy::ROLE_SUPER_ADMIN;
        $onlySelf = ! $isSuperAdmin || (($query['sendiri'] ?? '') === '1');

        $dari = self::parseDate((string) ($query['dari'] ?? ''), 'dari');
        $sampai = self::parseDate((string) ($query['sampai'] ?? ''), 'sampai');
        if ($dari !== null && $sampai !== null && $dari > $sampai) {
            throw new HttpException(422, 'Data tidak valid.', [
                'sampai' => 'Tanggal sampai tidak boleh lebih awal dari tanggal dari.',
            ]);
        }

        $page = filter_var($query['page'] ?? 1, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $perPage = filter_var($query['per_page'] ?? 25, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 500]]);

        return [
            'filter' => [
                'user_id' => $onlySelf ? (int) $user['id'] : null,
                'pengguna' => $onlySelf ? '' : trim((string) ($query['pengguna'] ?? '')),
                'aksi' => trim((string) ($query['aksi'] ?? '')),
                'entitas' => trim((string) ($query['entitas'] ?? '')),
                'kunci' => trim((string) ($query['kunci'] ?? '')),
                'hasil' => trim((string) ($query['hasil'] ?? '')),
                'dari' => $dari,
                'sampai' => $sampai,
                'page' => $page === false ? 1 : $page,
                'per_page' => $perPage === false ? 25 : $perPage,
            ],
            'only_self' => $onlySelf,
            'include_login_attempts' => $isSuperAdmin && ! $onlySelf,
        ];
    }

    /** @return array{entitas: string, meta: array{jumlah: int, format: string}} */
    public static function validateExportInput(array $user, array $in): array
    {
        $entitas = trim((string) ($in['entitas'] ?? ''));
        if (! in_array($entitas, self::EXPORTABLE_ENTITIES, true)) {
            throw new HttpException(422, 'Data tidak valid.', [
                'entitas' => 'Entitas ekspor tidak dikenal.',
            ]);
        }
        if (in_array($entitas, self::SUPER_ADMIN_ONLY_EXPORT, true) && ($user['role'] ?? '') !== UserPolicy::ROLE_SUPER_ADMIN) {
            throw new HttpException(403, 'Anda tidak memiliki akses.');
        }

        $jumlah = filter_var($in['jumlah'] ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0]]);
        $format = trim((string) ($in['format'] ?? 'xlsx'));

        return [
            'entitas' => $entitas,
            'meta' => [
                'jumlah' => $jumlah === false ? 0 : $jumlah,
                'format' => mb_substr($format === '' ? 'xlsx' : $format, 0, 20, 'UTF-8'),
            ],
        ];
    }

    private static function parseDate(string $value, string $field): ?string
    {
        $value = trim($value);
        if ($value === '') {
            return null;
        }
        $dt = \DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        if ($dt === false || $dt->format('Y-m-d') !== $value) {
            throw new HttpException(422, 'Data tidak valid.', [$field => 'Format tanggal harus YYYY-MM-DD.']);
        }

        return $value;
    }
}
