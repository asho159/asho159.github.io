// Export the editable Blender master. The v10 procedural exporter is archived.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, renameSync, rmSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const source = fileURLToPath(new URL('./gcs30-reference.blend', import.meta.url));
const output = fileURLToPath(new URL('../src/car-assets/gcs30.glb', import.meta.url));
const script = fileURLToPath(new URL('./export-gcs30.py', import.meta.url));
if (!existsSync(source)) throw new Error('Missing Blender master: ' + source);

const temp = mkdtempSync(join(dirname(output), '.gcs30-export-'));
try {
  const candidate = join(temp, 'gcs30.glb');
  execFileSync('blender', [
    '--background', source, '--python-exit-code', '1', '--python', script, '--', candidate,
  ], {stdio: 'inherit'});
  renameSync(candidate, output);
} finally {
  rmSync(temp, {recursive: true, force: true});
}
