import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
for (const file of ['bridge.js', 'content.js', 'provider.js', 'worker.js']) {
  const result = spawnSync(process.execPath, ['--check', fileURLToPath(new URL(file, import.meta.url))], {stdio: 'inherit'});
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log('Bridge JavaScript syntax and manifest JSON validated; browser behavior requires separate tests.');
