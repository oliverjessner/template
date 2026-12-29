#!/usr/bin/env node
const { once } = require('node:events');
const { createSession, error } = require('../src/server/mcp/session.js');

const handle = createSession();

function parseLine(line) {
    let request;
    try {
        request = JSON.parse(line);
    } catch {
        return error(null, -32700, 'Invalid JSON');
    }
    return handle(request);
}

async function serve() {
    // Limit unfinished messages before parsing. Only JSON-RPC responses belong on stdout.
    let pending = Buffer.alloc(0);
    for await (const chunk of process.stdin) {
        pending = Buffer.concat([pending, chunk]);
        let end;
        while ((end = pending.indexOf(10)) !== -1) {
            if (end > 1024 * 1024) throw new Error('MCP request exceeds 1 MiB');
            const line = pending.toString('utf8', 0, end).trim();
            pending = pending.subarray(end + 1);
            if (!line) continue;
            const response = parseLine(line);
            if (response && !process.stdout.write(JSON.stringify(response) + '\n')) await once(process.stdout, 'drain');
        }
        if (pending.length > 1024 * 1024) throw new Error('MCP request exceeds 1 MiB');
    }
}

serve().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
