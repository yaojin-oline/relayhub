export interface Env {
  DB: D1Database;
  ADMIN_KEY: string;
  BEAT_LIMITER: { limit(options: {key: string}): Promise<{success: boolean}> };
}
const adapters = ['new-api', 'one-api', 'sub2api', 'unknown'] as const;
const features = ['notification', 'auto_checkin', 'proxy', 'cfsolve'] as const;
const keys = ['install_id','first_seen','version','os','arch','site_total','site_ok','site_err','adapters','features','db_bucket','sync_ok_bucket','first_sync_bucket','uptime_days_bucket'];
const version = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
function object(v: unknown): v is Record<string, unknown> { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function exact(v: unknown, names: readonly string[]): v is Record<string, unknown> {
  return object(v) && Object.keys(v).length === names.length && names.every(k => Object.hasOwn(v, k));
}
function count(v: unknown): v is number { return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0; }
export function validBeat(b: any): b is Record<string, any> {
  if (!exact(b, keys)) return false;
  if (typeof b.install_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.install_id)) return false;
  if (typeof b.first_seen !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(b.first_seen) || !Number.isFinite(Date.parse(b.first_seen)) || new Date(b.first_seen).toISOString() !== b.first_seen.replace('Z','.000Z')) return false;
  if (typeof b.version !== 'string' || b.version.length > 64 || !version.test(b.version)) return false;
  if (!['linux','windows','darwin'].includes(String(b.os)) || !['amd64','arm64'].includes(String(b.arch))) return false;
  const n: any = b;
  if (![n.site_total,n.site_ok,n.site_err].every(count) || n.site_ok + n.site_err > n.site_total) return false;
  if (!exact(b.adapters, adapters) || !Object.values(b.adapters).every(count) || Object.values(b.adapters).reduce((s: number, n: unknown) => s + (n as number), 0) !== b.site_total) return false;
  if (!exact(b.features, features) || !Object.values(b.features).every(v => typeof v === 'boolean')) return false;
  return ['<1k','1k-10k','10k-100k','>100k'].includes(String(b.db_bucket)) &&
    ['<50','50-90','90-100'].includes(String(b.sync_ok_bucket)) &&
    ['<1m','1m-5m','5m-1h','>1h','never'].includes(String(b.first_sync_bucket)) &&
    ['<1','1-7','8-30','>30'].includes(String(b.uptime_days_bucket));
}
async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > 4096) throw new Error('body');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('body');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); throw new Error('body'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) { bytes.set(c, offset); offset += c.byteLength; }
  return JSON.parse(new TextDecoder('utf-8', {fatal:true, ignoreBOM:false}).decode(bytes));
}
async function beat(request: Request, env: Env): Promise<Response> {
  // CF-Connecting-IP is supplied by Cloudflare, used only in the limiter, never persisted.
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (!(await env.BEAT_LIMITER.limit({key:ip})).success) return new Response(null, {status:429});
  let body: unknown;
  try { body = await readBody(request); } catch { return new Response(null, {status:400}); }
  if (!validBeat(body)) return new Response(null, {status:400});
  const b: any = body;
  const now = new Date().toISOString();
  const country = request.cf?.country;
  const safeCountry = typeof country === 'string' && /^[A-Z]{2}$/.test(country) ? country : null;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO installs (id,first_seen,last_seen,version,os,arch,site_total,site_ok,site_err,adapters_json,features_json,db_bucket,sync_ok_bucket,first_sync_bucket,uptime_days_bucket,country)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      last_seen=excluded.last_seen,version=excluded.version,os=excluded.os,arch=excluded.arch,
      site_total=excluded.site_total,site_ok=excluded.site_ok,site_err=excluded.site_err,
      adapters_json=excluded.adapters_json,features_json=excluded.features_json,db_bucket=excluded.db_bucket,
      sync_ok_bucket=excluded.sync_ok_bucket,first_sync_bucket=excluded.first_sync_bucket,
      uptime_days_bucket=excluded.uptime_days_bucket,country=excluded.country,beat_count=installs.beat_count+1`)
      .bind(b.install_id.toLowerCase(),b.first_seen,now,b.version,b.os,b.arch,b.site_total,b.site_ok,b.site_err,JSON.stringify(b.adapters),JSON.stringify(b.features),b.db_bucket,b.sync_ok_bucket,b.first_sync_bucket,b.uptime_days_bucket,safeCountry),
    env.DB.prepare('INSERT OR IGNORE INTO daily_active(day,install_id) VALUES (?,?)').bind(now.slice(0,10),b.install_id.toLowerCase()),
  ]);
  return new Response(null, {status:204});
}
const defaults = {latest_version:'1.0.0',min_version:'1.0.0',update_url:'',telemetry_interval_hours:6,domain_rules_version:1,domain_rules:{},notice:null};
async function config(env: Env): Promise<Response> {
  const result = await env.DB.prepare('SELECT key,value FROM config').all<{key:string;value:string}>();
  const out: Record<string, unknown> = {...defaults};
  for (const row of result.results) if (Object.hasOwn(defaults,row.key)) out[row.key] = JSON.parse(row.value);
  return Response.json(out, {headers:{'Cache-Control':'max-age=300'}});
}
async function stats(env: Env): Promise<Response> {
  const day = (offset: number) => new Date(Date.now() - offset*86400000).toISOString().slice(0,10);
  const result: any = await env.DB.batch([
    env.DB.prepare('SELECT COUNT(*) total_installs,COALESCE(SUM(site_total),0) site_total_sum,COALESCE(SUM(site_err),0) site_err_sum FROM installs'),
    ...[0,6,29].map(n => env.DB.prepare('SELECT COUNT(DISTINCT install_id) n FROM daily_active WHERE day >= ? AND day <= ?').bind(day(n),day(0))),
    env.DB.prepare('SELECT version name, COUNT(*) n FROM installs GROUP BY version'),
    env.DB.prepare('SELECT os name, COUNT(*) n FROM installs GROUP BY os'),
    env.DB.prepare(`SELECT j.key name,SUM(j.value) n FROM installs,json_each(installs.adapters_json) j GROUP BY j.key`),
    env.DB.prepare(`SELECT j.key name,AVG(CAST(j.value AS REAL)) n FROM installs,json_each(installs.features_json) j GROUP BY j.key`),
  ]);
  const dist = (i: number) => Object.fromEntries(result[i].results.map((r: any) => [r.name,r.n]));
  return Response.json({...result[0].results[0],dau:result[1].results[0].n,wau:result[2].results[0].n,mau:result[3].results[0].n,version_dist:dist(4),os_dist:dist(5),adapters_sum:{...Object.fromEntries(adapters.map(k=>[k,0])),...dist(6)},features_rate:{...Object.fromEntries(features.map(k=>[k,0])),...dist(7)}});
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const path = new URL(request.url).pathname;
      if (path === '/v1/beat' && request.method === 'POST') return await beat(request,env);
      if (path === '/v1/config' && request.method === 'GET') return await config(env);
      if (path === '/v1/stats' && request.method === 'GET') {
        if (!env.ADMIN_KEY || request.headers.get('Authorization') !== `Bearer ${env.ADMIN_KEY}`) return new Response(null,{status:401});
        return await stats(env);
      }
      return new Response(null,{status:404});
    } catch { return new Response(null,{status:503}); }
  },
};
