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
 const phoenixReference='https://www.warhammer.com/en-WW/shop/Emperor-s-Children-Phoenix-Terminators-2018';
 const apothecaryReference='https://www.warhammer-community.com/en-gb/articles/HfHd1A34/patch-up-your-battered-legions-with-this-pair-of-surgical-space-marines/';
 const emperorReference='https://www.warhammer-community.com/en-gb/articles/eplrz3zn/designing-the-emperors-children-part-1-realising-the-excess-and-the-depravity-of-the-chosen-of-slaanesh/';
 const emperorSources={
  '药剂师':apothecaryReference, '痛苦使徒':apothecaryReference,
  '凤凰卫队':phoenixReference, '凤凰卫队新兵':phoenixReference,
 };
 const guardReference='https://assets.warhammer-community.com/eng_warhammer40000_astra_militarum_dec24-opqyscxb6d-om7f8dcfaf.pdf';
 const atlases = [
  // Card names are listed in reading order for each numbered atlas.
  {file: 'collection-1', columns: 4, names: [
     '黎曼鲁斯坦克', '巴西利斯克', '帝国卫队老兵', '狙击手',
     '征召兵', '星界军', '卡迪亚突击队', '欧格林巨兽',
     '石化蜥蜴自行火炮', '卡迪亚征召兵', '荒诞风灵能者', '卡迪亚重武器组',
     '暴风兵小队', '欧格林辅助兵', '压制火力组', '战线监察官',
  ]},
  {file: 'collection-2', columns: 3, names: [
     '临时战场指令', '紧急通讯', '就地固守',
     '火力覆盖', '紧急兵力征召', '全军总攻',
     '后送医疗', '通讯封锁',
  ]},
  {file: 'collection-3', columns: 4, names: [
     '声波教徒', '极速猛禽', '凤凰卫队', '地狱掠夺者战机',
     '声波骑士泰坦', '药剂师', '色孽邪教徒', '噪音战士新兵',
     '寻欢者', '渴望者', '凤凰卫队新兵', '色孽猎手',
     '痛苦使徒', '快乐追寻者', '极乐狂信者', '屠戮乐师',
  ]},
  {file: 'collection-4', columns: 4, names: [
     '感官超载', '催眠麝香', '折磨鞭笞', '完美主义',
     '傲慢之罪', '战斗兴奋剂', '过度残忍', '无尽渴望',
     '毁灭交响曲', '眩音侍从', '诱惑使徒', '痛苦回流',
     '感官屏障', '失控共鸣',
  ]},
  {file: 'collection-5', columns: 4, names: [
     '丛林斥候', '卡塔昌新兵', '爆破工兵', '喷火兵小队',
     '恶魔猎手老兵', '猛毒陷阱手', '卡塔昌哨兵机甲（喷火型）', '死亡世界奇美拉',
     '卡塔昌上尉', '丛林潜行兵', '卡塔昌老兵', '丛林机枪手',
     '丛林爆破手', '丛林喷火兵', '丛林医疗兵', '丛林战斗教官',
  ]},
  {file: 'collection-6', columns: 4, names: [
     '丛林侦察', '临时掩体', '丛林信号', '迂回行军',
     '前线重新集结', '卡塔昌欧格林盾卫', '欧格林护卫班', '诱饵侦察兵',
     '绊索伏击兵', '草丛掩护', '诱敌深入',
  ]},
  {file: 'emperor-equipment', columns: 4, reference: emperorReference, references: emperorSources, names: [
     '药剂师', '凤凰卫队', '毁灭交响曲', '完美主义',
     '凤凰卫队新兵', '诱惑使徒', '噪音战士小队', '折磨鞭笞',
     '痛苦使徒', '屠戮乐师', '音爆掠夺者坦克', '地狱掠夺者战机',
     '音爆无畏机甲', '极速猛禽', '紫金近卫', null,
  ]},
  {file: 'guard-equipment', columns: 4, reference: guardReference, names: [
     '巴西利斯克', '石化蜥蜴自行火炮', '狙击手', '卡迪亚突击队',
     '卡塔昌伏击者', '卡塔昌狙击手', '卡塔昌哨兵机甲（喷火型）', '死亡世界奇美拉',
     '卡塔昌上尉', '卡塔昌欧格林盾卫', '欧格林护卫班', '卡塔昌欧格林',
     '全军总攻', '征召兵', '丛林医疗兵', '喷火兵小队',
  ]},
 ];
 const atlasEntries = new Map();
 atlases.forEach(({file, columns, names, reference, references}) => {
  names.forEach((name, index) => {
   if(!name)return;
   const offset = coordinate => coordinate * 100 / (columns - 1);
   atlasEntries.set(name, {
    path: 'assets/card-art/' + file + '.webp',
    size: (columns * 100) + '% ' + (columns * 100) + '%',
    position: offset(index % columns) + '% ' + offset(Math.floor(index / columns)) + '%',
    reference: references?.[name] || reference,
   });
  });
 });
 return {
  get(card) {
   const entry=atlasEntries.get(card.name);
   if(entry?.reference)return entry;
   const faction = subjects[card.faction || 'cadia'];
   if (faction && Object.hasOwn(faction, card.name)) {
    return {path: 'assets/card-art/' + faction[card.name] + '.webp', size: 'cover', position: 'center 45%'};
   }
   return entry || null;
  },
 };
})();
