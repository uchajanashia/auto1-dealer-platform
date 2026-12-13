// Run from the auto1-platform root after building the web workspace. Local fixtures only.
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
if(!existsSync("apps/web/.next/standalone/apps/web/server.js"))throw Error("Run npm run build --workspace=@auto1/web first");
const options={stdio:"inherit",windowsHide:true};
const fixture=spawn(process.execPath,["quality/discovery-preview.mjs"],options);
const web=spawn(process.execPath,["apps/web/start.mjs","--port","3247"],{...options,env:{
 ...process.env,AUTO1_WEB_BUILD_DIR:".next",AUTO1_INDEXABLE:"false",AUTO1_DISCOVERY_DEMO:"1",AUTO1_ALERTS_KEY:"",
 AUTO1_JOURNAL_DIR:"",CORE_API_URL:"http://127.0.0.1:3248"
}});
function close(){
 if(!fixture.killed)fixture.kill();
 if(!web.killed)web.kill();
}
for(const child of [web,fixture])child.on("exit",code=>{if(code)process.exitCode=code;close()});
process.on("SIGINT",close);
process.on("SIGTERM",close);
