'use strict';
/**
 * Sends one OpenClaw chat request from the Windows app's main process. The window's own requests would be
 * blocked by the browser's cross-origin rules when the gateway is on another address, so the request is made
 * here instead. Only http and https addresses are accepted, and the request has a time limit.
 */
const http = require('http');
const https = require('https');

const TIMEOUT_MS = 120000;

function openclawChat({ url, method = 'POST', headers = {}, body = '' }) {
  let target;
  try { target = new URL(url); } catch { return Promise.reject(new Error('The OpenClaw address is not a valid URL.')); }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return Promise.reject(new Error('The OpenClaw address must start with http:// or https://.'));
  const lib = target.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(target, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error('OpenClaw did not answer in time.')));
    req.on('error', reject);
    req.end(body);
  });
}

module.exports = { openclawChat, TIMEOUT_MS };
