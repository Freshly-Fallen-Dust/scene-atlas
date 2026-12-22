import { validateSubmission } from './material-package.js';

const MAX_BODY = 4194304;
const COOKIE = 'scene_review';
const SESSION_MS = 8 * 60 * 60 * 1000;
const PAGE_SIZE = 20;
const enc = (s) => new TextEncoder().encode(s);
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

const fail = (status, message) => Object.assign(new Error(message), { status });

async function sign(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc(data)));
}

function equal(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function epoch(db) {
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'session_epoch'").first();
  return row?.value ?? '0';
}

async function issueSession(secret, ep) {
  const exp = String(Date.now() + SESSION_MS);
  return exp + '.' + ep + '.' + (await sign(secret, 'v2|' + exp + '|' + ep));
}

async function isReviewer(request, env) {
  const secret = env.SCENE_REVIEW_TOKEN;
  if (!secret) return false;
  const raw = request.headers.get('cookie') || '';
  const value = raw.match(/(?:^|;\s*)scene_review=([^;]+)/)?.[1];
  if (!value) return false;
  const [exp, ep, sig] = value.split('.');
  if (!exp || !ep || !sig || !/^\d+$/.test(exp) || Number(exp) <= Date.now()) return false;
  if (ep !== (await epoch(env.DB))) return false;
  return equal(sig, await sign(secret, 'v2|' + exp + '|' + ep));
}

function json(status, data, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }
  });
}

async function readJson(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) throw fail(415, '仅接受 JSON。');
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw fail(413, '请求超过 4 MiB。');
  try {
    return JSON.parse(raw);
  } catch {
    throw fail(400, 'JSON 格式无效。');
  }
}

function summary(row) {
  const preset = JSON.parse(row.preset);
  return {
    id: row.id,
    status: row.status,
    title: preset.title,
    description: preset.description,
    kind: preset.format === 'scene-atlas-material' ? 'material' : 'scene',
    ...(row.reason ? { reason: row.reason } : {})
  };
}

async function page(db, status, before) {
  const { results } = await db.prepare('SELECT id, status, preset, reason FROM submissions WHERE status = ? AND id < ? ORDER BY id DESC LIMIT 21')
    .bind(status, before)
    .all();
  return (results || []).map(summary);
}

async function presetById(db, id) {
  const row = await db.prepare('SELECT status, preset FROM submissions WHERE id = ?').bind(id).first();
  return row || null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const secret = env.SCENE_REVIEW_TOKEN;
    try {
      if (!url.pathname.startsWith('/api/')) return json(404, { error: '页面不存在。' });
      if (request.method === 'GET' && url.pathname === '/api/submissions') {
        const status = url.searchParams.get('status') || 'approved';
        if (!['approved', 'pending', 'rejected'].includes(status)) throw fail(400, '审核状态无效。');
        const reviewer = await isReviewer(request, env);
        if (status !== 'approved' && !reviewer) throw fail(403, '需要维护者权限。');
        const before = Number(url.searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
        if (!Number.isSafeInteger(before) || before <= 0) throw fail(400, '分页位置无效。');
        const entries = await page(env.DB, status, before);
        const more = entries.length > PAGE_SIZE;
        return json(200, { reviewer, entries: entries.slice(0, PAGE_SIZE), next: more ? entries[PAGE_SIZE - 1].id : null });
      }
      if (request.method === 'GET' && /^\/api\/submissions\/\d+$/.test(url.pathname)) {
        const id = Number(url.pathname.split('/').pop());
        const row = await presetById(env.DB, id);
        const reviewer = await isReviewer(request, env);
        if (!row || (row.status !== 'approved' && !reviewer)) throw fail(404, '预设不存在。');
        return json(200, { preset: JSON.parse(row.preset) });
      }
      if (request.method !== 'POST') throw fail(404, '接口不存在。');
      if (request.headers.get('sec-fetch-site') === 'cross-site') throw fail(403, '请从本站提交。');
      const data = await readJson(request);

      switch (url.pathname) {
        case '/api/submissions': {
          let preset;
          try {
            preset = validateSubmission(data);
          } catch (error) {
            throw fail(400, error.message);
          }
          const row = await env.DB.prepare("INSERT INTO submissions (status, preset) VALUES ('pending', ?)").bind(JSON.stringify(preset)).run();
          return json(201, { id: row.meta.last_row_id });
        }
        case '/api/login': {
          if (!secret) throw fail(503, '维护者登录尚未配置。');
          const given = typeof data?.token === 'string' ? data.token : '';
          if (!equal(hex(await crypto.subtle.digest('SHA-256', enc(given))), hex(await crypto.subtle.digest('SHA-256', enc(secret))))) {
            throw fail(401, '维护口令无效。');
          }
          const secure = env.SCENE_SECURE_COOKIE === '0' ? '' : '; Secure';
          return json(200, { ok: true }, {
            'set-cookie': `${COOKIE}=${await issueSession(secret, await epoch(env.DB))}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}`
          });
        }
        case '/api/logout':
          await env.DB.prepare("UPDATE settings SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'session_epoch'").run();
          return json(200, { ok: true }, {
            'set-cookie': `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${env.SCENE_SECURE_COOKIE === '0' ? '' : '; Secure'}`
          });
        case '/api/review': {
          if (!(await isReviewer(request, env))) throw fail(403, '需要维护者权限。');
          if (!['approved', 'rejected'].includes(data?.status) || !Number.isSafeInteger(data?.id)) throw fail(400, '审核状态无效。');
          const reason = data.status === 'rejected' && typeof data.reason === 'string' ? data.reason.trim().slice(0, 200) : null;
          const row = await env.DB.prepare("UPDATE submissions SET status = ?, reason = ? WHERE id = ? AND status = 'pending'")
            .bind(data.status, reason, data.id)
            .run();
          if (!row.meta.changes) throw fail(409, '该预设已处理或不存在。');
          return json(200, { ok: true });
        }
        default:
          throw fail(404, '接口不存在。');
      }
    } catch (error) {
      if (!error.status) console.error(error);
      return json(error.status || 500, { error: error.status ? error.message : '服务暂时不可用。' });
    }
  }
};
