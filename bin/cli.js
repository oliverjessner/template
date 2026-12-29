#!/usr/bin/env node
const { name } = require('../package.json');
const { appInfo } = require('../src/server/services/app-info.js');

const args = process.argv.slice(2);
const usage = `Usage: ${name} info [--json] | --version | --help`;

if (!args.length || (args.length === 1 && ['--help', '-h'].includes(args[0]))) {
    console.log(usage);
} else if (args.length === 1 && ['--version', '-v'].includes(args[0])) {
    console.log(appInfo().version);
} else if (args[0] === 'info' && (args.length === 1 || (args.length === 2 && args[1] === '--json'))) {
    const info = appInfo();
    console.log(args[1] ? JSON.stringify(info) : `${info.name} ${info.version} (${info.identifier})`);
} else {
    console.error(usage);
    process.exitCode = 2;
}
