import {readFileSync} from 'node:fs';
import ts from 'typescript';
export function moduleUrl(url){
 let source=readFileSync(url,'utf8');
 source=source.replace(/import\s+(\w+)\s+from\s+["']([^"']+\.json)["'];?/g,(_,name,path)=>`const ${name}=${readFileSync(new URL(path,url),'utf8')};`);
 source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 source=source.replace(/from\s+["'](\.\.?\/[^"']+)["']/g,(_,path)=>'from '+JSON.stringify(moduleUrl(new URL(path.endsWith('.ts')?path:path+'.ts',url))));
 // Data URLs have no package resolution base. Resolve installed dependencies here.
 source=source.replace(/from\s+["']([\w@][^"']*)["']/g,(_,name)=>'from '+JSON.stringify(import.meta.resolve(name)));
 return 'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
}
