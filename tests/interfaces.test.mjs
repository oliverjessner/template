import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import pkg from '../package.json' with { type: 'json' };
import tauri from '../src-tauri/tauri.conf.json' with { type: 'json' };

const info = { name: tauri.productName, version: pkg.version, identifier: tauri.identifier };

function run(file, args = [], input = '') {
    const script = fileURLToPath(new URL('../bin/' + file, import.meta.url));
    const child = spawnSync(process.execPath, [script, ...args], {
        cwd: new URL('.', import.meta.url),
        input,
        encoding: 'utf8',
        timeout: 5000,
    });
    if (child.error) throw child.error;
    return child;
}

test('CLI reports the desktop identity from any working directory', () => {
    assert.match(run('cli.js', ['--help']).stdout, /info \[--json\]/);
    assert.equal(run('cli.js', ['--version']).stdout.trim(), info.version);
    assert.equal(run('cli.js', ['info']).stdout.trim(), `${info.name} ${info.version} (${info.identifier})`);
    const result = run('cli.js', ['info', '--json']);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), info);
    const invalid = run('cli.js', ['info', '--write']);
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, '');
    assert.match(invalid.stderr, /Usage/);
});

const request = (id, method, params) => JSON.stringify({ jsonrpc: '2.0', id, method, params });
const initialize = request(0, 'initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '1' },
});
const initialized = request(undefined, 'notifications/initialized');

function exchange(...lines) {
    const result = run('mcp.js', [], lines.join('\n') + '\n');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    return result.stdout
        .trim()
        .split('\n')
        .map(line => JSON.parse(line));
}

test('MCP stdio negotiates a session and exposes the same read-only app info', () => {
    const responses = exchange(
        initialize,
        initialized,
        request('ping', 'ping'),
        request(1, 'tools/list'),
        request(2, 'tools/call', { name: 'app_info', arguments: {} })
    );
    assert.deepEqual(
        responses.map(message => message.id),
        [0, 'ping', 1, 2]
    );
    const [hello, pong, list, call] = responses.map(message => message.result);
    assert.equal(hello.protocolVersion, '2025-06-18');
    assert.deepEqual(hello.serverInfo, { name: info.name, version: info.version });
    assert.deepEqual(pong, {});
    assert.deepEqual(
        list.tools.map(tool => tool.name),
        ['app_info']
    );
    assert.equal(list.tools[0].annotations.readOnlyHint, true);
    assert.deepEqual(call.structuredContent, info);
    assert.deepEqual(JSON.parse(call.content[0].text), info);
});

test('MCP rejects premature, malformed and unsupported calls without losing the session', () => {
    const responses = exchange(
        request(1, 'tools/list'),
        '{bad json',
        initialize,
        request(2, 'tools/list'),
        initialized,
        request(3, 'tools/call', { name: 'delete' }),
        request(4, 'tools/call', { name: 'app_info', arguments: { extra: true } }),
        request(5, 'unknown'),
        request(6, 'tools/call', { name: 'app_info' })
    );
    assert.deepEqual(
        responses.map(message => message.error?.code),
        [-32000, -32700, undefined, -32000, -32602, -32602, -32601, undefined]
    );
    assert.deepEqual(responses.at(-1).result.structuredContent, info);
});
