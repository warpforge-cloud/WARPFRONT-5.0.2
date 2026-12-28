window.wfLegal=function legal(g,a,key,mode){
  const cmd='commander',C=window.WARPFRONT_45.CARDS,id=v=>v===cmd?cmd:Number(v);
  const side=key[0],target=id(key.slice(1)),v=target===cmd?null:g.find(side,target);
  const u=a.actor===cmd?null:g.find('p',a.actor);
  if(a.type==='attack'){
   if(side!=='e'||v?.hidden||v?.card===36||(!v&&g.s.enemyMarboHidden))return false;
   const guards=g.guards('e');
   return !guards.length||guards.some(x=>x.uid===target)||(u?g.canBypass(u,mode):g.s.playerMarboBypass);
  }
  if(!a.target||side!==(a.target.startsWith('enemy')?'e':'p')||(!v&&u?.card!==19))return false;
  if(a.type==='play'&&v){
    const tactic=C[g.hand('p')[a.index]]?.legionTactic;
    if(tactic&&!tactic.valid(g,'p',v))return false;
  }
  if(a.type==='skill'&&a.actor===cmd)return !!v&&g.canLegionCommander?.('p',target);
  if(a.type==='skill'&&v&&u){
   const cap=v.hpMax||C[v.card].hp;
   if(u.card===31&&!v.hidden&&!g.guards('e').some(x=>x.uid===v.uid))return false;
   if(u.card===36&&v.hp>cap/2)return false;
   if(u.card===39&&!C[v.card].vehicle)return false;
   if(u.card===59&&!v.hidden)return false;
   if(u.card===64&&v.hp>=cap)return false;
   if([29,43].includes(u.card)&&!C[v.card].inf)return false;
  }
  if(a.target==='allyVehicle'&&!C[v.card].vehicle)return false;
  if(a.target.startsWith('allyInf')&&!C[v.card].inf)return false;
  if(a.target==='allyAdjacent'&&Math.abs(g.units('p').indexOf(v)-g.units('p').indexOf(u))!==1)return false;
  return !a.chosen?.includes(target)&&(a.type!=='skill'||g.canSkill('p',u,a.index,target));
 };
