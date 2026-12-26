// Doris's memory of problems: Pinecone, through a Fly.io Sprites connector (no key on this machine).
// Each complaint she makes (her own words, never anything a visitor typed) is saved with the page it was on.
// When she gets stuck, the closest earlier complaints on the same page are looked up; only real matches above a
// threshold count. The memory lives outside her computer, so a rewind does not erase it.
// If Pinecone is not allowed, not connected or fails, Doris carries on without a memory.
'use strict';
const { execFile } = require('child_process');

const INDEX = process.env.DORIS_MEMORY_INDEX || 'doris-memory';
const NS = 'complaints';
const MODEL = 'llama-text-embed-v2';
const THRESHOLD = Number(process.env.DORIS_MEMORY_MATCH || 0.5);
const API = { 'X-Pinecone-API-Version': '2025-04', 'content-type': 'application/json' };
let gateway = null, checked = 0, host = null;
function find() {
  return new Promise(done => execFile('sprite-env', ['connectors', 'find', 'pinecone'], { timeout: 20000 }, (e, out) => {
    try { const j = JSON.parse(out); done(j.match === 'connected' ? j.connector?.gateway_base_url || null : null); } catch { done(null); }
  }));
}
async function connected() { if (Date.now() - checked > 60000) { checked = Date.now(); gateway = await find(); } return gateway; }

async function call(url, method, body, headers = {}) {
  const r = await fetch(url, { method, headers: { ...API, ...headers }, body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), signal: AbortSignal.timeout(30000) });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
  return { status: r.status, ok: r.ok, j, text };
}
const control = (base, p, method = 'GET', body) => call(base.replace(/\/$/, '') + p, method, body);
// An index has its own address. The connector reaches it as described in dataUrl (see README).
const dataUrl = (base, p) => base.replace(/\/$/, '') + '/' + host + p;
const data = (base, p, method, body, headers) => call(dataUrl(base, p), method, body, headers);

async function ready() {
  const base = await connected(); if (!base) return null;
  if (host) return base;
  let d = await control(base, `/indexes/${INDEX}`);
  if (d.status === 404) {
    const c = await control(base, '/indexes/create-for-model', 'POST', { name: INDEX, cloud: 'aws', region: 'us-east-1', embed: { model: MODEL, field_map: { text: 'text' } } });
    if (!c.ok && c.status !== 409) throw new Error(`Pinecone index: ${c.status} ${c.text.slice(0, 200)}`);
    for (let i = 0; i < 30; i++) { d = await control(base, `/indexes/${INDEX}`); if (d.j?.status?.ready) break; await new Promise(ok => setTimeout(ok, 2000)); }
  }
  if (!d.ok || !d.j?.host) throw new Error(`Pinecone index: ${d.status} ${d.text.slice(0, 200)}`);
  host = d.j.host; return base;
}

// rec: { id, text, page, at }
async function remember(rec) {
  const base = await ready(); if (!base) return { ok: false, reason: 'memory is off' };
  const r = await data(base, `/records/namespaces/${NS}/upsert`, 'POST', JSON.stringify({ _id: rec.id, text: rec.text, page: rec.page, at: rec.at }) + '\n', { 'content-type': 'application/x-ndjson' });
  return r.ok ? { ok: true } : { ok: false, reason: `Pinecone ${r.status} ${r.text.slice(0, 160)}` };
}
// The earlier complaints on the same page that match closely enough. Never this visit's own.
async function recall(text, page, notVisit) {
  const base = await ready(); if (!base) return { ok: false, reason: 'memory is off' };
  const r = await data(base, `/records/namespaces/${NS}/search`, 'POST', { query: { inputs: { text }, top_k: 50, filter: { page: { $eq: page } } }, fields: ['page', 'at'] });
  if (!r.ok) return { ok: false, reason: `Pinecone ${r.status} ${r.text.slice(0, 160)}` };
  const hits = (r.j?.result?.hits || []).filter(h => !String(h._id).startsWith(notVisit + '#'));
  const close = hits.filter(h => h._score >= THRESHOLD);
  return { ok: true, count: close.length, lastAt: close.map(h => h.fields?.at).filter(Boolean).sort().at(-1) || null, best: hits[0]?._score ?? null, scores: hits.slice(0, 5).map(h => Math.round(h._score * 1000) / 1000) };
}
async function has(id) {
  const base = await ready(); if (!base) return { ok: false, reason: 'memory is off' };
  const r = await data(base, `/vectors/fetch?ids=${encodeURIComponent(id)}&namespace=${NS}`, 'GET');
  if (!r.ok) return { ok: false, reason: `Pinecone ${r.status} ${r.text.slice(0, 160)}` };
  const v = r.j?.vectors?.[id]; return { ok: true, found: !!v, at: v?.metadata?.at || null };
}
module.exports = { connected, remember, recall, has, THRESHOLD, INDEX };
