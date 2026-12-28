(function(){
  const boards=new Map();
  function board(sheet){
    const path='assets/legion/deck-'+sheet+'.webp', property='--legion-deck-'+sheet;
    if(!boards.has(sheet)){
      const image=new Image();
      boards.set(sheet,image);
      fetch(path).then(r=>{
        if(!r.ok)throw Error('Art unavailable');
        return r.blob();
      }).then(blob=>{
        image.src=URL.createObjectURL(blob);
        return image.decode();
      }).then(()=>document.documentElement.style.setProperty(property,'url("'+image.src+'")'))
        .catch(()=>{
          if(image.src.startsWith('blob:'))URL.revokeObjectURL(image.src);
          document.documentElement.style.setProperty(property,'url("'+path+'")');
          setTimeout(()=>boards.delete(sheet),5000);
        });
    }
    return 'var('+property+', none)';
  }
  const commanders=['lion','azrael','belial'];
  window.WFLegionArt={
    card(c){
      if(!Number.isInteger(c.legionArt))return;
      // The last six tactics from each new army share the final sheet.
      let art=c.legionArt;
      if(art>=84&&art<90)art+=24;
      else if(art>=90&&art<114)art-=6;
      const tile=art%12;
      return {image:board(Math.floor(art/12)),position:tile%4*100/3+'% '+Math.floor(tile/4)*50+'%'};
    },
    commander(id){
      if(['plagueMarshal','bellAbbot','rotArchitect','helian','veyra','seviro'].includes(id))
        return {path:'assets/legion/'+id+'.webp',label:'原创指挥官插画'};
      if(commanders.includes(id))return {path:'assets/legion/'+id+'.webp',label:'原创指挥官插画',
        source:'https://www.warhammer.com/en-US/shop/warhammer-40000/space-marines/dark-angels'};
    }
  };
})();
function legionStatus(u,s){
  if(!u)return [];
  const c=window.WARPFRONT_45.CARDS[u.card];
  return [u.legionMark&&'猎杀',u.legionUnyielding&&'不屈',u.legionWatcher&&'守望者',
    u.legionHonor&&'荣誉 '+u.legionHonor,u.legionSealed?'封印':u.legionSealPending?'待封印':false,
    u.legionExtra&&'追加 '+u.legionExtra,u.legionAim&&'远程+5',
    c.name==='内环冠军'&&(s.playerUnits.includes(u)?s.playerLegionJudgementUsed:s.enemyLegionJudgementUsed)&&'审判已用'].filter(Boolean);
}
