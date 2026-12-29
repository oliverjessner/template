const { version } = require('../../../package.json');
const { productName, identifier } = require('../../../src-tauri/tauri.conf.json');

function appInfo() {
    return { name: productName, version, identifier };
}

module.exports = { appInfo };
