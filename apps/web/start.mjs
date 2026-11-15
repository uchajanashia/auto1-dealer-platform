import {cp,access} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
// Run Next's generated standalone server, with its local public/static assets.
const root=dirname(fileURLToPath(import.meta.url)),distDir=process.env.AUTO1_WEB_BUILD_DIR??'.next';let port='3000',hostname='127.0.0.1';
if(!/^[A-Za-z0-9._-]+$/.test(distDir)||distDir==='.'||distDir==='..')throw new Error('AUTO1_WEB_BUILD_DIR must be a build directory name.');
for(let index=2;index<process.argv.length;index++){
  const option=process.argv[index],value=process.argv[++index];
  if(option==='--port'&&value)port=value;else if(option==='--hostname'&&value)hostname=value;else throw new Error('Use --port and --hostname.');
}
if(!/^\d+$/.test(port)||Number(port)<1024||Number(port)>65535)throw new Error('Use a port between1024 and65535.');
const build=join(root,distDir),output=join(build,'standalone/apps/web'),server=join(output,'server.js');
try{await access(server);}catch{throw new Error('Build the web app before starting it.');}
await cp(join(root,'public'),join(output,'public'),{recursive:true});
await cp(join(build,'static'),join(output,distDir,'static'),{recursive:true});
process.env.PORT=port;process.env.HOSTNAME=hostname;
await import(pathToFileURL(server).href);
