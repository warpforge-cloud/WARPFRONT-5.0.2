window.WFOrkArt=(()=>{
  const faction='https://www.warhammer-community.com/en-gb/articles/7cJUmBPc/warhammer-40000-faction-focus-orks';
  const units='https://warpforge40k.com/new-cards-and-balance-update';
  const commandos='https://www.warhammer-community.com/en-gb/articles/XeHshqaF/get-to-know-the-ork-kommandos-who-bring-giant-drills-and-triple-barreled-shootas-to-kill-team';
  const walkers='https://www.warhammer-community.com/en-gb/articles/fvsvtvtu/build-a-better-waaagh-warhammer-community-cooks-up-their-ideal-ork-armies';
  const tactics='https://warpforge40k.com/gordrangs-gitstompas-announcement';
  const section=[
    faction,faction,faction,units,units,faction,faction,commandos,faction,units,faction,faction,
    faction,faction,units,commandos,faction,faction,faction,faction,walkers,walkers,units,faction,
    walkers,walkers,tactics,tactics,tactics,tactics,'https://warpforge40k.com/update-v0-6-release-notes',
    'https://warpforge40k.com/warhammer-40000-warpforge-may-2025-balance-update',tactics,
    'https://warpforge40k.com/warhammer-40000-june-2025-balance',units,tactics,
  ];
  const portraits={
    ghazghkull:faction,
    zagstruk:'https://warpforge40k.com/april-2025-warhammer-40000-warpforge-meta-report',
    grukk:'https://warpforge40k.com/warpforge-at-warhammer-fest-2023',
  };
  const sheets=new Map();
  async function loadBoardSheet(group){
    if(sheets.has(group))return;
    const image=new Image();
    sheets.set(group,image);
    const path='assets/orks/cards-'+group+'-board.webp';
    const property='--ork-board-art-'+group;
    let url;
    try{
      const response=await fetch(path);
      if(!response.ok)throw Error('Ork artwork unavailable');
      url=URL.createObjectURL(await response.blob());
      image.src=url;
      await image.decode();
      // Keep the decoded sheet alive across board redraws and HTTP cache expiry.
      document.documentElement.style.setProperty(property,'url("'+url+'")');
    }catch{
      if(url)URL.revokeObjectURL(url);
      document.documentElement.style.setProperty(property,'url("'+path+'")');
      setTimeout(()=>sheets.delete(group),4000);
    }
  }
  return {
    card(card){
      if(card.faction!=='orks')return;
      const tile=card.orkArt%12,group='abc'[Math.floor(card.orkArt/12)];
      return {path:'assets/orks/cards-'+group+'.webp',size:'400% 300%',position:(tile%4)*100/3+'% '+Math.floor(tile/4)*50+'%',group};
    },
    boardImage(group){
      loadBoardSheet(group);
      return 'var(--ork-board-art-'+group+', none)';
    },
    preloadBoard(){
      for(const group of 'abc')loadBoardSheet(group);
    },
    reference:card=>section[card.orkArt],
    commander(id){
      if(Object.hasOwn(portraits,id))return {path:'assets/orks/'+id+'.webp',label:'原创指挥官插画 · 官方资料',source:portraits[id]};
    }
  };
})();
