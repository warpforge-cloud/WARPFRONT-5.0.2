import {readFileSync,readdirSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
const read=f=>readFileSync(f,'utf8');
const html=read('index.html');
const scripts=[...html.matchAll(/<script data-rules>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
if(scripts.length!==4)throw Error('Check rules boundaries');
const assets=['field-orders','tactical-planner','orks','first-legion','targets'].map(x=>read('assets/'+x+'.js'));
const rules=`const ruleWindow=(()=>{const window={};\n${[...scripts,...assets].join('\n;\n')}\nreturn window})();\n`;
const game=read('server/game.mjs').slice(read('server/game.mjs').indexOf('export const {CARDS')).replaceAll('context.window','ruleWindow').replaceAll(/\bexport (?=(const|function))/g,'');
const paths=['index.html',...readdirSync('assets').filter(x=>/\.(css|js)$/.test(x)).map(x=>'assets/'+x)];
const files=Object.fromEntries(paths.map(x=>[x==='index.html'?'/':'/'+x,[x.endsWith('.js')?'text/javascript; charset=utf-8':x.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8',x==='index.html'?html.replace('<script src="assets/online.js','<script src="assets/room-transport.js"></script>\n<script src="assets/online.js'):read(x)]]));
const artFiles=Object.fromEntries(readdirSync('assets/orks').filter(name=>name.endsWith('.webp')).map(name=>[
  '/assets/orks/'+name,readFileSync('assets/orks/'+name).toString('base64')
]));
mkdirSync('dist/server',{recursive:true});
mkdirSync('dist/.openai',{recursive:true});
mkdirSync('dist/drizzle',{recursive:true});
for(const f of readdirSync('sites/drizzle'))copyFileSync('sites/drizzle/'+f,'dist/drizzle/'+f);
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
writeFileSync('dist/server/index.js',`
function randomInt(max){
 const values=new Uint32Array(1);
 const ceiling=Math.floor(4294967296/max)*max;
 do{crypto.getRandomValues(values)}while(values[0]>=ceiling);
 return values[0]%max;
}
`+rules+game+'\nconst files='+JSON.stringify(files)+';\nconst artFiles='+JSON.stringify(artFiles)+';\n'+read('sites/worker.js'));
