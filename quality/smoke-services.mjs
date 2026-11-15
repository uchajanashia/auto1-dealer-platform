import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';

// Starts only the locally built foundation jars, with isolated test ports.
// Never contacts an auction, starts infrastructure, or changes a database.
const root = fileURLToPath(new URL('../', import.meta.url));
const names = ['core-api','connector-manheim','connector-copart','connector-iaa','analytics'];
for (const [index, name] of names.entries()) {
  const target = join(root, 'services', name, 'target');
  const jars = (await readdir(target)).filter(n => n.endsWith('.jar') && !n.startsWith('original-'));
  assert.equal(jars.length, 1, 'Build one executable jar for ' + name + ' first.');
  const port = 18180 + index;
  // This Windows host cannot connect JDK AF_UNIX loopback sockets. A nonexistent
  // socket directory makes OpenJDK PipeImpl fall back to TCP; no global settings
  // or filesystem changes. Linux/container runtimes do not need this argument.
  const localJvmArgs = process.platform === 'win32'
    ? ['-Djdk.net.unixdomain.tmpdir=' + join(tmpdir(), 'auto1-no-unix-' + randomUUID(), 'missing')]
    : [];
  const child = spawn('java', [...localJvmArgs, '-jar', join(target,jars[0]), '--server.port=' + port,
    '--spring.profiles.active=standalone'], {stdio: ['ignore','ignore','ignore'], windowsHide: true});
  let exitCode;
  let spawnError;
  child.on('exit', code => {exitCode = code;});
  child.on('error', error => {spawnError = error;});
  try {
    const base = 'http://127.0.0.1:' + port;
    let ready = false;
    for (let attempt = 0; attempt < 120; attempt++) {
      if (spawnError) throw spawnError;
      if (exitCode !== undefined) throw new Error(name + ' exited before readiness: ' + exitCode);
      try {
        const response = await fetch(base + '/actuator/health', {signal: AbortSignal.timeout(1000)});
        if (response.ok && (await response.json()).status === 'UP') {ready = true; break;}
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    assert.ok(ready, name + ' must start within 60 seconds');
    if (name === 'core-api') {
      const catalog = await fetch(base + '/api/v1/catalog');
      assert.equal(catalog.status,200);
      assert.deepEqual(await catalog.json(), {items:[],total:0,page:0,size:24});
      assert.equal((await fetch(base + '/api/v1/catalog/not-present')).status,404);
      const admin = await fetch(base + '/api/v1/admin/source-listings', {redirect:'manual'});
      assert.ok([401,403].includes(admin.status), 'Admin must deny unauthenticated access');
    }
    const internal = await fetch(base + '/internal/v1/status', {redirect:'manual'});
    assert.ok([401,403].includes(internal.status), 'Internal routes must deny unauthenticated access');
    console.log('PASS ' + name + ': health and foundation access boundaries');
  } finally {
    if (child.exitCode === null && child.pid) {
      await new Promise(resolve => {child.once('exit', resolve); child.kill();});
    }
  }
}
