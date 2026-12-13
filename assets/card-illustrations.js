// Each illustration is assigned to one named card, with faction as an additional check.
window.WFCardIllustrations = (() => {
 const subjects = {
  catachan: {
   '卡塔昌伏击者': 'jungle-ambusher',
   '卡塔昌欧格林': 'jungle-heavy',
   '卡塔昌狙击手': 'jungle-sniper',
   '丛林破坏者': 'jungle-saboteur',
   '战地救护': 'field-aid',
  },
  emperors: {
   '噪音战士小队': 'sonic-squad',
   '色孽祭坛': 'violet-altar',
   '狂欢之舞': 'ceremonial-dance',
   '决斗剑圣': 'duelist',
   '音爆掠夺者坦克': 'sonic-tank',
   '极乐侍从': 'armored-attendant',
   '紫金近卫': 'palace-guard',
   '音爆无畏机甲': 'sonic-walker',
   '失谐乐师': 'discordant-musician',
  },
  cadia: {
   '烟幕掩护': 'smoke-cover',
   '通讯干扰兵': 'signal-jammer',
  },
 };
 return {
  get(card) {
   const faction = subjects[card.faction || 'cadia'];
   return faction && Object.hasOwn(faction, card.name) ? faction[card.name] : null;
  },
 };
})();
