// Run once as Administrator: npm install node-windows && node windows-service.cjs
const { Service } = require('node-windows');
const path = require('node:path');
const svc = new Service({ name: 'ERP Device Gateway', script: path.join(__dirname, 'src', 'server.ts'), nodeOptions: ['--import', 'tsx'], workingDirectory: __dirname });
svc.on('install', () => svc.start());
svc.install();
