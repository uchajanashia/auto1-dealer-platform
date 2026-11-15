import {spawn} from 'node:child_process';
import {readFile,writeFile,access,unlink} from 'node:fs/promises';
import {resolve,join,dirname,basename,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';

// Local, synthetic owner preview. This never connects to Manheim or an existing database.
const root=fileURLToPath(new URL('../',import.meta.url));
const accessFile=join(root,'.tools/DEMO-ACCESS.txt');
const adminPort=Number(process.env.AUTO1_DEMO_ADMIN_PORT||5373),webPort=Number(process.env.AUTO1_DEMO_WEB_PORT||3035);
if(![adminPort,webPort].every(p=>Number.isInteger(p)&&p>1024&&p<65536)||adminPort===webPort)throw new Error('Choose two distinct local ports from 1025 to 65535.');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const children=[];let handoff,stopping=false,fixture;
async function portAvailable(port){
 await new Promise((resolve,reject)=>{const server=createServer();server.once('error',()=>reject(new Error('Local port '+port+' is in use; existing process was not stopped.')));server.listen(port,'127.0.0.1',()=>server.close(resolve));});
}
function launch(script,args=[],env={},cwd=root){
 const child=spawn(process.execPath,[script,...args],{cwd,env:{...process.env,...env},stdio:['ignore','pipe','pipe'],windowsHide:true});
 child.stdout.on('data',()=>{});child.stderr.on('data',()=>{});children.push(child);return child;
}
async function stop(child){if(child?.exitCode===null)await new Promise(r=>{child.once('exit',r);child.kill();});}
async function cleanup(){
 if(stopping)return;stopping=true;
 for(const child of children.filter(c=>c!==fixture))await stop(child);
 if(handoff){await writeFile(join(dirname(handoff),'STOP'),'stop').catch(()=>{});}
 if(fixture?.exitCode===null){for(let i=0;i<30&&fixture.exitCode===null;i++)await delay(500);await stop(fixture);}
 await unlink(accessFile).catch(()=>{});
}
process.on('SIGINT',()=>cleanup());process.on('SIGTERM',()=>cleanup());
async function ready(url,child){
 for(let i=0;i<120;i++){
  if(stopping||child.exitCode!==null)throw new Error('Preview frontend stopped before readiness.');
  try{if((await fetch(url,{signal:AbortSignal.timeout(1000)})).ok)return;}catch{}
  await delay(500);
 }throw new Error('Preview frontend readiness timeout.');
}
try{
 await portAvailable(adminPort);await portAvailable(webPort);
 await access(join(root,'node_modules/vite/bin/vite.js'));await access(join(root,'node_modules/next/dist/bin/next'));
 if(process.env.AUTO1_DEMO_HANDOFF){
  const candidate=resolve(process.env.AUTO1_DEMO_HANDOFF),allowed=resolve(root,'.tools/manheim-runs')+sep;
  if(!candidate.toLowerCase().startsWith(allowed.toLowerCase())||basename(candidate)!=='credentials.json')throw new Error('Attach only to this workspace synthetic fixture handoff.');
  handoff=candidate;
 }else{
  console.log('Preparing isolated synthetic inventory and verifying owner workflows. This takes a few minutes.');
  fixture=launch(join(root,'quality/mysql-manheim-smoke.mjs'),[],{
   MYSQL_BASEDIR:process.env.MYSQL_BASEDIR||join(root,'.tools/mysql/mysql-8.4.13-winx64'),AUTO1_SMOKE_KEEP_ALIVE:'1',AUTO1_DEMO_PREVIEW:'1'
  });
  let output='';fixture.stdout.on('data',chunk=>{output+=chunk;const match=output.match(/Live private handoff: ([^\r\n]+)/);if(match)handoff=match[1];});
  for(let i=0;i<600&&!handoff;i++){if(stopping||fixture.exitCode!==null)throw new Error('Synthetic fixture failed; run quality/mysql-manheim-smoke.mjs for diagnostics.');await delay(500);}
  if(!handoff)throw new Error('Synthetic fixture did not become ready.');
 }
 const credentials=JSON.parse(await readFile(handoff,'utf8'));
 const endpoint=new URL(credentials.baseUrl);if(endpoint.hostname!=='127.0.0.1'||endpoint.protocol!=='http:')throw new Error('Preview requires a loopback fixture service.');
 if(!(await fetch(endpoint.origin+'/actuator/health',{signal:AbortSignal.timeout(3000)})).ok)throw new Error('Fixture is not running.');
 const env={CORE_API_URL:endpoint.origin};
 const admin=launch(join(root,'node_modules/vite/bin/vite.js'),['--host','127.0.0.1','--port',String(adminPort),'--strictPort'],env,join(root,'apps/admin'));
 const web=launch(join(root,'node_modules/next/dist/bin/next'),['dev','--webpack','--hostname','127.0.0.1','--port',String(webPort)],env,join(root,'apps/web'));
 await Promise.all([ready('http://127.0.0.1:'+adminPort,admin),ready('http://127.0.0.1:'+webPort,web)]);
 await writeFile(accessFile,[
  'AUTO1 — მხოლოდ ლოკალური საცდელი გარემო. რეალური ანგარიშები აქ არ შეიყვანოთ.',
  'ადმინი: http://127.0.0.1:'+adminPort,'საიტი: http://127.0.0.1:'+webPort,
  'მომხმარებელი: '+credentials.username,'პაროლი: '+credentials.password,'',
  'საცდელი Manheim-ის მომხმარებელი: '+credentials.sourceUsername,
  'საცდელი Manheim-ის პაროლი: '+credentials.sourcePassword,
  '', 'გაჩერება: ამ გაშვების ტერმინალში Ctrl+C. საცდელი მონაცემები რეალურ ბაზებს არ ეხება.'
 ].join('\n'),{mode:0o600});
 console.log('Local owner preview ready: admin http://127.0.0.1:'+adminPort+' and web http://127.0.0.1:'+webPort);
 console.log('Synthetic login details: .tools/DEMO-ACCESS.txt. Keep this terminal running; Ctrl+C stops preview.');
 while(!stopping){
  if(admin.exitCode!==null||web.exitCode!==null||(fixture&&fixture.exitCode!==null))throw new Error('A preview service stopped.');
  try{await access(join(dirname(handoff),'STOP'));break;}catch{}
  await delay(1000);
 }
}finally{await cleanup();}
