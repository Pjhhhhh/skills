#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const { forEachRequired } = require('./required-collection.cjs');

const VALID_CASES = ['healthy', 'missing-header', 'lost-write', 'wrong-record-id', 'healthy-recovery', 'all'];

function options(argv) {
    if (argv.length === 1 && argv[0] === '--help') {
        console.log('用法：node verify-example.cjs --output <新的绝对目录> --playwright-module <已有模块绝对路径> [--case healthy|missing-header|lost-write|wrong-record-id|healthy-recovery|all]');
        return null;
    }
    const seen = new Set();
    const values = { '--case': 'all' };
    for (let i = 0; i < argv.length; i += 2) {
        const flag = argv[i];
        const value = argv[i + 1];
        if (!['--output', '--playwright-module', '--case'].includes(flag) || !value || value.startsWith('--') || seen.has(flag)) {
            throw new Error(`参数无效或缺少取值：${flag}`);
        }
        seen.add(flag);
        values[flag] = value;
    }
    for (const key of ['--output', '--playwright-module']) {
        if (!values[key] || !path.isAbsolute(values[key])) throw new Error(`${key}需要绝对路径`);
    }
    if (!VALID_CASES.includes(values['--case'])) throw new Error('--case无效');
    if (fs.existsSync(values['--output'])) throw new Error('输出目录已存在，需指定新目录以保留原件');
    return { output: values['--output'], module: values['--playwright-module'], selected: values['--case'] };
}

const writeJSON = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });

function probePortClosed(targetUrl) {
    const { hostname, port } = new URL(targetUrl);
    return new Promise(resolve => {
        const socket = net.createConnection({ host: hostname, port: Number(port) });
        socket.setTimeout(1000);
        socket.once('connect', () => { socket.destroy(); resolve(false); });
        socket.once('timeout', () => { socket.destroy(); resolve(false); });
        socket.once('error', error => { socket.destroy(); resolve(error.code === 'ECONNREFUSED'); });
    });
}

async function verifyPortProbe() {
    const hung = net.createServer(socket => socket.on('error', () => {}));
    await new Promise((resolve, reject) => { hung.once('error', reject); hung.listen(0, '127.0.0.1', resolve); });
    const hungUrl = `http://127.0.0.1:${hung.address().port}`;
    try {
        assert.equal(await probePortClosed(hungUrl), false, '挂起监听端口不应判为已关闭');
    } finally {
        await new Promise(resolve => hung.close(() => resolve()));
    }
    assert.equal(await probePortClosed(hungUrl), true, '已关闭监听端口应判为已关闭');
}

async function startServer(folder, mode) {
    const child = spawn('python3', [path.join(__dirname, '../assets/example-app/server.py'), '--data-dir', path.join(folder, 'data'), '--mode', mode, '--port', '0'], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    const log = fs.createWriteStream(path.join(folder, 'server.log'), { flags: 'wx' });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    child.once('close', () => log.end());
    let line = '';
    const ready = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('样例服务10秒内未就绪')), 10000);
        const done = (callback, value) => { clearTimeout(timer); callback(value); };
        child.once('error', error => done(reject, error));
        child.once('exit', code => done(reject, new Error(`样例服务在就绪前退出：${code}`)));
        child.stdout.on('data', chunk => {
            line += chunk.toString();
            if (line.includes('\n')) {
                try { done(resolve, JSON.parse(line.slice(0, line.indexOf('\n')))); }
                catch (error) { done(reject, error); }
            }
        });
    });
    return { child, ready };
}

async function stopServer(server, url) {
    if (!server) return { stopped: true, started: false };
    const child = server.child;
    if (child.exitCode === null && child.signalCode === null) {
        await new Promise((resolve, reject) => {
            const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
            child.once('exit', () => { clearTimeout(timer); resolve(); });
            child.once('error', error => { clearTimeout(timer); reject(error); });
            child.kill('SIGTERM');
        });
    }
    const portClosed = url ? await probePortClosed(url) : true;
    return { started: true, pid: child.pid, stopped: child.exitCode !== null || child.signalCode !== null, portClosed, exitCode: child.exitCode, signal: child.signalCode };
}

async function runCase(chromium, output, name, mode) {
    const folder = path.join(output, name);
    fs.mkdirSync(folder);
    const result = { name, mode, scenarioStatus: 'FAIL', checks: [], cleanup: null };
    let stage = 'environment', server, browser, context, page, url, created;
    const expectedRecords = [];
    const network = [];
    async function getJSON(route) {
        const response = await fetch(url + route);
        const body = await response.text();
        network.push({ source: 'controller', method: 'GET', url: url + route, status: response.status, body });
        assert.equal(response.status, 200, `${route}应成功`);
        return JSON.parse(body);
    }
    async function readPageRecords() {
        const rows = await page.locator('#records-body').getByRole('row').all();
        return Promise.all(rows.map(async row => {
            const values = [];
            await forEachRequired(row.getByRole('cell'), '记录列表行单元格', async cell => {
                values.push(await cell.innerText());
            });
            return values;
        }));
    }
    async function submitRecord(recordName, verifyResetBeforeSubmit = false) {
        await page.getByLabel('记录名称').fill(recordName);
        if (verifyResetBeforeSubmit) {
            assert.equal(await page.locator('#create-state').innerText(), '', '再次输入时应清空旧受理提示');
        }
        const responsePromise = page.waitForResponse(response => response.url() === url + '/api/records' && response.request().method() === 'POST');
        await page.getByRole('button', { name: '新增记录', exact: true }).click();
        const response = await responsePromise;
        assert.equal(response.status(), 201);
        const responseBody = await response.text();
        network.push({ source: 'create-response-body', url: response.url(), status: response.status(), body: responseBody });
        const item = JSON.parse(responseBody);
        assert.equal(item.name, recordName);
        assert.equal(typeof item.id, 'string');
        await page.getByText('记录已受理', { exact: true }).waitFor({ state: 'visible' });
        assert.equal(await page.getByLabel('记录名称').inputValue(), '', '受理后应清空输入框');
        return item;
    }
    try {
        server = await startServer(folder, mode);
        const ready = await server.ready;
        url = ready.url;
        result.runtime = ready;
        const health = await getJSON('/health');
        assert.equal(health.version, 'app-acceptance-example-v1');
        assert.equal(health.pid, server.child.pid);
        result.checks.push('实际健康版本和进程归属');
        browser = await chromium.launch({ headless: true, downloadsPath: path.join(folder, 'browser-downloads') });
        context = await browser.newContext({ viewport: { width: 1100, height: 800 }, acceptDownloads: true });
        await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
        context.on('request', request => network.push({ source: 'browser', method: request.method(), url: request.url(), body: request.postData() }));
        context.on('response', response => network.push({ source: 'browser-response', url: response.url(), status: response.status() }));
        page = await context.newPage();
        await page.goto(url + '/');
        await page.waitForFunction(() => document.querySelector('#load-state')?.dataset.loaded === 'true');

        stage = 'required-headers';
        const headers = page.locator('thead th');
        result.headerCount = await forEachRequired(headers, '记录列表表头', async element => assert.ok((await element.innerText()).trim()));
        assert.deepEqual(await headers.allTextContents(), ['编号', '记录名称']);
        assert.equal(await page.locator('#empty-state').isVisible(), true);
        result.checks.push('空业务数据下必要表头存在且覆盖完整');
        await page.screenshot({ path: path.join(folder, 'default-entry.png'), fullPage: true });

        stage = 'create-http';
        created = await submitRecord('验收记录，含"引号",CSV');
        expectedRecords.push(created);
        result.createdRecord = created;
        if (name === 'healthy-recovery') {
            const secondCreated = await submitRecord('恢复链连续第二条记录', true);
            expectedRecords.push(secondCreated);
            result.secondCreatedRecord = secondCreated;
        }
        result.pageRecords = { afterCreate: await readPageRecords() };
        result.checks.push('通过表单发起 POST 并读取受理记录');
        await page.screenshot({ path: path.join(folder, 'created.png'), fullPage: true });

        stage = 'persistence-readback';
        await page.reload();
        await page.waitForFunction(() => document.querySelector('#load-state')?.dataset.loaded === 'true');
        result.pageRecords.afterReload = await readPageRecords();
        const independent = await getJSON('/api/records');
        result.independentReadback = independent;
        assert.deepEqual(independent.records, expectedRecords, '持久终态缺少已受理记录');
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'data/records.json'), 'utf8')), expectedRecords);
        result.checks.push('独立 GET 与持久文件均包含全部受理记录');

        stage = 'export-file';
        const downloadPromise = page.waitForEvent('download');
        await page.getByRole('link', { name: '导出CSV', exact: true }).click();
        const download = await downloadPromise;
        assert.equal(await download.failure(), null);
        const csv = path.join(folder, 'records.csv');
        await download.saveAs(csv);
        const parsed = spawnSync('python3', ['-c', 'import csv,json,sys; print(json.dumps(list(csv.DictReader(open(sys.argv[1], encoding="utf-8", newline=""))), ensure_ascii=False))', csv], { env: process.env, encoding: 'utf8' });
        assert.equal(parsed.status, 0, parsed.stderr);
        result.csvRecords = JSON.parse(parsed.stdout);
        assert.deepEqual(result.csvRecords, expectedRecords);
        result.checks.push('实际下载CSV并解析全部记录及特殊字符');

        stage = 'page-record-identity';
        const expectedPageRecords = expectedRecords.map(item => [item.id, item.name]);
        assert.deepEqual(
            result.pageRecords,
            { afterCreate: expectedPageRecords, afterReload: expectedPageRecords },
            '新增和刷新后的页面应显示已受理记录的编号与名称',
        );
        result.checks.push('新增和刷新后同一行的编号和名称均与受理记录一致');
        result.scenarioStatus = 'PASS';
    } catch (error) {
        result.failure = { stage, message: error.message, stack: error.stack };
    } finally {
        try {
            if (page) await page.screenshot({ path: path.join(folder, 'final.png'), fullPage: true });
            if (context) await context.tracing.stop({ path: path.join(folder, 'trace.zip') });
        } catch (error) { result.captureError = error.message; }
        try { if (browser) await browser.close(); }
        catch (error) { result.browserCloseError = error.message; }
        try { result.cleanup = await stopServer(server, url); }
        catch (error) { result.cleanup = { stopped: false, error: error.message }; }
        writeJSON(path.join(folder, 'network.json'), network);
    }
    try {
        assert.equal(result.cleanup.stopped, true);
        if (result.cleanup.started) assert.equal(result.cleanup.portClosed, true);
        assert.equal(result.captureError, undefined);
        assert.equal(result.browserCloseError, undefined);
        for (const file of ['final.png', 'trace.zip', 'network.json', 'data/records.json', 'data/http.jsonl']) assert.ok(fs.statSync(path.join(folder, file)).size > 0, `原件缺失：${file}`);
        if (result.csvRecords) {
            assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'data/records.json'), 'utf8')), expectedRecords);
            const csvText = fs.readFileSync(path.join(folder, 'records.csv'), 'utf8');
            for (const item of expectedRecords) assert.ok(csvText.includes(item.id));
        }
        result.evidenceReadableAfterCleanup = true;
    } catch (error) {
        result.evidenceReadableAfterCleanup = false;
        if (result.scenarioStatus === 'PASS') result.failure = { stage: 'cleanup-evidence', message: error.message };
        result.scenarioStatus = 'FAIL';
        result.cleanupEvidenceError = error.message;
    }
    writeJSON(path.join(folder, 'result.json'), result);
    return result;
}

async function main() {
    const args = options(process.argv.slice(2));
    if (!args) return;
    const { chromium } = require(args.module);
    if (!chromium?.launch) throw new Error('指定模块没有Playwright chromium.launch');
    await verifyPortProbe();
    fs.mkdirSync(args.output);
    const definitions = [
        { name: 'healthy', mode: 'healthy' },
        { name: 'missing-header', mode: 'missing-header', failureStage: 'required-headers', errorText: '必要对象集合为空：记录列表表头' },
        { name: 'lost-write', mode: 'lost-write', failureStage: 'persistence-readback', errorText: '持久终态缺少已受理记录' },
        { name: 'wrong-record-id', mode: 'wrong-record-id', failureStage: 'page-record-identity', errorText: '新增和刷新后的页面应显示已受理记录的编号与名称' },
        { name: 'healthy-recovery', mode: 'healthy' },
    ].filter(value => args.selected === 'all' || value.name === args.selected);
    const cases = [];
    for (const definition of definitions) {
        const actual = await runCase(chromium, args.output, definition.name, definition.mode);
        const expected = definition.failureStage ? 'FAIL' : 'PASS';
        let expectedOutcomeObserved = definition.failureStage
            ? actual.scenarioStatus === 'FAIL' && actual.failure?.stage === definition.failureStage && actual.failure.message.includes(definition.errorText)
            : actual.scenarioStatus === 'PASS';
        if (expectedOutcomeObserved && definition.mode === 'wrong-record-id') {
            const wrongPageRecords = [[`${actual.createdRecord.id}-wrong`, actual.createdRecord.name]];
            expectedOutcomeObserved = isDeepStrictEqual(actual.pageRecords, { afterCreate: wrongPageRecords, afterReload: wrongPageRecords });
        }
        cases.push({ expectedScenarioStatus: expected, expectedFailureStage: definition.failureStage || null, expectedOutcomeObserved, ...actual });
    }
    const summary = { selected: args.selected, portProbeSelfCheck: 'PASS', selfCheckStatus: cases.every(value => value.expectedOutcomeObserved && value.evidenceReadableAfterCleanup) ? 'PASS' : 'FAIL', cases };
    writeJSON(path.join(args.output, 'result.json'), summary);
    console.log(JSON.stringify({ output: args.output, selfCheckStatus: summary.selfCheckStatus, cases: cases.map(value => ({ name: value.name, scenarioStatus: value.scenarioStatus, expectedOutcomeObserved: value.expectedOutcomeObserved, failureStage: value.failure?.stage || null })) }, null, 2));
    process.exitCode = args.selected === 'all' ? (summary.selfCheckStatus === 'PASS' ? 0 : 1) : (cases[0].scenarioStatus === 'PASS' && cases[0].evidenceReadableAfterCleanup ? 0 : 1);
}

main().catch(error => { console.error(error.message); process.exitCode = 2; });
