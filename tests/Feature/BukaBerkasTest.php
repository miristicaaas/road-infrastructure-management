<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Http\Middleware\SecurityHeadersMiddleware;
use App\Storage\UploadStorage;
use Illuminate\Http\Request;
use Tests\TestCase;

final class BukaBerkasTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = sys_get_temp_dir().'/sijalan-buka-'.bin2hex(random_bytes(4));
        mkdir($this->dir);
        config(['sijalan.upload_dir' => $this->dir]);
    }

    protected function tearDown(): void
    {
        array_map('unlink', glob($this->dir.'/*') ?: []);
        rmdir($this->dir);
        parent::tearDown();
    }

    private function headers(string $ext, bool $download): array
    {
        $path = str_repeat('a', 32).'.'.$ext;
        file_put_contents("{$this->dir}/{$path}", 'isi');
        $response = (new SecurityHeadersMiddleware)->handle(
            Request::create('/api/dokumen/1/berkas'),
            static fn () => UploadStorage::response($path, "surat.{$ext}", $download),
        );

        return [
            strtok((string) $response->headers->get('Content-Disposition'), ';'),
            $response->headers->get('X-Frame-Options'),
            (string) $response->headers->get('Content-Security-Policy'),
        ];
    }

    public function test_pdf_can_be_shown_inside_the_app_only(): void
    {
        [$disposition, $frame, $csp] = $this->headers('pdf', false);

        $this->assertSame('inline', $disposition);
        $this->assertSame('SAMEORIGIN', $frame);
        $this->assertStringContainsString('sandbox', $csp);
        $this->assertStringContainsString("frame-ancestors 'self'", $csp);
    }

    public function test_download_link_still_downloads(): void
    {
        $this->assertSame('attachment', $this->headers('pdf', true)[0]);
        $this->assertSame('attachment', $this->headers('docx', true)[0]);
    }

    public function test_other_files_still_cannot_be_framed(): void
    {
        $this->assertSame('DENY', $this->headers('jpg', false)[1]);
    }

    public function test_app_pages_still_cannot_be_framed(): void
    {
        $response = (new SecurityHeadersMiddleware)->handle(Request::create('/'), static fn () => response('ok'));

        $this->assertSame('DENY', $response->headers->get('X-Frame-Options'));
    }
}
