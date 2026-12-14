<?php
declare(strict_types=1);

namespace MindAtelier;

final class Config
{
    public static function serverRoot(): string
    {
        return dirname(__DIR__, 2);
    }

    public static function dataDir(): string
    {
        return self::serverRoot() . '/data';
    }

    public static function configFile(): string
    {
        return self::dataDir() . '/config.php';
    }

    public static function dbFile(): string
    {
        return self::dataDir() . '/app.sqlite';
    }

    public static function uploadsDir(): string
    {
        return self::dataDir() . '/uploads';
    }

    public static function sessionsDir(): string
    {
        return self::dataDir() . '/sessions';
    }

    public static function isInstalled(): bool
    {
        return is_file(self::configFile()) && is_file(self::dbFile());
    }

    /**
     * @return array<string, mixed>
     */
    public static function load(): array
    {
        $file = self::configFile();
        if (!is_file($file)) {
            return [];
        }
        $data = require $file;
        return is_array($data) ? $data : [];
    }

    /**
     * @param array<string, mixed> $config
     */
    public static function save(array $config): void
    {
        self::ensureDataDirectories();
        $export = var_export($config, true);
        $content = "<?php\ndeclare(strict_types=1);\n\nreturn {$export};\n";
        $tmp = self::configFile() . '.tmp.' . bin2hex(random_bytes(4));
        if (file_put_contents($tmp, $content, LOCK_EX) === false) {
            throw new \RuntimeException('Failed to write config.php');
        }
        @chmod($tmp, 0640);
        if (!rename($tmp, self::configFile())) {
            @unlink($tmp);
            throw new \RuntimeException('Failed to finalize config.php');
        }
    }

    public static function ensureDataDirectories(): void
    {
        foreach ([self::dataDir(), self::uploadsDir(), self::sessionsDir()] as $dir) {
            if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
                throw new \RuntimeException("Unable to create directory: {$dir}");
            }
        }
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public static function envChecks(): array
    {
        $phpOk = version_compare(PHP_VERSION, '8.1.0', '>=');
        $required = ['pdo_sqlite', 'json', 'mbstring', 'fileinfo', 'openssl'];
        $checks = [
            [
                'key' => 'php_version',
                'label' => 'PHP 8.1 以上 (現在: ' . PHP_VERSION . ')',
                'ok' => $phpOk,
                'required' => true,
            ],
        ];
        foreach ($required as $ext) {
            $checks[] = [
                'key' => 'ext_' . $ext,
                'label' => "PHP拡張: {$ext}",
                'ok' => extension_loaded($ext),
                'required' => true,
            ];
        }
        $dataDir = self::dataDir();
        $writable = is_dir($dataDir) ? is_writable($dataDir) : is_writable(self::serverRoot());
        $checks[] = [
            'key' => 'data_writable',
            'label' => 'data/ ディレクトリ書き込み権限',
            'ok' => $writable,
            'required' => true,
        ];
        $checks[] = [
            'key' => 'ext_gd',
            'label' => 'PHP拡張: gd (任意・画像最適化用)',
            'ok' => extension_loaded('gd') || extension_loaded('imagick'),
            'required' => false,
        ];

        return $checks;
    }
}
