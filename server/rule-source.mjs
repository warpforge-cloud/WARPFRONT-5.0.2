// The HTML fixes the engine load order for both clients and both server builds.
// Only tagged inline rules or local, simple script names are executable here.
export function ruleScripts(html, read) {
  const pattern=/<script data-rules>([\s\S]*?)<\/script>|<script src="(assets\/[a-z-]+\.js)(?:\?v=[\w-]+)?" data-wf-engine><\/script>/g;
  const files=new Set();
  const rules=[];
  let inline=0;
  for(const [,body,path] of html.matchAll(pattern)){
    if(path){
      if(files.has(path))throw Error('Duplicate rule module '+path);
      files.add(path);
      rules.push({filename:path,code:read(path)});
    }else rules.push({filename:'index.html#rules-'+(++inline),code:body});
  }
  if(inline!==4||files.size===0||files.size!==(html.match(/ data-wf-engine>/g)||[]).length)
    throw Error('Check engine script boundaries and paths');
  return rules;
}

export function workerRules(html, read) {
  const sources=ruleScripts(html,read).map(s=>s.code);
  // A legacy CommonJS export in the HTML is not a Worker global.
  const bundle=sources.join('\n;\n').replace(/^if \(typeof module !== 'undefined' && module.exports\) module.exports=.*$/m,'');
  return 'const ruleWindow=(()=>{const window={};\n'+bundle+'\nreturn window})();\n';
}
