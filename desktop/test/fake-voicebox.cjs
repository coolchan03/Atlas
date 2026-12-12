'use strict';
// A stand-in for the voicebox server: /health, a profile list, and a few bytes of "audio". Takes the same --host and --port arguments.
const http = require('node:http');
const arg = (n) => process.argv[process.argv.indexOf(n) + 1];
http.createServer((req, res) => {
  if (req.url === '/health') { res.setHeader('content-type', 'application/json'); res.end('{"status":"ok"}'); return; }
  if (req.url === '/profiles') { res.setHeader('content-type', 'application/json'); res.end('[{"id":"p1","name":"Test"}]'); return; }
  if (req.url === '/audio/g1') { res.setHeader('content-type', 'audio/wav'); res.end(Buffer.from([82, 73, 70, 70])); return; }
  if (req.method === 'POST' && req.url === '/profiles/p1/samples') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ type: String(req.headers['content-type']).split(';')[0], text: Buffer.concat(chunks).toString('latin1') })); });
    return;
  }
  res.statusCode = 404; res.end();
}).listen(Number(arg('--port')), arg('--host'));
