const { createServer } = require('node:http');
const { readFile, realpath } = require('node:fs/promises');
const { join, extname, sep } = require('node:path');
const { once } = require('node:events');
const { appInfo } = require('./services/app-info.js');
const { app } = require('../../src-tauri/tauri.conf.json');

const types = new Map(
    Object.entries({
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.woff2': 'font/woff2',
        '.woff': 'font/woff',
        '.ttf': 'font/ttf',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.jpg': 'image/jpeg',
        '.ico': 'image/x-icon',
    })
);

// Only the preview serves HTTP. The desktop app reads its bundled frontend directly.
async function preview(url, method = 'GET') {
    if (!['GET', 'HEAD'].includes(method)) return { status: 405 };
    let path;
    try {
        path = decodeURIComponent(url.split('?')[0]);
    } catch {
        return { status: 400 };
    }
    if (path === '/api/info') return { status: 200, type: 'application/json', body: JSON.stringify(appInfo()) };
    if (path === '/') path = '/index.html';
    if (
        !path.startsWith('/') ||
        path.includes('\\') ||
        path.includes('\0') ||
        path.split('/').some(part => part.startsWith('.'))
    )
        return { status: 404 };
    const type = types.get(extname(path));
    if (!type) return { status: 404 };
    try {
        const root = await realpath(join(__dirname, '../public'));
        const file = await realpath(join(root, path));
        if (!file.startsWith(root + sep)) return { status: 404 };
        return { status: 200, type, body: await readFile(file) };
    } catch (error) {
        if (['ENOENT', 'EISDIR', 'ENOTDIR', 'ENAMETOOLONG'].includes(error.code)) return { status: 404 };
        throw error;
    }
}

async function startServer(port = 4173) {
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid preview port');
    const server = createServer(async (req, res) => {
        try {
            const { status, type, body } = await preview(req.url, req.method);
            res.writeHead(status, {
                'Content-Type': type ?? 'text/plain',
                'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': app.security.csp,
                'Cache-Control': 'no-store',
                ...(status === 405 ? { Allow: 'GET, HEAD' } : {}),
            });
            res.end(req.method === 'HEAD' ? undefined : body);
        } catch (error) {
            console.error(error.message);
            res.writeHead(500).end();
        }
    });
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
    return server;
}

module.exports = { startServer, preview };
if (require.main === module) {
    startServer(Number(process.env.PORT ?? 4173))
        .then(server => console.log('Preview at http://127.0.0.1:' + server.address().port))
        .catch(error => {
            console.error(error.message);
            process.exitCode = 1;
        });
}
