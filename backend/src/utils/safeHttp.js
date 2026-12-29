// Outbound requests to user-supplied URLs (website callbacks). Blocks private
// networks at DNS-resolution time (no SSRF / DNS rebinding), never follows
// redirects, and always times out.
const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');
const env = require('../config/env');

const blocked = new net.BlockList();
[['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]
  .forEach(([ip, bits]) => blocked.addSubnet(ip, bits, 'ipv4'));
[['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96]]
  .forEach(([ip, bits]) => blocked.addSubnet(ip, bits, 'ipv6'));

function isPrivate(address) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return blocked.check(mapped[1], 'ipv4');
  return blocked.check(address, net.isIPv6(address) ? 'ipv6' : 'ipv4');
}

function guardedLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    if (!env.allowPrivateCallbacks && addresses.some((a) => isPrivate(a.address))) {
      return callback(new Error('Callback host resolves to a private address'));
    }
    if (options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

function assertPublicUrl(value) {
  const url = new URL(value);
  if (env.allowPrivateCallbacks) return url;
  if (url.protocol !== 'https:') throw new Error('URL must use https');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || (net.isIP(host) && isPrivate(host))) throw new Error('URL must be publicly reachable');
  return url;
}

function postJson(target, body, headers = {}, timeoutMs = 8000) {
  const url = assertPublicUrl(target);
  const lib = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(url, {
      method: 'POST',
      lookup: guardedLookup,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'User-Agent': 'OneOrder/1.0', ...headers },
    }, (res) => {
      let size = 0;
      res.on('data', (chunk) => { size += chunk.length; if (size > 65536) req.destroy(new Error('Response too large')); });
      res.on('end', () => resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300 }));
    });
    const timer = setTimeout(() => req.destroy(new Error('Request timed out')), timeoutMs);
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
    req.end(body);
  });
}

module.exports = { postJson, assertPublicUrl, isPrivate };
