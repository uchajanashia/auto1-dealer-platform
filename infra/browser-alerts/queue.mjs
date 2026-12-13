import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";

const day=86400000;
const hash=s=>createHash("sha256").update(s).digest("hex");
function validate(sub){
 if(typeof sub?.endpoint!=="string"||typeof sub.keys?.p256dh!=="string"||typeof sub.keys.auth!=="string")throw Error("invalid subscription");
 const target=new URL(sub.endpoint);
 if(target.href!==sub.endpoint||target.protocol!=="https:"||target.port||target.username||target.password||target.hash||target.pathname==="/"||
    !/^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|(?:[a-z0-9-]+\.)?notify\.windows\.com)$/.test(target.hostname)
    ||sub.endpoint.length>2048||!/^[\w-]{87}$/.test(sub.keys.p256dh)||!/^[\w-]{22}$/.test(sub.keys.auth))throw Error("invalid subscription");
}
export function openQueue(filename=":memory:"){
 const db=new DatabaseSync(filename);
 db.exec(`
 PRAGMA journal_mode=WAL;
 PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS device(id TEXT PRIMARY KEY,subscription TEXT NOT NULL,locale TEXT NOT NULL,updated INTEGER NOT NULL,allowed INTEGER NOT NULL DEFAULT 0,attempts INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS rule(query TEXT PRIMARY KEY,latest TEXT,next INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS rule_due ON rule(next);
 CREATE TABLE IF NOT EXISTS watch(device TEXT REFERENCES device ON DELETE CASCADE,query TEXT REFERENCES rule ON DELETE CASCADE, pending INTEGER NOT NULL DEFAULT 0,position INTEGER NOT NULL,PRIMARY KEY(device,query));
 CREATE INDEX IF NOT EXISTS by_query ON watch(query,device);
 CREATE INDEX IF NOT EXISTS pending ON watch(device) WHERE pending=1;
 `);
 const sql=q=>db.prepare(q);
 function atomic(fn){
  db.exec("BEGIN IMMEDIATE");
  try{fn();db.exec("COMMIT");}catch(e){db.exec("ROLLBACK");throw e;}
 }
 function replace({subscription:sub,rules,locale},now=Date.now()){
  validate(sub);
  if(!["ka","en","ru"].includes(locale)||!Array.isArray(rules)||rules.length>10||rules.some(q=>typeof q!=="string"||q.length>1800||!/(?:^|&)sort=newest(?:&electric=true)?&page=0&size=24$/.test(q)||new URLSearchParams(q).has("q")))throw Error("invalid rules");
  const id=hash(sub.endpoint),data=JSON.stringify({endpoint:sub.endpoint,keys:{auth:sub.keys.auth,p256dh:sub.keys.p256dh}});
  const old=sql("SELECT subscription FROM device WHERE id=?").get(id);
  if(old&&old.subscription!==data)throw Error("mismatch");
  atomic(()=>{
   const previous=sql("SELECT query FROM watch WHERE device=?").all(id);
   if(rules.length&&!old&&sql("SELECT count(*) n FROM device").get().n>=20000)throw Error("capacity");
   if(!rules.length)sql("DELETE FROM device WHERE id=?").run(id);
   else{
    sql("INSERT INTO device(id,subscription,locale,updated) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET locale=excluded.locale,updated=excluded.updated").run(id,data,locale,now);
    for(const row of previous){
     if(!rules.includes(row.query))sql("DELETE FROM watch WHERE device=? AND query=?").run(id,row.query);
    }
    for(const query of rules){
     sql("INSERT OR IGNORE INTO rule(query,next) VALUES(?,?)").run(query,now);
     sql("INSERT INTO watch(device,query,position) VALUES(?,?,?) ON CONFLICT(device,query) DO UPDATE SET position=excluded.position").run(id,query,rules.indexOf(query));
    }
   }
   for(const {query} of previous)if(!rules.includes(query))sql("DELETE FROM rule WHERE query=? AND NOT EXISTS(SELECT 1 FROM watch WHERE query=?)").run(query,query);
  });
 }
 const due=sql("SELECT query,latest FROM rule WHERE next<=? ORDER BY next LIMIT 1");
 async function scan(getIds,now=Date.now()){
  const row=due.get(now);
  if(!row)return false;
  sql("UPDATE rule SET next=? WHERE query=?").run(now+600000,row.query);
  const ids=await getIds(row.query);
  if(!Array.isArray(ids)||ids.length>24||ids.some(id=>typeof id!=="string"||!id))throw Error("bad catalog response");
  const prior=row.latest===null?null:JSON.parse(row.latest);
  // A disappearing vehicle must never promote an old result into a new match.
  const boundary=prior?ids.findIndex(id=>prior.includes(id)):-1;
  const changed=prior!==null&&ids.length>0&&boundary!==0;
  const seen=[...new Set([...ids,...(prior??[])])].slice(0,96);
  atomic(()=>{
   if(changed)sql("UPDATE watch SET pending=1 WHERE query=? AND EXISTS (SELECT 1 FROM device d WHERE d.id=watch.device AND d.updated<=?)").run(row.query,now);
   sql("UPDATE rule SET next=?,latest=? WHERE query=?").run(now+3600000,JSON.stringify(seen),row.query);
  });
  return true;
 }
 async function sendOne(deliver,now=Date.now()){
  const d=sql("SELECT d.*,w.position FROM watch w INDEXED BY pending JOIN device d ON w.device=d.id WHERE w.pending=1 AND d.allowed<=? LIMIT 1").get(now);
  if(!d)return false;
  // Only one worker drains this database. Reserve before awaiting delivery.
  sql("UPDATE device SET allowed=? WHERE id=?").run(now+day,d.id);
  try{
   await deliver(JSON.parse(d.subscription),{locale:d.locale,index:d.position});
   atomic(()=>{
    sql("UPDATE watch SET pending=0 WHERE device=?").run(d.id);
    sql("UPDATE device SET attempts=0 WHERE id=?").run(d.id);
   });
  }catch(e){
   if([404,410].includes(e.statusCode))replace({subscription:JSON.parse(d.subscription),rules:[],locale:d.locale},now);
   else sql("UPDATE device SET attempts=attempts+1,allowed=? WHERE id=?").run(now+Math.min(day,60000*2**Math.min(11,d.attempts)),d.id);
  }
  return true;
 }
 function prune(now=Date.now()){
  sql("DELETE FROM device WHERE updated<?").run(now-90*day);
  sql("DELETE FROM rule WHERE NOT EXISTS(SELECT 1 FROM watch WHERE watch.query=rule.query)").run();
 }
 function counts(){return ["device","rule","watch","watch WHERE pending=1"].map(name=>sql("SELECT count(*) n FROM "+name).get().n);}
 return {replace,scan,sendOne,prune,counts,close:()=>db.close()};
}
