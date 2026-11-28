#!/usr/bin/env node
// `npm test`: one command for every suite.
// 1. Unit checks that need only Node (AI prompt-lab scoring, PHP-lite vs real PHP when php is installed).
// 2. Browser suites against the local dev server (fake Upstash + real API handlers), when Playwright is available.
//    Uses a system Chrome automatically (see test/_pw.js). Install with: npm i --no-save playwright
// A suite fails if it exits non-zero, prints a line starting with FAIL, or reports unexpected page errors.
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const T = __dirname;
const PORT = 3111;

const UNIT = ['ai.js'];
const BROWSER = ['ui.js', 'ui2.js', 'ui3.js', 'studio.js', 'studio3.js', 'studio4.js', 'studio5.js', 'admin_studio.js', 'words.js', 'sbcheck.js', 'labs.js', 'wc.js'];

const has = (mod) => { try { require.resolve(mod); return true; } catch { return false; } };
const hasBin = (bin) => spawnSync('sh', ['-c', `command -v ${bin}`]).status === 0;

function judge(name, r) {
  const out = (r.stdout || '') + (r.stderr || '');
  const reasons = [];
  if (r.status !== 0) reasons.push(`exit ${r.status}`);
  if (/^FAIL\b/m.test(out)) reasons.push('FAIL line');
  // "errors: [...]" / "errs: [...]" dumps: anything other than the expected 400 from the deliberate bad-ID login is a failure.
  const dumps = out.match(/err(?:or)?s:\s*\[[\s\S]*?\]/g) || [];
  for (const d of dumps) {
    const items = (d.match(/'[^']*'|"[^"]*"/g) || []).filter((s) => !/status of 400/.test(s));
    if (items.length) reasons.push('page errors: ' + items.join(', ').slice(0, 200));
  }
  if (/^bad:\s*[1-9]/m.test(out)) reasons.push('bad count');
  return { name, ok: reasons.length === 0, reasons, out };
}

function run(file) {
  return spawnSync(process.execPath, ['-r', path.join(T, '_pw.js'), path.join(T, file)], {
    cwd: path.join(T, '..'), encoding: 'utf8', timeout: 240000, env: { ...process.env, PORT: String(PORT) },
  });
}

(async () => {
  const results = [];
  for (const f of UNIT) {
    const r = spawnSync(process.execPath, [path.join(T, f)], { cwd: path.join(T, '..'), encoding: 'utf8', timeout: 60000 });
    results.push(judge(f, r));
  }
  if (hasBin('php')) results.push(judge('php/diff.js', spawnSync(process.execPath, [path.join(T, 'php/diff.js')], { cwd: path.join(T, '..'), encoding: 'utf8', timeout: 120000 })));
  else console.log('skip  php/diff.js (php not installed)');

  if (!has('playwright')) {
    console.log('skip  browser suites (run: npm i --no-save playwright)');
  } else {
    // Fresh dev server (fresh fake Redis) per suite, so PIN lockouts and seeded data never leak between suites.
    const start = () => new Promise((res, rej) => {
      const server = spawn(process.execPath, [path.join(T, 'dev.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
      const t = setTimeout(() => rej(new Error('dev server did not start')), 10000);
      server.stdout.on('data', (d) => { if (String(d).includes('dev on')) { clearTimeout(t); res(server); } });
      server.on('exit', (c) => { clearTimeout(t); rej(new Error('dev server exited ' + c + ' (is port ' + PORT + ' busy?)')); });
    });
    const stop = (srv) => new Promise((res) => { srv.removeAllListeners('exit'); srv.on('exit', res); srv.kill(); });
    for (const f of BROWSER) { const srv = await start(); try { results.push(judge(f, run(f))); } finally { await stop(srv); } }
  }

  let failed = 0;
  for (const r of results) {
    console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.name}${r.ok ? '' : '  (' + r.reasons.join('; ') + ')'}`);
    if (!r.ok) { failed++; if (process.env.VERBOSE) console.log(r.out); }
  }
  console.log(`\n${results.length - failed}/${results.length} suites passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
