import {spawn} from 'node:child_process';
import {mkdir,access,writeFile,unlink,copyFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer as netServer} from 'node:net';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';

// Two real isolated MySQL databases + actual connector/Core HTTP + synthetic upstream.
// No request is sent to Manheim. Never use real auction tokens in this fixture.
const root=fileURLToPath(new URL('../',import.meta.url));
const mysqlBase=process.env.MYSQL_BASEDIR;
if(!mysqlBase)throw new Error('Set MYSQL_BASEDIR to official portable MySQL.');
const suffix=process.platform==='win32'?'.exe':'';
const mysql=join(mysqlBase,'bin','mysql'+suffix),mysqld=join(mysqlBase,'bin','mysqld'+suffix);
await access(mysql);await access(mysqld);
const secret=()=>randomBytes(32).toString('hex');
const rootPass=secret(),corePass=secret(),connectorPass=secret(),ownerPass=process.env.AUTO1_DEMO_PREVIEW==='1'?'Auto1-Demo-2026!':secret(),serviceKey=secret();
const sourceUsername='demo-manheim',sourcePassword=process.env.AUTO1_DEMO_PREVIEW==='1'?'Manheim-Demo-2026!':secret();
const oauthClientId='fixture-client',oauthClientSecret=secret();
const sourceToken='fixture-'+secret(),searchId=randomUUID(),encryptionKey=randomBytes(32).toString('base64');
const run=join(root,'.tools/manheim-runs',randomUUID());await mkdir(run,{recursive:true});
// Pin both artifacts for this run: concurrent packaging cannot alter a running ZIP/JAR.
for(const service of ['core-api','connector-manheim'])await copyFile(service==='connector-manheim'&&process.env.AUTO1_BENCHMARK_BASELINE_JAR?process.env.AUTO1_BENCHMARK_BASELINE_JAR:join(root,'services',service,'target/app.jar'),join(run,service+'.jar'));
const freePort=()=>new Promise((res,rej)=>{const s=netServer();s.on('error',rej);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});});
const dbPort=await freePort(),corePort=await freePort(),connectorPort=await freePort(),fixturePort=await freePort();
const base='http://127.0.0.1:'+corePort,connector='http://127.0.0.1:'+connectorPort;
let dbProcess,coreProcess,connectorProcess,completed=false,mode='valid',sourceVersion=1,extraRows=false;
let benchmarkRows=0;
const benchmark=process.env.AUTO1_IMPORT_BENCHMARK==='1';
const secrets=[rootPass,corePass,connectorPass,ownerPass,serviceKey,sourceToken,encryptionKey,sourcePassword,oauthClientSecret];
const redact=text=>secrets.reduce((s,v)=>s.replaceAll(v,'[redacted]'),String(text));
function launch(cmd,args,env={},stdio='ignore'){
  return spawn(cmd,args,{cwd:root,env:{...process.env,...env},stdio,windowsHide:true});
}
async function command(cmd,args,input='',env={}){
  const child=launch(cmd,args,env,['pipe','pipe','pipe']);let output='',error='';
  child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>error+=x);child.stdin.end(input);
  const code=await new Promise((res,rej)=>{child.on('exit',res);child.on('error',rej);});
  if(code!==0)throw new Error('Command failed: '+redact(error));return output;
}
const sql=(input,password=rootPass)=>command(mysql,['--no-defaults','--protocol=TCP','-h127.0.0.1','-P'+dbPort,'-uroot','--batch','--skip-column-names'],input,{MYSQL_PWD:password});
const delay=ms=>new Promise(res=>setTimeout(res,ms));
async function until(fn,label){
  for(let i=0;i<120;i++){const value=await fn();if(value)return value;await delay(500);}
  throw new Error('Timeout: '+label);
}
async function stop(child){if(child&&child.exitCode===null)await new Promise(res=>{child.once('exit',res);child.kill();});}
async function javaService(name,port,env,profiles){
  const args=process.platform==='win32'?['-Djdk.net.unixdomain.tmpdir='+join(tmpdir(),randomUUID(),'missing')]:[];
  const child=launch('java',[...args,'-jar',join(run,name+'.jar'),'--server.address=127.0.0.1','--server.port='+port,'--spring.profiles.active='+profiles],env,['ignore','pipe','pipe']);
  let stderr='';const capture=x=>{stderr=(stderr+x).slice(-16000);};child.stderr.on('data',capture);child.stdout.on('data',capture);
  child.diagnostics=()=>redact(stderr);
  await until(async()=>{
    if(child.exitCode!==null)throw new Error(name+' startup failed: '+redact(stderr));
    try{return (await fetch('http://127.0.0.1:'+port+'/actuator/health',{signal:AbortSignal.timeout(1000)})).ok;}catch{return false;}
  },name+' startup');
  return child;
}
const dbEnv=(schema,user,password)=>({DATABASE_URL:'jdbc:mysql://127.0.0.1:'+dbPort+'/'+schema+'?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC&forceConnectionTimeZoneToSession=true'+(schema==='auto1_source'?'&rewriteBatchedStatements=true':''),DATABASE_USERNAME:user,DATABASE_PASSWORD:password});
async function startServices(){
  connectorProcess=await javaService('connector-manheim',connectorPort,{
    ...dbEnv('auto1_source','source_user',connectorPass),MANHEIM_SERVICE_KEY:serviceKey,
    MANHEIM_TOKEN_KEY_BASE64:encryptionKey,MANHEIM_SEARCH_ID:searchId,
    MANHEIM_API_BASE_URL:'http://127.0.0.1:'+fixturePort,MANHEIM_PAGE_SIZE:benchmark?'250':'1',MANHEIM_PAGE_OVERLAP:process.env.AUTO1_SMOKE_OVERLAP??'0',
    MANHEIM_OAUTH_CLIENT_ID:oauthClientId,MANHEIM_OAUTH_CLIENT_SECRET:oauthClientSecret,MANHEIM_SCHEDULE_POLL_MS:'500',MANHEIM_SCHEDULE_INITIAL_DELAY_MS:'500'
  },'database,fixture');
  coreProcess=await javaService('core-api',corePort,{
    ...dbEnv('auto1_core','core_user',corePass),AUTO1_BOOTSTRAP_USERNAME:'smoke_owner',AUTO1_BOOTSTRAP_PASSWORD:ownerPass,
    MANHEIM_SERVICE_KEY:serviceKey,MANHEIM_CONNECTOR_URL:connector,MANHEIM_ALLOW_INSECURE_INTERNAL:'true',
    INVENTORY_RULE_INTERVAL_MS:'500',INVENTORY_RULE_INITIAL_DELAY_MS:'500'
  },'database');
}
const fixture=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  res.setHeader('Content-Type','application/json');
  if(req.url==='/oauth2/token.oauth2'&&req.method==='POST'){
    const form=new URLSearchParams(body);
    if(req.headers.authorization!=='Basic '+Buffer.from(oauthClientId+':'+oauthClientSecret).toString('base64')||form.get('grant_type')!=='password'||form.get('username')!==sourceUsername||form.get('password')!==sourcePassword){res.writeHead(400).end('{"error":"invalid_grant"}');return;}
    res.end(JSON.stringify({access_token:sourceToken,token_type:'Bearer',expires_in:3600}));return;
  }
  if(req.url!=='/searches/execute/id/'+searchId||req.method!=='POST'){res.writeHead(404).end('{}');return;}
  if(req.headers.authorization!=='Bearer '+sourceToken||mode==='expired'){res.writeHead(401).end('{"error":"expired"}');return;}
  if(mode==='limited'){res.writeHead(429).end('{"error":"limited"}');return;}
  const query=JSON.parse(body||'{}'),start=Number(query.start||0),limit=Number(query.limit||1);
  if(benchmarkRows){
    const items=Array.from({length:Math.max(0,Math.min(limit,benchmarkRows-start))},(_,i)=>({id:'OVE.BENCHMARK.'+(start+i),make:'Fixture',models:['Benchmark'],year:2024,odometer:15000,odometerUnits:'miles',buyNowPrice:15000,comments:'Isolated synthetic throughput fixture',images:[]}));
    res.end(JSON.stringify({items,totalCount:benchmarkRows}));return;
  }
  const rows=[1,2].map(i=>({id:'OVE.FIXTURE.'+i,make:'Toyota',models:['Camry'],year:'2021',
    comments:'Synthetic Manheim vehicle '+i+' v'+sourceVersion,odometer:10000,odometerUnits:'miles',
    buyNowPrice:12000+sourceVersion*100,images:[],engineFuelType:'Gasoline',transmission:'Automatic',
    locationCity:'Atlanta',locationState:'GA'}));
  if(extraRows)rows.push(...[
    {id:'OVE.RULE.3',make:'Honda',models:['Civic'],year:'2022'},
    {id:'OVE.RULE.4',make:'Honda',models:['Civic'],year:'2024'},
    {id:'OVE.RULE.5',make:'Honda',models:['Civic'],year:'2018'},
    {id:'OVE.RULE.6',make:'Toyota',models:['Corolla'],year:'2023'},
    {id:'OVE.RULE.7',make:'Ford',models:['Focus'],year:'2022'},
    {id:'OVE.RULE.8',make:'Ford',models:['Focus'],year:'2023'},
    {id:'OVE.RULE.9',make:'Mazda',models:['CX-5'],year:'2022'}
  ].map(row=>({...row,buyNowPrice:14000,comments:'Synthetic owner workflow vehicle',images:[],odometer:5000,odometerUnits:'miles'})));
  res.end(JSON.stringify({items:rows.slice(start,start+limit),totalCount:rows.length,count:Math.min(limit,Math.max(0,rows.length-start))}));
});
const cookies=new Map();
async function request(path,options={},auth=true){
  const headers={...options.headers};
  if(auth&&cookies.size)headers.Cookie=[...cookies].map(([k,v])=>k+'='+v).join('; ');
  const response=await fetch(base+path,{...options,headers,redirect:'manual'});
  if(auth)for(const cookie of response.headers.getSetCookie()){const pair=cookie.split(';')[0],i=pair.indexOf('=');cookies.set(pair.slice(0,i),pair.slice(i+1));}
  return response;
}
async function mutation(path,body,method='POST'){
  const csrf=await (await request('/api/v1/auth/csrf')).json();
  return request(path,{method,headers:{'Content-Type':'application/json',[csrf.headerName]:csrf.token},body:JSON.stringify(body)});
}
const prefix='/api/v1/admin/sources/manheim';
async function sync(expected='COMPLETED'){
  const response=await mutation(prefix+'/sync',{});assert.equal(response.status,202);
  const run=await response.json();
  const result=await until(async()=>{const r=await (await request(prefix+'/runs/'+run.id)).json();return !['QUEUED','RUNNING'].includes(r.state)&&r;},'sync completion');
  assert.equal(result.state,expected);return result;
}
async function inventory(){return (await request('/api/v1/admin/source-listings?source=manheim')).json();}
try{
  await new Promise(res=>fixture.listen(fixturePort,'127.0.0.1',res));
  const data=join(run,'data');
  await command(mysqld,['--no-defaults','--initialize-insecure','--basedir='+resolve(mysqlBase),'--datadir='+data]);
  dbProcess=launch(mysqld,['--no-defaults','--basedir='+resolve(mysqlBase),'--datadir='+data,'--bind-address=127.0.0.1','--port='+dbPort,'--mysqlx=0','--console']);
  await until(async()=>{try{await sql('SELECT 1;','');return true;}catch{return false;}},'MySQL');
  await sql("ALTER USER 'root'@'localhost' IDENTIFIED BY '"+rootPass+"'; CREATE DATABASE auto1_core CHARACTER SET utf8mb4; CREATE DATABASE auto1_source CHARACTER SET utf8mb4; CREATE USER 'core_user'@'127.0.0.1' IDENTIFIED BY '"+corePass+"'; CREATE USER 'source_user'@'127.0.0.1' IDENTIFIED BY '"+connectorPass+"'; GRANT ALL ON auto1_core.* TO 'core_user'@'127.0.0.1'; GRANT ALL ON auto1_source.* TO 'source_user'@'127.0.0.1';",'');
  await startServices();
  console.log('PASS real MySQL and independent Core/Manheim services started');
  assert.equal((await request(prefix,{},false)).status,401);
  assert.equal((await fetch(connector+'/internal/v1/manheim/status')).status,401);
  const csrf=await (await request('/api/v1/auth/csrf')).json();
  assert.equal((await request('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',[csrf.headerName]:csrf.token},body:new URLSearchParams({username:'smoke_owner',password:ownerPass})})).status,200);
  const connected=await mutation(prefix+'/connect',{username:sourceUsername,password:sourcePassword});
  assert.equal(connected.status,200);const connection=await connected.json();assert.equal(connection.connected,true);assert.equal(connection.demoMode,true);
  assert.equal(JSON.stringify(connection).includes(sourcePassword),false);
  const rejectedLogin=await mutation(prefix+'/connect',{username:sourceUsername,password:'wrong-fixture-password'});assert.equal(rejectedLogin.status,400);
  assert.equal((await (await request(prefix)).json()).credentialVersion,connection.credentialVersion);
  let response=await mutation(prefix+'/credential',{token:sourceToken},'PUT');
  assert.equal(response.status,200);const first=await response.json();assert.equal(first.credentialConfigured,true);
  assert.equal(JSON.stringify(first).includes(sourceToken),false);
  const encrypted=await sql('SELECT credential_ciphertext FROM auto1_source.manheim_control WHERE id=1;');
  assert.ok(encrypted.trim().length>20);assert.equal(encrypted.includes(sourceToken),false,'Stored credential must be encrypted');
  response=await mutation(prefix+'/credential',{token:'invalid-fixture-token'},'PUT');
  assert.ok([400,401,403,422,502].includes(response.status));
  assert.equal((await (await request(prefix)).json()).credentialVersion,first.credentialVersion);
  await sync();
  let source=await until(async()=>{const p=await inventory();return p.items?.length===2&&p.items.find(x=>x.externalListingId==='OVE.FIXTURE.1');},'Core projection');
  assert.equal((await (await request('/api/v1/catalog',{},false)).json()).total,0);
  const sourcePath='/api/v1/admin/source-listings/'+source.id;
  response=await mutation(sourcePath+'/publish',{revision:source.revision});assert.ok([200,201].includes(response.status));
  let listing=await response.json();const listingPath='/api/v1/admin/listings/'+listing.id;
  assert.equal(listing.status,'PUBLISHED');
  const again=await mutation(sourcePath+'/publish',{revision:source.revision});assert.ok([200,201].includes(again.status));
  assert.equal((await again.json()).id,listing.id);
  assert.equal((await (await request('/api/v1/catalog',{},false)).json()).total,1);
  console.log('PASS token validation, invalid replacement preservation, separate inventory and explicit unique publish');
  const {id,status,updatedAt,...editable}=listing;
  response=await mutation(listingPath,{...editable,title:'Dealer override',price:'17000.00'},'PUT');assert.equal(response.status,200);listing=await response.json();
  sourceVersion++;
  await sync();
  await until(async()=>{const p=await (await request(sourcePath)).json();return p.revision>source.revision;},'updated source revision');
  listing=await (await request(listingPath)).json();assert.equal(listing.title,'Dealer override');assert.equal(listing.price,'17000.00');
  response=await mutation(listingPath+'/delete',{revision:listing.revision});assert.equal(response.status,200);
  sourceVersion++;await sync();
  await until(async()=>{const p=await (await request(sourcePath)).json();return p.revision>=3;},'post-delete import');
  source=await (await request(sourcePath)).json();
  assert.equal((await mutation(sourcePath+'/publish',{revision:source.revision})).status,409);
  assert.equal((await request('/api/v1/catalog/'+id,{},false)).status,404);
  console.log('PASS source updates preserve dealer edits and manual deletion suppression');
  mode='expired';await sync('AUTH_REQUIRED');
  assert.equal((await inventory()).total,2);mode='valid';
  const historyPath=prefix+'/runs';
  assert.equal((await request(historyPath,{},false)).status,401);
  const historyResponse=await request(historyPath+'?limit=2');assert.equal(historyResponse.status,200);assert.equal(historyResponse.headers.get('cache-control'),'no-store');
  const historyPage=await historyResponse.json();assert.equal(historyPage.items.length,2);assert.ok(historyPage.nextCursor);
  assert.equal(historyPage.items[0].state,'AUTH_REQUIRED');assert.equal(historyPage.items[0].errorCode,'AUTH_REQUIRED');
  assert.equal(Object.keys(historyPage.items[0]).length,7);
  assert.equal(JSON.stringify(historyPage).includes(sourceToken),false);
  const olderPage=await (await request(historyPath+'?limit=2&before='+historyPage.nextCursor)).json();
  assert.equal(olderPage.items.length,2);assert.ok(olderPage.items.every(item=>!historyPage.items.some(previous=>previous.id===item.id)));
  assert.equal((await request(historyPath+'?limit=101')).status,400);
  const historyBeforeRestart=await (await request(historyPath+'?limit=100')).json();
  response=await mutation(prefix+'/credential',{token:sourceToken},'PUT');assert.equal(response.status,200);
  await stop(coreProcess);await stop(connectorProcess);await startServices();
  assert.equal((await request('/api/v1/auth/me')).status,200);
  assert.equal((await (await request(prefix)).json()).credentialConfigured,true);
  assert.deepEqual(await (await request(historyPath+'?limit=100')).json(),historyBeforeRestart,'Import history survives Core and connector restart');
  console.log('PASS authenticated history, cursor pagination, secret redaction and persistence after restart');
  await sync();assert.equal((await inventory()).total,2);
  assert.equal((await request('/api/v1/catalog/'+id,{},false)).status,404);
  console.log('PASS expiry preserves inventory; encrypted credential, cursor, suppression and session survive restart');
  // Owner workflows: real MySQL, real HTTP, synthetic upstream rows only.
  extraRows=true;await sync();
  await until(async()=>{const p=await inventory();return p.total===9;},'expanded inventory');
  const sources=await inventory();
  const byLot=lot=>sources.items.find(x=>x.externalListingId===lot);
  const currentSource=async id=>(await request('/api/v1/admin/source-listings/'+id)).json();
  const selected=source=>({id:source.id,revision:source.revision,managementRevision:source.managementRevision});
  const sourceBulk=async(action,items)=>{const r=await mutation('/api/v1/admin/source-listings/bulk',{action,items});assert.equal(r.status,200);return r.json();};
  const publicBulk=async(action,items)=>{const r=await mutation('/api/v1/admin/listings/bulk',{action,items});assert.equal(r.status,200);return r.json();};
  const filtered=await (await request('/api/v1/admin/source-listings?make=Honda&model=Civic&yearMin=2021&yearMax=2024')).json();
  assert.equal(filtered.total,2);assert.ok(filtered.items.every(x=>x.make==='Honda'&&x.year>=2021));
  const excludedHonda=byLot('OVE.RULE.4');
  assert.equal((await sourceBulk('EXCLUDE',[selected(excludedHonda)])).succeeded,1);
  assert.equal((await inventory()).total,8);
  assert.equal((await (await request('/api/v1/admin/source-listings?excluded=true')).json()).total,1);
  sourceVersion++;await sync();assert.equal((await currentSource(excludedHonda.id)).excluded,true);
  assert.equal((await sourceBulk('PUBLISH',[selected(await currentSource(excludedHonda.id))])).failed,1);
  const ruleInput={name:'Honda Civic 2021+',enabled:true,make:'Honda',model:'Civic',yearMin:2021,yearMax:null,action:'PUBLISH'};
  response=await mutation('/api/v1/admin/import-rules/preview',ruleInput);assert.equal(response.status,200);
  const preview=await response.json();assert.equal(preview.totalEligible,1);
  response=await mutation('/api/v1/admin/import-rules',ruleInput);assert.equal(response.status,201);let rule=await response.json();
  const honda=byLot('OVE.RULE.3');
  const publishedHonda=await until(async()=>{const item=await currentSource(honda.id);return item.publicationStatus==='PUBLISHED'&&item;},'automatic filtered publication');
  assert.equal((await currentSource(byLot('OVE.RULE.5').id)).publicListingId,null,'Old year must not publish');
  assert.equal((await currentSource(excludedHonda.id)).publicListingId,null,'Excluded source must not publish');
  let autoPublic=await (await request('/api/v1/admin/listings/'+publishedHonda.publicListingId)).json();
  assert.equal((await publicBulk('HIDE',[{id:autoPublic.id,revision:autoPublic.revision}])).succeeded,1);
  await delay(1200);assert.equal((await currentSource(honda.id)).publicationStatus,'HIDDEN','Enabled rule cannot undo manual hide');
  const inventoryRule={name:'Mazda manual review',enabled:true,make:'Mazda',model:'',yearMin:2021,yearMax:null,action:'INVENTORY'};
  response=await mutation('/api/v1/admin/import-rules',inventoryRule);assert.equal(response.status,201);let manualRule=await response.json();
  await until(async()=>{const rules=await (await request('/api/v1/admin/import-rules')).json();return rules.items.find(x=>x.id===manualRule.id)?.lastEvaluatedAt;},'inventory rule evaluation');
  assert.equal((await currentSource(byLot('OVE.RULE.9').id)).publicListingId,null,'Inventory-only rule never publishes');
  const ford7=await currentSource(byLot('OVE.RULE.7').id),ford8=await currentSource(byLot('OVE.RULE.8').id);
  const mixed=await sourceBulk('PUBLISH',[selected(ford7),{...selected(ford8),revision:ford8.revision+10}]);
  assert.equal(mixed.succeeded,1);assert.equal(mixed.failed,1);
  assert.equal((await sourceBulk('PUBLISH',[selected(await currentSource(ford8.id))])).succeeded,1);
  const fordPublic7=await (await request('/api/v1/admin/listings/'+(await currentSource(ford7.id)).publicListingId)).json();
  const fordPublic8=await (await request('/api/v1/admin/listings/'+(await currentSource(ford8.id)).publicListingId)).json();
  assert.equal((await publicBulk('DELETE',[{id:fordPublic7.id,revision:fordPublic7.revision},{id:fordPublic8.id,revision:fordPublic8.revision}])).succeeded,2);
  assert.equal((await sourceBulk('EXCLUDE',[selected(await currentSource(ford7.id)),selected(await currentSource(ford8.id))])).succeeded,2);
  assert.equal((await sourceBulk('RESTORE',[selected(await currentSource(ford7.id))])).succeeded,1);
  assert.equal((await currentSource(ford7.id)).publicationStatus,'DELETED');
  rule=(await (await request('/api/v1/admin/import-rules')).json()).items.find(x=>x.id===rule.id);
  response=await mutation('/api/v1/admin/import-rules/'+rule.id,{...ruleInput,enabled:false,revision:rule.revision},'PUT');assert.equal(response.status,200);
  manualRule=(await (await request('/api/v1/admin/import-rules')).json()).items.find(x=>x.id===manualRule.id);
  assert.equal((await mutation('/api/v1/admin/import-rules/'+manualRule.id,{revision:manualRule.revision},'DELETE')).status,204);
  console.log('PASS filters, persistent exclusion, partial bulk results, automatic filtered publication, manual suppression and inventory-only rules');
  response=await mutation(prefix+'/connect',{username:sourceUsername,password:sourcePassword});assert.equal(response.status,200);
  response=await mutation(prefix+'/schedule',{enabled:true,intervalMinutes:5},'PUT');assert.equal(response.status,200);
  const previousRun=(await (await request(prefix)).json()).lastRun.id;
  await sql('UPDATE auto1_source.manheim_control SET next_run_at=DATE_SUB(CURRENT_TIMESTAMP(6),INTERVAL 1 SECOND) WHERE id=1;');
  await until(async()=>{const state=await (await request(prefix)).json();return state.lastRun?.id!==previousRun&&state.lastRun?.state==='COMPLETED';},'automatic scheduled import');
  assert.equal((await mutation(prefix+'/schedule',{enabled:false,intervalMinutes:5},'PUT')).status,200);
  assert.equal((await mutation(prefix+'/disconnect',{})).status,200);
  const disconnected=await (await request(prefix)).json();assert.equal(disconnected.connected,false);assert.equal(disconnected.schedule.enabled,false);
  assert.equal((await mutation(prefix+'/sync',{})).status,409);
  assert.equal((await mutation(prefix+'/connect',{username:sourceUsername,password:sourcePassword})).status,200);
  await stop(coreProcess);await stop(connectorProcess);await startServices();
  assert.equal((await request('/api/v1/auth/me')).status,200);
  assert.equal((await currentSource(excludedHonda.id)).excluded,true);
  assert.equal((await currentSource(ford7.id)).publicationStatus,'DELETED');
  assert.equal((await (await request(prefix)).json()).connected,true);
  assert.equal((await (await request('/api/v1/admin/import-rules')).json()).items.some(x=>x.id===rule.id&&!x.enabled),true);
  console.log('PASS scheduled import, disconnect/reconnect, and connection/rules/exclusions persistence after restart');
  if(benchmark){
    benchmarkRows=20000;
    const first=await sync();assert.equal(first.stored,benchmarkRows);
    const changeCount=Number((await sql('SELECT COUNT(*) FROM auto1_source.source_change;')).trim());
    const repeated=await sync();assert.equal(repeated.stored,0);
    assert.equal(Number((await sql('SELECT COUNT(*) FROM auto1_source.source_change;')).trim()),changeCount);
    assert.equal(Number((await sql("SELECT COUNT(*) FROM auto1_source.source_listing WHERE external_listing_id LIKE 'OVE.BENCHMARK.%';")).trim()),benchmarkRows);
    console.log(JSON.stringify({benchmark:'isolated MySQL + synthetic HTTP',rows:benchmarkRows,pageSize:250,overlap:Number(process.env.AUTO1_SMOKE_OVERLAP??0),firstRunMs:Date.parse(first.completedAt)-Date.parse(first.startedAt),repeatRunMs:Date.parse(repeated.completedAt)-Date.parse(repeated.startedAt),repeatChanges:repeated.stored}));
  }
  if(process.env.AUTO1_DEMO_PREVIEW==='1'){
    // Leave the walkthrough useful after tests deliberately hide/delete earlier examples.
    // Publish only new eligible synthetic rows; never undo tested suppressions.
    const finalInventory=await inventory();
    const eligible=finalInventory.items.filter(v=>!v.excluded&&!v.publicListingId&&v.sourceState==='ACTIVE');
    if(eligible.length)assert.equal((await sourceBulk('PUBLISH',eligible.map(selected))).succeeded,eligible.length);
    const publicDemo=await (await request('/api/v1/catalog',{},false)).json();
    assert.ok(publicDemo.total>=3,'The full demo must open with a non-empty synthetic catalog');
    console.log('PASS synthetic walkthrough catalog prepared; suppressions remain intact');
  }
  completed=true;
  if(process.env.AUTO1_SMOKE_KEEP_ALIVE==='1'){
    const handoff=join(run,'credentials.json');
    await writeFile(handoff,JSON.stringify({baseUrl:base,username:'smoke_owner',password:ownerPass,sourceToken,sourceUsername,sourcePassword}),{mode:0o600});
    console.log('Live private handoff: '+handoff);
    while(true){try{await access(join(run,'STOP'));break;}catch{}await delay(1000);}
    await unlink(handoff);
  }
}finally{
  if(!completed){
    if(connectorProcess)await writeFile(join(run,'connector.log'),connectorProcess.diagnostics());
    if(coreProcess)await writeFile(join(run,'core.log'),coreProcess.diagnostics());
    try{console.error('Run diagnostics:',await sql('SELECT state,seen,stored_count,error_code FROM auto1_source.sync_run ORDER BY started_at;'));}catch{}
    console.error('Sanitized diagnostic directory: '+run);
  }
  await stop(coreProcess);await stop(connectorProcess);
  if(dbProcess?.exitCode===null){try{await sql('SHUTDOWN;');}catch{await stop(dbProcess);}}
  await new Promise(res=>fixture.close(res));
  console.log(completed?'PASS integration complete; owned processes stopped':'Integration stopped; owned processes cleaned up');
}
