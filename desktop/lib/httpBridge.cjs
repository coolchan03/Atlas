'use strict';
/**
 * Sends one web request from the desktop process for the app's own window. A web page may only call services that
 * allow browsers, so without this many MCP tool servers would fail in the Windows app while working on the phone.
 * Secure addresses only (plain http is allowed for this computer), with a time limit and a size limit.
 */
const MAX_BODY_CHARS = 2 * 1024 * 1024;
const TIMEOUT_MS = 90 * 1000;
const METHODS = new Set(['GET', 'POST', 'DELETE']);
const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

function createHttpBridge({ fetch }) {
  return async function request(address, init = {}) {
    try {
      const url = new URL(String(address));
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL.has(url.hostname))) throw new Error('Only secure (https) addresses can be used.');
      const method = String(init.method || 'GET').toUpperCase();
      if (!METHODS.has(method)) throw new Error('That kind of request is not allowed.');
      const headers = {};
      for (const [name, value] of Object.entries(init.headers || {})) headers[name] = String(value);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await fetch(url.href, { method, headers, body: method === 'GET' ? undefined : String(init.body ?? ''), signal: controller.signal });
        const body = (await res.text()).slice(0, MAX_BODY_CHARS);
        return { status: res.status, headers: Object.fromEntries(res.headers), body };
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      return { __err: { message: String((e && e.message) || e) } };
    }
  };
}

module.exports = { createHttpBridge };
