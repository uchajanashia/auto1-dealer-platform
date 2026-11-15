import { spawn } from 'node:child_process';
import { mkdir, access, writeFile, unlink, copyFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

// Creates a new isolated MySQL data directory; never resets existing databases.
const root = fileURLToPath(new URL('../', import.meta.url));
const mysqlBase = process.env.MYSQL_BASEDIR;
if (!mysqlBase) throw new Error('Set MYSQL_BASEDIR to an extracted official MySQL distribution.');
const suffix = process.platform === 'win32' ? '.exe' : '';
const mysqld = join(mysqlBase, 'bin', 'mysqld' + suffix);
const mysql = join(mysqlBase, 'bin', 'mysql' + suffix);
await access(mysqld); await access(mysql);
const run = join(root, '.tools', 'mysql-runs', randomUUID());
await mkdir(run, {recursive: true});
await copyFile(join(root,'services/core-api/target/app.jar'),join(run,'core-api.jar'));
const data = join(run, 'data');
const secret = () => randomBytes(24).toString('hex');
const rootPassword = secret(), dbPassword = secret(), ownerPassword = process.env.AUTO1_DEMO_PREVIEW==='1'?'Auto1-Demo-2026!':secret();
const owner = 'smoke_owner', db = 'auto1_smoke', dbUser = 'auto1_smoke';
const dbPort = await freePort(), apiPort = await freePort();
const base = 'http://127.0.0.1:' + apiPort;
let databaseProcess, coreProcess, completed = false;

function launch(command, args, env = {}, stdio = ['ignore','ignore','ignore']) {
  return spawn(command, args, {cwd:root, env:{...process.env,...env}, stdio, windowsHide:true});
}
async function command(exe, args, input = '', env = {}) {
  const child = launch(exe, args, env, ['pipe','pipe','pipe']);
  let out = '', err = '';
  child.stdout.on('data', data => out += data);
  child.stderr.on('data', data => err += data);
  child.stdin.end(input);
  const code = await new Promise((res, rej) => {child.on('error',rej); child.on('exit',res);});
  if (code !== 0) throw new Error('Command failed (' + code + '): ' + err.replaceAll(rootPassword,'[redacted]').replaceAll(dbPassword,'[redacted]').replaceAll(ownerPassword,'[redacted]'));
  return out;
}
async function freePort() {
  const server = createServer();
  await new Promise((res,rej) => {server.once('error',rej); server.listen(0,'127.0.0.1',res);});
  const port = server.address().port;
  await new Promise(res => server.close(res));
  return port;
}
const mysqlArgs = ['--no-defaults','--protocol=TCP','--host=127.0.0.1','--port='+dbPort,'--user=root','--batch','--skip-column-names'];
const sql = (input, password=rootPassword) => command(mysql,mysqlArgs,input,{MYSQL_PWD:password});
async function stop(child) {
  if (child && child.exitCode === null) await new Promise(res => {child.once('exit',res);child.kill();});
}
async function startCore() {
  const args = process.platform === 'win32' ? ['-Djdk.net.unixdomain.tmpdir='+join(tmpdir(),randomUUID(),'missing')] : [];
  coreProcess = launch('java',[...args,'-jar',join(run,'core-api.jar'),
    '--spring.profiles.active=database','--server.address=127.0.0.1','--server.port='+apiPort],{
      DATABASE_URL:'jdbc:mysql://127.0.0.1:'+dbPort+'/'+db+'?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC&forceConnectionTimeZoneToSession=true',
      DATABASE_USERNAME:dbUser,DATABASE_PASSWORD:dbPassword,
      AUTO1_BOOTSTRAP_USERNAME:owner,AUTO1_BOOTSTRAP_PASSWORD:ownerPassword,
      MEDIA_DIRECTORY:join(run,'media'),
      MANHEIM_CONNECTOR_URL:'',MANHEIM_SERVICE_KEY:'',MANHEIM_BROWSER_RECONNECT_ENABLED:'false'
    });
  for(let i=0;i<180;i++){
    if(coreProcess.exitCode !== null) throw new Error('Core exited during database startup. Check migrations/configuration; no credentials logged.');
    try {if((await fetch(base+'/actuator/health')).ok) return;} catch {}
    await new Promise(res=>setTimeout(res,500));
  }
  throw new Error('Core did not become healthy');
}
const cookies = new Map();
async function request(path, options={}, authenticated=true) {
  const headers = {...options.headers};
  if(authenticated && cookies.size) headers.Cookie = [...cookies].map(([k,v])=>k+'='+v).join('; ');
  const res = await fetch(base+path,{...options,headers,redirect:'manual'});
  if(authenticated) for(const cookie of res.headers.getSetCookie()){
    const pair = cookie.split(';')[0], at=pair.indexOf('=');
    cookies.set(pair.slice(0,at),pair.slice(at+1));
  }
  return res;
}
async function csrf(){const r=await request('/api/v1/auth/csrf');assert.equal(r.status,200);return r.json();}
async function mutation(path, body, method='POST'){
  const token=await csrf();
  return request(path,{method,headers:{'Content-Type':'application/json',[token.headerName]:token.token},body:JSON.stringify(body)});
}

try {
  await command(mysqld,['--no-defaults','--initialize-insecure','--basedir='+resolve(mysqlBase),'--datadir='+data]);
  databaseProcess=launch(mysqld,['--no-defaults','--basedir='+resolve(mysqlBase),'--datadir='+data,
    '--bind-address=127.0.0.1','--port='+dbPort,'--mysqlx=0','--console']);
  let ready=false;
  for(let i=0;i<120;i++){
    try {await sql('SELECT 1;','');ready=true;break;} catch {}
    if(databaseProcess.exitCode !== null) throw new Error('Isolated MySQL exited before readiness.');
    await new Promise(res=>setTimeout(res,500));
  }
  assert.ok(ready,'MySQL ready');
  await sql("ALTER USER 'root'@'localhost' IDENTIFIED BY '"+rootPassword+"'; CREATE DATABASE "+db+" CHARACTER SET utf8mb4; CREATE USER '"+dbUser+"'@'127.0.0.1' IDENTIFIED BY '"+dbPassword+"'; GRANT ALL PRIVILEGES ON "+db+".* TO '"+dbUser+"'@'127.0.0.1';",'');
  console.log('PASS isolated MySQL '+(await sql('SELECT VERSION();')).trim());
  await startCore();
  assert.equal((await request('/api/v1/admin/listings',{},false)).status,401);
  assert.equal((await request('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'username=x&password=x'})).status,403);
  let token=await csrf();
  const login=await request('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',[token.headerName]:token.token},body:new URLSearchParams({username:owner,password:ownerPassword}).toString()});
  assert.equal(login.status,200);
  assert.equal((await (await request('/api/v1/auth/me')).json()).role,'OWNER');
  assert.equal((await request('/api/v1/admin/listings',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403);
  console.log('PASS database owner login, session, and CSRF enforcement');
  const payload={title:'Integration vehicle',make:'Toyota',model:'Camry',year:2020,price:'12000.50',currency:'USD',mileageKm:42000,fuelType:'PETROL',transmission:'AUTOMATIC',location:'Tbilisi',description:'Synthetic integration data',imageUrl:null};
  let response=await mutation('/api/v1/admin/listings',payload);
  assert.equal(response.status,201);
  let listing=await response.json();
  assert.equal(listing.status,'DRAFT');
  const id=listing.id, path='/api/v1/admin/listings/'+id;
  assert.equal((await request('/api/v1/catalog/'+id,{},false)).status,404);
  response=await mutation(path,{...payload,title:'Updated vehicle',revision:listing.revision},'PUT');
  assert.equal(response.status,200); listing=await response.json();
  assert.equal((await mutation(path,{...payload,revision:1},'PUT')).status,409);
  response=await mutation(path+'/publish',{revision:listing.revision});
  assert.equal(response.status,200);listing=await response.json();
  assert.equal(listing.status,'PUBLISHED');
  assert.equal((await request('/api/v1/catalog/'+id,{},false)).status,200);
  console.log('PASS draft/edit/conflict/publish and public visibility');
  await stop(coreProcess);
  await startCore();
  assert.equal((await request('/api/v1/auth/me')).status,200,'JDBC session survives restart');
  listing=await (await request(path)).json();
  assert.equal(listing.title,'Updated vehicle');
  assert.equal(listing.status,'PUBLISHED');
  console.log('PASS database listing and JDBC session survive Core restart');
  for(const [action,status] of [['hide','HIDDEN'],['delete','DELETED'],['restore','DRAFT']]){
    response=await mutation(path+'/'+action,{revision:listing.revision});
    assert.equal(response.status,200);listing=await response.json();
    assert.equal(listing.status,status);
    assert.equal((await request('/api/v1/catalog/'+id,{},false)).status,404);
  }
  console.log('PASS hide/delete/restore never exposes unpublished data');
  if(process.env.AUTO1_GALLERY_SMOKE==='1'){
    const images=[];
    for(const filename of ['gallery-a.png','gallery-b.png']){
      const form=new FormData();form.set('file',new Blob([await readFile(join(root,'.tools/gallery-fixtures',filename))],{type:'image/png'}),filename);
      token=await csrf();const uploaded=await request('/api/v1/admin/media',{method:'POST',headers:{[token.headerName]:token.token},body:form});assert.equal(uploaded.status,201);
      const photo=await uploaded.json();images.push(photo.url);assert.equal((await request(photo.url,{},false)).status,404);assert.equal((await request(photo.thumbnailUrl)).status,200);
    }
    response=await mutation(path,{...payload,title:'Gallery QA fixture — synthetic images',imageUrl:images[1],imageUrls:[images[1],images[0]],revision:listing.revision},'PUT');assert.equal(response.status,200);listing=await response.json();
    assert.equal(listing.imageUrl,images[1]);assert.deepEqual(listing.imageUrls,[images[1],images[0]]);
    assert.equal((await mutation(path,{...payload,imageUrls:[],revision:listing.revision-1},'PUT')).status,409);
    response=await mutation(path+'/publish',{revision:listing.revision});assert.equal(response.status,200);listing=await response.json();
    assert.equal((await request(images[0],{},false)).status,200);
    await stop(coreProcess);await startCore();
    assert.deepEqual((await (await request('/api/v1/catalog/'+id,{},false)).json()).imageUrls,[images[1],images[0]]);
    assert.equal((await request(images[0]+'?size=thumb',{},false)).status,200);
    response=await mutation(path+'/hide',{revision:listing.revision});assert.equal(response.status,200);listing=await response.json();assert.equal((await request(images[0],{},false)).status,404);
    response=await mutation(path+'/publish',{revision:listing.revision});assert.equal(response.status,200);
    console.log('PASS real MySQL gallery: upload, ordered cover, conflict, publication visibility, media files and references survive restart; fixture listing '+id);
  }
  if(process.env.AUTO1_STATISTICS_SMOKE==='1'){
    const before=await (await fetch(base+'/api/v1/site-statistics')).json();
    const visitCsrf=await fetch(base+'/api/v1/auth/csrf');const visitCookie=visitCsrf.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');const visitToken=await visitCsrf.json();
    const payload={visitorId:randomUUID(),day:before.day};
    const visit=()=>fetch(base+'/api/v1/site-statistics/visit',{method:'POST',headers:{Cookie:visitCookie,'Content-Type':'application/json',[visitToken.headerName]:visitToken.token,'User-Agent':'AUTO1 integration fixture'},body:JSON.stringify(payload)});
    for(const response of await Promise.all([visit(),visit(),visit()]))assert.equal(response.status,204);
    const after=await (await fetch(base+'/api/v1/site-statistics')).json();assert.equal(after.visitorsToday,before.visitorsToday+1);
    await stop(coreProcess);await startCore();
    const restored=await (await fetch(base+'/api/v1/site-statistics')).json();assert.equal(restored.visitorsToday,after.visitorsToday);assert.equal(restored.vehicles,0,'The fixture listing is currently DRAFT after restore');
    assert.equal((await visit()).status,204);assert.equal((await (await fetch(base+'/api/v1/site-statistics')).json()).visitorsToday,after.visitorsToday);
    console.log('PASS real MySQL site statistics: concurrent daily deduplication, persisted count and retry after restart; unpublished vehicles excluded');
  }
  if(process.env.AUTO1_ENQUIRY_SMOKE==='1'){
    listing=await (await request(path)).json();
    if(listing.status!=='PUBLISHED'){const published=await mutation(path+'/publish',{revision:listing.revision});assert.equal(published.status,200);listing=await published.json();}
    const anonymousCsrf=await fetch(base+'/api/v1/auth/csrf');const anonymousCookie=anonymousCsrf.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');const anonymousToken=await anonymousCsrf.json();
    const enquiry={requestId:randomUUID(),name:'Synthetic enquiry fixture',phone:'+995555000000',message:'Integration only',listingId:id,consent:true,email:'Fixture@Example.test',subject:'Vehicle sale consultation'};
    const submit=()=>fetch(base+'/api/v1/enquiries',{method:'POST',headers:{Cookie:anonymousCookie,'Content-Type':'application/json',[anonymousToken.headerName]:anonymousToken.token},body:JSON.stringify(enquiry)});
    const responses=await Promise.all([submit(),submit()]);for(const result of responses)assert.equal(result.status,201);
    const receipts=await Promise.all(responses.map(result=>result.json()));assert.equal(receipts[0].id,receipts[1].id);assert.deepEqual(Object.keys(receipts[0]).sort(),['id','state']);
    const enquiries=await (await request('/api/v1/admin/enquiries?status=NEW')).json();assert.equal(enquiries.total,1);assert.equal(enquiries.items[0].listingTitle,listing.title);
    const enquiryPath='/api/v1/admin/enquiries/'+receipts[0].id;const update={status:'CONTACTED',note:'Fixture internal note',revision:1};
    assert.equal((await mutation(enquiryPath,update,'PUT')).status,200);assert.equal((await mutation(enquiryPath,update,'PUT')).status,409);
    assert.equal((await request(enquiryPath,{},false)).status,401);
    const subscribe=()=>fetch(base+'/api/v1/subscriptions',{method:'POST',headers:{Cookie:anonymousCookie,'Content-Type':'application/json',[anonymousToken.headerName]:anonymousToken.token},body:JSON.stringify({email:'Subscriber@Example.test',consent:true})});
    const subscriptions=await Promise.all([subscribe(),subscribe()]);for(const result of subscriptions){assert.equal(result.status,201);assert.deepEqual(await result.json(),{state:'RECEIVED'});}
    assert.equal((await request('/api/v1/admin/subscriptions',{},false)).status,401);
    await stop(coreProcess);await startCore();const restored=await (await request(enquiryPath)).json();assert.equal(restored.status,'CONTACTED');assert.equal(restored.note,'Fixture internal note');assert.equal(restored.revision,2);assert.equal(restored.email,'fixture@example.test');assert.equal(restored.subject,enquiry.subject);
    const savedSubscriptions=await (await request('/api/v1/admin/subscriptions')).json();assert.equal(savedSubscriptions.total,1);assert.equal(savedSubscriptions.items[0].email,'subscriber@example.test');assert.equal(savedSubscriptions.items[0].status,'PENDING');
    assert.equal((await (await request('/api/v1/admin/enquiries?status=NEW')).json()).total,0);
    console.log('PASS real MySQL enquiries and subscriptions: contact email/subject, concurrent deduplication, private admin access, staff status/note, stale revision and restart persistence; no external notification');
  }
  if(process.env.AUTO1_PRICING_SMOKE==='1'){
    listing=await (await request(path)).json();
    const specifications={vin:'1HGCM82633A004352',engine:'2.0L fixture',exteriorColor:'Blue',doors:4,features:['Synthetic fixture feature']};
    const pricing={sourcePrice:'100.05',currency:'USD',markupFixed:'0.10',markupPercent:'2.50',inlandTransport:'100',oceanTransport:'200',insurance:'10',customs:'50',otherFees:'0',confirmed:true,route:'Synthetic route'};
    response=await mutation(path,{...payload,specifications,pricing,priceType:'BUY_NOW',revision:listing.revision},'PUT');assert.equal(response.status,200);listing=await response.json();
    assert.equal((await mutation(path,{...payload,specifications,pricing:{...pricing,currency:'EUR'},priceType:'BUY_NOW',revision:listing.revision},'PUT')).status,400);
    assert.equal((await (await request(path)).json()).revision,listing.revision,'Rejected currency change must roll back');
    if(listing.status!=='PUBLISHED'){response=await mutation(path+'/publish',{revision:listing.revision});assert.equal(response.status,200);listing=await response.json();}
    await stop(coreProcess);await startCore();
    const detail=await (await request('/api/v1/catalog/'+id,{},false)).json();
    assert.equal(detail.specifications.vin,specifications.vin);assert.deepEqual(detail.specifications.features,specifications.features);assert.equal(detail.priceType,'BUY_NOW');assert.equal(detail.quote.total,'462.65');assert.equal(detail.quote.confirmed,true);
    listing=await (await request(path)).json();response=await mutation(path+'/hide',{revision:listing.revision});assert.equal(response.status,200);listing=await response.json();assert.equal((await request('/api/v1/catalog/'+id,{},false)).status,404);
    console.log('PASS real MySQL V14 vehicle specifications and decimal pricing: complete total, currency rollback, restart persistence and unpublished privacy');
  }
  token=await csrf();
  assert.equal((await request('/api/v1/auth/logout',{method:'POST',headers:{[token.headerName]:token.token}})).status,204);
  assert.equal((await request('/api/v1/auth/me')).status,401);
  console.log('PASS logout invalidates persisted session');
  if(process.env.AUTO1_CATALOG_SMOKE==='1'){
    // Synthetic rows in this newly created Core-owned database only; no source service is used.
    const fixtureRows=[];
    const testVideo=process.env.AUTO1_TEST_VIDEO_URL||null;
    if(testVideo){const url=new URL(testVideo);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.protocol,'http:');assert(/\.mp4$/i.test(url.pathname));}
    for(let i=0;i<130;i++)fixtureRows.push({id:'20000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),title:(2020+i%5)+' Toyota '+(i%2?'Corolla':'Camry')+' fixture'+String(i).padStart(3,'0'),make:'Toyota',model:i%2?'Corolla':'Camry',year:2020+i%5,price:String(10000+i*100),currency:'USD',mileage:i*1000,image:i===129?base+'/missing-catalog-photo':null});
    fixtureRows.push({id:randomUUID(),title:'2024 BMW X5 EUR fixture',make:'BMW',model:'X5',year:2024,price:'9000',currency:'EUR',mileage:15000},
      {id:randomUUID(),title:'2023 BMW X3 unknown price fixture',make:'BMW',model:'X3',year:2023,price:null,currency:'USD',mileage:null},
      {id:randomUUID(),title:'Honda Civic zero fixture',make:'Honda',model:'Civic',year:null,price:'0',currency:'USD',mileage:0});
    const literal=value=>value===null||value===undefined?'NULL':"'"+String(value).replaceAll("'","''")+"'";
    const values=fixtureRows.map((row,index)=>'('+[row.id,row.title,row.make,row.model,row.year,row.price,row.currency,row.mileage,'Hybrid','Automatic','Tbilisi',row.image,'PUBLISHED','2026-11-07 00:00:00.000000',index<130?(index%2?'FWD':'AWD'):null,index===128||index===129?testVideo:null].map(literal).join(',')+')');
    await sql('INSERT INTO '+db+'.public_listing(id,title,make,model,model_year,price,currency,mileage_km,fuel_type,transmission,location,image_url,publication_state,created_at,drive_type,video_url) VALUES '+values.join(',')+';');
    for(const state of ['DRAFT','HIDDEN','DELETED'])await sql("INSERT INTO "+db+".public_listing(id,title,make,model,publication_state) VALUES('"+randomUUID()+"','Private fixture "+state+"','HiddenOnly','PrivateModel','"+state+"');");
    const catalog=async query=>{const result=await request('/api/v1/catalog'+(query?'?'+query:''),{},false);assert.equal(result.status,200);return result.json();};
    const first=await catalog('');assert.equal(first.total,133);assert.equal(first.items.length,24);
    const ids=new Set();for(let page=0;page<6;page++)for(const item of (await catalog('page='+page)).items)assert(ids.add(item.id));assert.equal(ids.size,133);
    const filtered=await catalog('make=toyota&model=CAMRY&yearMin=2022&yearMax=2022&currency=USD&priceMin=11000&priceMax=13000&mileageMax=22000');assert.equal(filtered.total,2);
    const sorted=await catalog('currency=USD&sort=priceAsc');assert.equal(sorted.items[0].price,'0.00');assert(sorted.items.every(item=>item.currency==='USD'));
    const options=await (await request('/api/v1/catalog/filter-options',{},false)).json();assert.equal(JSON.stringify(options).includes('HiddenOnly'),false);
    assert.equal((await request('/api/v1/catalog?sort=priceAsc',{},false)).status,400);
    assert.equal((await catalog('driveType=AWD')).total,65);
    assert.equal((await catalog('hasVideo=true')).total,testVideo?2:0);
    console.log('PASS real MySQL public catalog: 133 published fixtures, all pages beyond100, compound filters, currency sorting and private-value exclusion; no source connection');
  }
  completed=true;
  console.log('PASS real MySQL admin integration complete');
} finally {
  if(completed && process.env.AUTO1_SMOKE_KEEP_ALIVE==='1'){
    const credentialsPath=join(run,'credentials.json');
    await writeFile(credentialsPath,JSON.stringify({baseUrl:base,username:owner,password:ownerPassword,apiPort,dbPort,corePid:coreProcess.pid,mysqlPid:databaseProcess.pid,mysqlBase,rootPassword,dbPassword,schema:db}),{mode:0o600});
    console.log('Retained isolated test processes; private handoff file: '+credentialsPath);
    console.log('Create '+join(run,'STOP')+' to stop this isolated test environment.');
    while(true) {
      try {await access(join(run,'STOP'));break;} catch {}
      await new Promise(res=>setTimeout(res,1000));
    }
    await stop(coreProcess);
    if(databaseProcess.exitCode===null){
      try {await sql('SHUTDOWN;');} catch {await stop(databaseProcess);}
    }
    await unlink(credentialsPath);
    console.log('Stopped isolated Core/MySQL and removed ephemeral handoff credentials.');
  } else {
    await stop(coreProcess);
    if(databaseProcess?.exitCode===null){
      try {await sql('SHUTDOWN;');} catch {await stop(databaseProcess);}
    }
  }
}
