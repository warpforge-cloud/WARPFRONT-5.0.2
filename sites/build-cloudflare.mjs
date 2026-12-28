import {workerRules} from '../server/rule-source.mjs';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,cpSync,rmSync} from 'node:fs';
const read = path => readFileSync(path,'utf8');
const html = read('index.html');
const rules=workerRules(html,read);
const gameSource = read('server/game.mjs');
const start = gameSource.indexOf('export const {CARDS');
if (start < 0) throw Error('Missing game exports');
const game = gameSource.slice(start).replaceAll('context.window','ruleWindow').replaceAll(/\bexport (?=(const|function))/g,'');
const workerSource=read('sites/worker.js');
const staticStart=workerSource.indexOf('    if(Object.hasOwn(artFiles,path))');
const staticEnd=workerSource.indexOf("    return new Response('Not found',{status:404});",staticStart);
if(staticStart<0||staticEnd<0) throw Error('Check worker static boundaries');
const worker=workerSource.slice(0,staticStart)+'    return env.ASSETS.fetch(request);'+workerSource.slice(staticEnd+"    return new Response('Not found',{status:404});".length);
const random='function randomInt(max){const values=new Uint32Array(1);const ceiling=Math.floor(4294967296/max)*max;do{crypto.getRandomValues(values)}while(values[0]>=ceiling);return values[0]%max;}\n';
const out='cloudflare-dist';
rmSync(out,{recursive:true,force:true});
mkdirSync(out+'/public',{recursive:true});
cpSync('assets',out+'/public/assets',{recursive:true});
const siteHtml=html.includes('src="assets/room-transport.js"')?html:html.replace('<script src="assets/online.js','<script src="assets/room-transport.js"></script>\n<script src="assets/online.js');
if(!siteHtml.includes('src="assets/room-transport.js"')) throw Error('Missing HTTP room transport');
// Older cached rule bundles cannot resolve newly added IDs. Fingerprint every
// local module and stylesheet served by both the Worker and the relay page.
const versioned=siteHtml.replace(/((?:src|href)=")(assets\/[\w./-]+\.(?:js|css))(?:\?v=[^"]*)?"/g,
  (_,attr,path)=>attr+path+'?v='+createHash('sha256').update(readFileSync(path)).digest('hex').slice(0,12)+'"');
const revision=createHash('sha256').update(versioned).update(rules).update(game).update(worker).digest('hex').slice(0,12);
writeFileSync(out+'/public/index.html',versioned.replace('<head>','<head>\n<meta name="wf-build" content="'+revision+'">'));
writeFileSync(out+'/public/_headers','/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n');
writeFileSync(out+'/worker.mjs','const buildRevision="'+revision+'";\n'+random+rules+game+'\n'+worker);
