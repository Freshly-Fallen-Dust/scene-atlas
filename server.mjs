import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { resolve, dirname, extname } from 'node:path';
import { validateSubmission } from './material-package.js';

const store=process.env.SCENE_DATA_FILE?resolve(process.env.SCENE_DATA_FILE):new URL('./data/submissions.json',import.meta.url).pathname;
const secret=process.env.SCENE_REVIEW_TOKEN;
if(secret&&secret.length<24)throw Error('SCENE_REVIEW_TOKEN must have at least 24 characters.');
const sessions=new Map();
const errors=(status,message)=>Object.assign(Error(message),{status});
await mkdir(dirname(store),{recursive:true});
const {DatabaseSync}=await import('node:sqlite');
const db=new DatabaseSync(store+'.sqlite');
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY,status TEXT,title TEXT,description TEXT,kind TEXT,reason TEXT,preset TEXT); CREATE INDEX IF NOT EXISTS status_page ON entries(status,id); CREATE TABLE IF NOT EXISTS migrations(id INTEGER PRIMARY KEY)');
const insert=db.prepare('INSERT INTO entries(id,status,title,description,kind,reason,preset) VALUES(?,?,?,?,?,?,?)');
function save(id,status,preset,reason=null){
  return insert.run(id,status,preset.title,preset.description,preset.format==='scene-atlas-material'?'material':'scene',reason,JSON.stringify(preset));
}
if(!db.prepare('SELECT id FROM migrations WHERE id=1').get()){
  let previous=[];
  try{previous=JSON.parse(await readFile(store,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
  db.exec('BEGIN IMMEDIATE');
  try{
    for(const row of previous)save(row.id,row.status,row.preset,row.reason);
    db.exec('INSERT INTO migrations VALUES(1); COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
}
async function body(req){
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw errors(415,'仅接受 JSON。');
  const chunks=[];
  let length=0;
  for await(const chunk of req){
    length+=chunk.length;
    if(length>4194304)throw errors(413,'请求超过 4 MiB。');
    chunks.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
  catch{throw errors(400,'JSON 格式无效。');}
}
const paths=new Set(['index.html','standard-textures.js','style.css','app.js','presets.js','preview.js','submissions.js','preset-schema.mjs','catalog.js','materials.js','water-maps.js','suzanne.js','material-package.js','material-fields.js','package-preview.js','vendor/three.js','vendor/OrbitControls.js','vendor/scene-atlas-cjk.woff2']);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.woff2':'font/woff2','.webp':'image/webp'};
const server=createServer(async(req,res)=>{
  const json=(status,data)=>res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}).end(JSON.stringify(data));
  res.setHeader('X-Content-Type-Options','nosniff');
  try{
    const url=new URL(req.url,'http://localhost');
    const key=req.headers.cookie?.match(/(?:^|;\s*)scene_review=([a-f0-9]{64})(?:;|$)/)?.[1];
    const reviewer=(sessions.get(key)||0)>Date.now();
    if(url.pathname.startsWith('/api/')){
      if(req.method==='GET'&&url.pathname==='/api/submissions'){
        const status=url.searchParams.get('status')||'approved';
        if(!['approved','pending','rejected'].includes(status))throw errors(400,'审核状态无效。');
        if(status!=='approved'&&!reviewer)throw errors(403,'需要维护者权限。');
        const before=Number(url.searchParams.get('before')??Number.MAX_SAFE_INTEGER);
        if(!Number.isSafeInteger(before)||before<=0)throw errors(400,'分页位置无效。');
        const entries=db.prepare('SELECT id,status,title,description,kind,reason FROM entries WHERE status=? AND id<? ORDER BY id DESC LIMIT 21').all(status,before);
        const more=entries.length>20;
        return json(200,{reviewer,entries:entries.slice(0,20),next:more?entries[19].id:null});
      }
      if(req.method==='GET'&&/^\/api\/submissions\/\d+$/.test(url.pathname)){
        const row=db.prepare('SELECT status,preset FROM entries WHERE id=?').get(Number(url.pathname.split('/').pop()));
        if(!row||(row.status!=='approved'&&!reviewer))throw errors(404,'预设不存在。');
        return json(200,{preset:JSON.parse(row.preset)});
      }
      if(req.method!=='POST')throw errors(404,'接口不存在。');
      if(req.headers['sec-fetch-site']==='cross-site')throw errors(403,'请从本站提交。');
      const data=await body(req);
      switch(url.pathname){
        case '/api/submissions':{
          let preset;
          try{preset=validateSubmission(data);}catch(error){throw errors(400,error.message);}
          const id=Number(save(null,'pending',preset).lastInsertRowid);
          return json(201,{id});
        }
        case '/api/login':{
          if(!secret)throw errors(503,'维护者登录尚未配置。');
          const a=Buffer.from(typeof data?.token==='string'?data.token:''), b=Buffer.from(secret);
          if(a.length!==b.length||!timingSafeEqual(a,b))throw errors(401,'维护口令无效。');
          for(const [session,until] of sessions)if(until<=Date.now())sessions.delete(session);
          const session=randomBytes(32).toString('hex');
          sessions.set(session,Date.now()+8*3600000);
          res.setHeader('Set-Cookie','scene_review='+session+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'+(process.env.SCENE_SECURE_COOKIE==='1'?'; Secure':''));
          return json(200,{ok:true});
        }
        case '/api/logout':
          sessions.delete(key);
          res.setHeader('Set-Cookie','scene_review=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
          return json(200,{ok:true});
        case '/api/review':
          if(!reviewer)throw errors(403,'需要维护者权限。');
          if(!['approved','rejected'].includes(data?.status)||!Number.isSafeInteger(data?.id))throw errors(400,'审核状态无效。');
          const reason=data.status==='rejected'&&typeof data.reason==='string'?data.reason.trim().slice(0,200):null;
          if(!db.prepare("UPDATE entries SET status=?,reason=? WHERE id=? AND status='pending'").run(data.status,reason,data.id).changes)
            throw errors(409,'该预设已处理或不存在。');
          return json(200,{ok:true});
        default:throw errors(404,'接口不存在。');
      }
    }
    const path=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(!['GET','HEAD'].includes(req.method)||(!paths.has(path)&&!/^thumbnails\/(basic|contrast|warm|night|overcast|sunset|snow|arena|easter)\.webp$/.test(path)))
      throw errors(404,'页面不存在。');
    let file;
    try{file=await readFile(new URL('public/'+path,import.meta.url));}
    catch{file=await readFile(new URL(path,import.meta.url));}
    res.writeHead(200,{'content-type':mime[extname(path)],'content-length':file.length}).end(req.method==='HEAD'?undefined:file);
  }catch(error){
    if(error.code==='ENOENT')error=errors(404,'文件不存在。');
    if(!error.status)console.error(error);
    json(error.status||500,{error:error.status?error.message:'服务暂时不可用。'});
  }
});
server.listen(Number(process.env.PORT||8770),process.env.SCENE_BIND||'127.0.0.1');
