#!/usr/bin/env node
/* The Atlas console-and-width sweep, in Chrome or in Danny's own Zen.

     node .claude/skills/atlas-check/sweep.mjs                    every page, Chrome, six widths
     node .claude/skills/atlas-check/sweep.mjs --zen              the same in Zen
     node .claude/skills/atlas-check/sweep.mjs --widths 1600 map.html crew.html

   Nothing to install: it talks to the browser already on the machine and needs only
   Node 22+ and python3. It serves the repo itself on a spare port, uses a throwaway
   profile, and closes only what it opened. Exit code 1 if anything was wrong.

   The film's video is never fetched: a fresh profile would pull 9 MB from
   one of its two homes (GitHub, then Cloudinary) on every home page load. Headless frame timings mean
   nothing; judge smoothness in the app's browser pane or ask Danny. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const APPS = {
    chrome: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    zen: '/Applications/Zen.app/Contents/MacOS/zen'
};
const args = process.argv.slice(2);
const zen = args.includes('--zen');
const w = args.indexOf('--widths');
const WIDTHS = (w >= 0 ? args.splice(w, 2)[1] : '1280,1600,1920,2560,3440,3840').split(',').map(Number);
const asked = args.filter(a => !a.startsWith('--'));

const hikes = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/hikes.json'), 'utf8'));
const trip = encodeURIComponent(hikes.find(h => h.trip_tag).trip_tag);
const PAGES = asked.length ? asked : ['index.html', 'map.html', 'film.html', 'hike.html?id=tta_47', `trip.html?tag=${trip}`,
    'echoes.html', 'crew.html', 'crew-member.html?name=Will%20R.', 'credits.html', '404.html'];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const sparePort = () => new Promise(r => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); });
});
const OVERFLOW = 'document.documentElement.scrollWidth - document.documentElement.clientWidth';
// as a returning visitor, so the home page opens on its landed sheet
const RETURNING = "try { sessionStorage.setItem('introShown', 'true') } catch (e) {}";

const [webPort, debugPort] = [await sparePort(), await sparePort()];
const base = `http://localhost:${webPort}/`;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-sweep-'));
const server = spawn('python3', ['-m', 'http.server', String(webPort), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
if (zen) fs.writeFileSync(path.join(profile, 'user.js'), [
    ['browser.shell.checkDefaultBrowser', false], ['zen.welcome-screen.seen', true],
    ['app.update.enabled', false], ['app.update.auto', false],
    ['datareporting.policy.dataSubmissionEnabled', false]
].map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${v});`).join('\n'));
const browser = spawn(zen ? APPS.zen : APPS.chrome, zen
    ? ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', String(debugPort)]
    : ['--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'],
{ stdio: 'ignore' });

async function connect() {
    for (let i = 0; i < 120; i++) {
        await sleep(250);
        try {
            const url = zen ? `ws://127.0.0.1:${debugPort}/session`
                : (await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json()).webSocketDebuggerUrl;
            const ws = new WebSocket(url);
            await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
            let n = 0;
            const waiting = {}, listeners = [];
            ws.onmessage = m => {
                const d = JSON.parse(m.data);
                if (d.id) { waiting[d.id]?.(d.result ?? {}); delete waiting[d.id]; } else listeners.forEach(f => f(d));
            };
            return {
                on: f => listeners.push(f),
                send: (method, params = {}, sessionId) => new Promise(r => {
                    waiting[++n] = r;
                    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
                })
            };
        } catch { /* not up yet */ }
    }
    throw new Error('the browser did not open its test door');
}

const VIDEOS = ['*/trailprint-film/*', '*res.cloudinary.com/*/video/*'];

async function chromePage(b, page, bad) {
    const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId: s } = await b.send('Target.attachToTarget', { targetId, flatten: true });
    b.on(d => {
        if (d.sessionId !== s) return;
        const p = d.params;
        if (d.method === 'Runtime.exceptionThrown') bad.add(p.exceptionDetails.exception?.description?.split('\n')[0] || p.exceptionDetails.text);
        if (d.method === 'Runtime.consoleAPICalled' && /error|warning/.test(p.type)) bad.add(`${p.type}: ${p.args.map(a => a.value ?? a.description).join(' ').slice(0, 200)}`);
        if (d.method === 'Network.responseReceived' && p.response.status >= 400) bad.add(`${p.response.status} ${p.response.url}`);
    });
    for (const m of ['Runtime.enable', 'Page.enable', 'Network.enable']) await b.send(m, {}, s);
    await b.send('Network.setBlockedURLs', { urls: VIDEOS }, s);
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: RETURNING }, s);
    return {
        size: width => b.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false }, s),
        go: url => b.send('Page.navigate', { url }, s),
        read: async e => (await b.send('Runtime.evaluate', { expression: e, returnByValue: true }, s)).result?.value,
        close: () => b.send('Target.closeTarget', { targetId })
    };
}

async function zenPage(b, page, bad) {
    const { context } = await b.send('browsingContext.create', { type: 'tab' });
    b.on(d => {
        const p = d.params;
        if (d.method === 'log.entryAdded' && p.source?.context === context && /error|warn/.test(p.level)) bad.add(`${p.level}: ${(p.text || '').slice(0, 200)}`);
        if (d.method === 'network.responseCompleted' && p.context === context && p.response.status >= 400) bad.add(`${p.response.status} ${p.response.url}`);
    });
    return {
        size: width => b.send('browsingContext.setViewport', { context, viewport: { width, height: 1000 }, devicePixelRatio: 1 }),
        go: url => b.send('browsingContext.navigate', { context, url, wait: 'none' }),
        read: async e => (await b.send('script.evaluate', { expression: e, target: { context }, awaitPromise: false })).result?.value,
        close: () => b.send('browsingContext.close', { context })
    };
}

let failed = 0;
try {
    const b = await connect();
    if (zen) {
        await b.send('session.new', { capabilities: {} });
        await b.send('session.subscribe', { events: ['log.entryAdded', 'network.responseCompleted'] });
        await b.send('script.addPreloadScript', { functionDeclaration: `() => { ${RETURNING} }` });
        await b.send('network.addIntercept', { phases: ['beforeRequestSent'], urlPatterns: ['res.cloudinary.com', 'hiker-dan.github.io'].map(hostname => ({ type: 'pattern', hostname })) });
        await b.send('session.subscribe', { events: ['network.beforeRequestSent'] });
        b.on(d => {
            if (d.method !== 'network.beforeRequestSent' || !d.params.isBlocked) return;
            const { request, url = d.params.request.url } = d.params.request;
            b.send(/\/video\/|\/trailprint-film\//.test(url) ? 'network.failRequest' : 'network.continueRequest', { request });
        });
    }
    const queue = [...PAGES];
    const worker = async () => {
        while (queue.length) {
            const page = queue.shift(), bad = new Set(), wide = [];
            const tab = await (zen ? zenPage : chromePage)(b, page, bad);
            await tab.size(WIDTHS[0]);
            await tab.go(base + page);
            await sleep(6000);
            for (const width of WIDTHS) {
                await tab.size(width);
                await sleep(500);
                const over = await tab.read(OVERFLOW);
                if (typeof over !== 'number') bad.add(`could not measure at ${width}`);
                else if (over > 0) wide.push(`${width} (+${over}px)`);
            }
            await tab.close();
            if (bad.size || wide.length) failed++;
            console.log(`${bad.size || wide.length ? 'FAIL' : 'ok  '} ${decodeURIComponent(page)}`
                + (wide.length ? `\n       too wide at ${wide.join(', ')}` : '')
                + [...bad].map(x => `\n       ${x}`).join(''));
        }
    };
    await Promise.all([worker(), worker(), worker()]);
    console.log(`${zen ? 'Zen' : 'Chrome'}: ${PAGES.length - failed} of ${PAGES.length} pages clean at ${WIDTHS.join(', ')}`);
} finally {
    browser.kill(); server.kill();
    await sleep(800);
    try { browser.kill('SIGKILL'); } catch { /* already gone */ }
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
