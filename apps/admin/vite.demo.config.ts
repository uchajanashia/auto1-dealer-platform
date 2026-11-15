import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
export default defineConfig({root:fileURLToPath(new URL('./demo',import.meta.url)),base:'./',plugins:[react(),{name:'preview-font-path',closeBundle(){writeFileSync(fileURLToPath(new URL('../../docs/.nojekyll',import.meta.url)),'');},enforce:'pre',transform(code,id){if(id.endsWith('dealer-workspace.css'))return code.replaceAll("url('/assets/bpg_mrgvlovani_caps_2010.woff2')","url('../public/assets/bpg_mrgvlovani_caps_2010.woff2')");}}],publicDir:false,build:{outDir:fileURLToPath(new URL('../../docs',import.meta.url)),emptyOutDir:true},server:{host:'127.0.0.1'}});
