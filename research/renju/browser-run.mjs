import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

const browser = process.argv[2];
if (!browser) throw new Error('Usage: node research/renju/browser-run.mjs /path/to/chromium');

const profile = await mkdtemp(join(tmpdir(), 'renju-chromium-'));
const server = await createServer({ logLevel: 'silent', server: { host: '127.0.0.1', port: 0 } });
let child;
let socket;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  child = spawn(browser, [
    '--headless', '--no-first-run', '--disable-background-networking', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, `${origin}research/renju/browser.html`,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Chromium debugger startup timed out')), 15000);
    child.on('error', reject);
    child.on('exit', code => reject(new Error(`Chromium exited: ${code}`)));
    child.stderr.on('data', data => {
      const match = data.toString().match(/DevTools listening on ws:\/\/([^/]+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
  });
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    const tabs = await (await fetch(`http://${endpoint}/json/list`)).json();
    page = tabs.find(tab => tab.url.startsWith(origin));
    if (!page) await delay(200);
  }
  if (!page) throw new Error('Benchmark page did not load');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  function evaluate(expression) {
    const request = ++id;
    return new Promise((resolve, reject) => {
      const stop = setTimeout(() => {
        socket.removeEventListener('message', onMessage);
        reject(new Error('Chromium evaluation timed out'));
      }, 5000);
      function onMessage({ data }) {
        const reply = JSON.parse(data);
        if (reply.id !== request) return;
        clearTimeout(stop);
        socket.removeEventListener('message', onMessage);
        if (reply.error || reply.result.exceptionDetails) reject(new Error(JSON.stringify(reply)));
        else resolve(reply.result.result.value);
      }
      socket.addEventListener('message', onMessage);
      socket.send(JSON.stringify({ id: request, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
    });
  }
  let finished;
  for (let i = 0; i < 120 && !finished; i++) {
    finished = await evaluate("document.querySelector('#output')?.dataset.finished");
    if (!finished) await delay(500);
  }
  const report = await evaluate("document.querySelector('#output')?.textContent");
  if (finished !== 'true') throw new Error(report ?? 'Benchmark failed to complete');
  console.log(report);
} finally {
  socket?.close();
  if (child?.pid && child.exitCode === null && !child.signalCode) {
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.kill('SIGTERM');
    await exited;
  }
  await server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}
