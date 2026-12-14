import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const frontendDir = path.join(rootDir, 'frontend');
const serverDir = path.join(rootDir, 'server');
const releasesDir = path.join(rootDir, 'releases');

const pkgJson = JSON.parse(fs.readFileSync(path.join(frontendDir, 'package.json'), 'utf8'));
const version = process.env.MINDATELIER_VERSION || pkgJson.version || '0.1.0';
const cleanVersion = version.replace(/^v/, '');
const zipName = `mindatelier-v${cleanVersion}.zip`;
const outZip = path.join(releasesDir, zipName);

console.log('1. Building frontend...');
execFileSync('npm', ['run', 'build'], { cwd: frontendDir, stdio: 'inherit' });

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mindatelier-dist-'));
const stageDir = path.join(tmpRoot, 'mindatelier');

console.log('2. Staging clean server files...');
fs.cpSync(serverDir, stageDir, {
  recursive: true,
  filter: (src) => {
    const rel = path.relative(serverDir, src);
    if (!rel) return true;
    const normalized = rel.split(path.sep).join('/');
    if (normalized === 'router.php') return false;
    if (normalized.startsWith('data/app.sqlite')) return false;
    if (normalized === 'data/config.php') return false;
    if (normalized.startsWith('data/uploads/') && normalized !== 'data/uploads/.htaccess') return false;
    if (normalized.startsWith('data/sessions/')) return false;
    if (normalized.endsWith('.DS_Store') || normalized === 'assets/.gitkeep') return false;
    return true;
  },
});

fs.copyFileSync(path.join(rootDir, 'LICENSE'), path.join(stageDir, 'LICENSE'));
fs.copyFileSync(path.join(rootDir, 'README.md'), path.join(stageDir, 'README.md'));

fs.mkdirSync(releasesDir, { recursive: true });
if (fs.existsSync(outZip)) {
  fs.unlinkSync(outZip);
}

console.log(`3. Packaging ${zipName}...`);
execFileSync('zip', ['-rq', outZip, 'mindatelier'], { cwd: tmpRoot, stdio: 'inherit' });

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(`Done! Created ${outZip}`);
