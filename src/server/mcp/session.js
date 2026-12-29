const { appInfo } = require('../services/app-info.js');

const versions = ['2025-11-25', '2025-06-18'];
const tool = {
    name: 'app_info',
    description: 'Read the application name, version and bundle identifier.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
};

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const error = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

function createSession() {
    let state = 'new';

    return request => {
        if (!record(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
            return error(null, -32600, 'Invalid request');
        }
        const { id, method, params = {} } = request;
        if (id === undefined) {
            if (method === 'notifications/initialized' && state === 'initializing' && record(params)) state = 'ready';
            return;
        }
        if (typeof id !== 'string' && !Number.isSafeInteger(id)) return error(null, -32600, 'Invalid request ID');
        if (!record(params)) return error(id, -32602, 'Expected named parameters');

        const result = value => ({ jsonrpc: '2.0', id, result: value });
        if (method === 'ping') return result({});
        if (method === 'initialize') {
            if (state !== 'new') return error(id, -32600, 'Already initialized');
            const { protocolVersion, capabilities, clientInfo } = params;
            if (
                typeof protocolVersion !== 'string' ||
                !record(capabilities) ||
                typeof clientInfo?.name !== 'string' ||
                typeof clientInfo?.version !== 'string'
            )
                return error(id, -32602, 'Invalid initialization parameters');

            state = 'initializing';
            const { name, version } = appInfo();
            return result({
                protocolVersion: versions.includes(protocolVersion) ? protocolVersion : versions[0],
                capabilities: { tools: {} },
                serverInfo: { name, version },
            });
        }
        if (state !== 'ready') return error(id, -32000, 'Initialize the MCP session first');
        if (method === 'tools/list') {
            if (params.cursor !== undefined) return error(id, -32602, 'No continuation cursor');
            return result({ tools: [tool] });
        }
        if (method === 'tools/call') {
            if (params.name !== tool.name) return error(id, -32602, 'Unknown tool');
            const { arguments: args = {} } = params;
            if (!record(args) || Object.keys(args).length) return error(id, -32602, 'Expected no arguments');
            const info = appInfo();
            return result({ content: [{ type: 'text', text: JSON.stringify(info) }], structuredContent: info });
        }
        return error(id, -32601, 'Method not found');
    };
}

module.exports = { createSession, error };
