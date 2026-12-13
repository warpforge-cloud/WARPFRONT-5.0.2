/* Official photos are assigned to an exact unit or a disclosed role equivalent. */
window.WFOfficialMedia = (() => {
 const verified = {
  "卡迪亚震击部队": {"index": 9, "x": 60.0, "y": 11.11111111111111, "subject": "CADIAN SHOCK TROOPS", "key": "cadian"},
  "卡斯尔金": {"index": 29, "x": 100.0, "y": 44.44444444444444, "subject": "KASRKIN", "key": "pdf-40", "path": "assets/card-art/official-kasrkin.webp"},
  "重武器小队": {"index": 11, "x": 100.0, "y": 11.11111111111111, "subject": "HEAVY WEAPONS SQUAD", "key": "heavy"},
  "政委": {"index": 34, "x": 80.0, "y": 55.55555555555556, "subject": "COMMISSAR", "key": "pdf-50"},
  "连指挥部": {"index": 10, "x": 80.0, "y": 11.11111111111111, "subject": "CADIAN COMMAND SQUAD", "key": "command"},
  "克里格死亡兵团": {"index": 26, "x": 40.0, "y": 44.44444444444444, "subject": "DEATH KORPS OF KRIEG", "key": "pdf-34"},
  "卡塔昌丛林战士": {"index": 27, "x": 60.0, "y": 44.44444444444444, "subject": "CATACHAN JUNGLE FIGHTERS", "key": "pdf-36"},
  "哨兵机甲": {"index": 12, "x": 0.0, "y": 22.22222222222222, "subject": "SENTINEL", "key": "sentinel"},
  "奇美拉装甲运兵车": {"index": 49, "x": 20.0, "y": 88.88888888888889, "subject": "CHIMERA", "key": "pdf-96"},
  "黎曼鲁斯主战坦克": {"index": 43, "x": 20.0, "y": 77.77777777777779, "subject": "LEMAN RUSS BATTLE TANK", "key": "pdf-72"},
  "毒刃超重型坦克": {"index": 13, "x": 20.0, "y": 22.22222222222222, "subject": "BANEBLADE", "key": "baneblade"},
  "噪音战士": {"index": 1, "x": 20.0, "y": 0.0, "subject": "NOISE MARINES", "key": "noise"},
  "传奇·“枪手”哈克": {"index": 31, "x": 20.0, "y": 55.55555555555556, "subject": "SERGEANT HARKER", "key": "pdf-44"},
  "地狱犬喷火坦克": {"index": 40, "x": 80.0, "y": 66.66666666666666, "subject": "HELLHOUND", "key": "pdf-64"},
  "军务部牧师": {"index": 30, "x": 0.0, "y": 55.55555555555556, "subject": "MINISTORUM PRIEST", "key": "pdf-42"},
  "黎曼鲁斯坦克": {"index": 44, "x": 40.0, "y": 77.77777777777779, "subject": "黎曼鲁斯歼灭者", "key": "pdf-74"},
  "暴风兵小队": {"index": 53, "x": 100.0, "y": 88.88888888888889, "subject": "Militarum Tempestus Scions", "key": "pdf-122"},
  "卡迪亚重武器组": {"index": 42, "x": 0.0, "y": 77.77777777777779, "subject": "Cadian Heavy Weapons Squad", "key": "pdf-68"},
  "荒诞风灵能者": {"index": 20, "x": 40.0, "y": 33.33333333333333, "subject": "Primaris Psyker", "key": "pdf-20", "role": "同兵种参考"},
  "决斗剑圣": {"index": 6, "x": 0.0, "y": 11.11111111111111, "subject": "Flawless Blades", "key": "blades", "role": "剑士原型", "path": "assets/card-art/official-flawless-blade.webp"},
 };
 const guardDatasheets='https://assets.warhammer-community.com/eng_warhammer40000_astra_militarum_dec24-opqyscxb6d-om7f8dcfaf.pdf';
 const emperorsPreview='https://www.warhammer-community.com/en-gb/articles/s1gkweef/sunday-preview-overwhelm-your-senses-with-the-emperors-children/';
 const guardPreview='https://www.warhammer-community.com/en-gb/articles/6xrbjxd6/sunday-preview-your-emperor-needs-you-join-the-astra-militarum/';
 const bladesDesign='https://www.warhammer-community.com/en-gb/articles/nfnfeeu1/designing-the-emperors-children-part-2-bringing-the-sons-of-the-phoenician-to-life/';
 function get(card,id) {
  if(id===29)return {provided:true,label:'原有法比乌斯角色肖像'};
  if(!Object.hasOwn(verified,card.name))return null;
  const entry=verified[card.name];
  let source=guardPreview;
  if(entry.key.startsWith('pdf-'))source=guardDatasheets+'#page='+(Number(entry.key.slice(4))+1);
  else if(entry.key==='noise')source=emperorsPreview;
  else if(entry.key==='blades')source=bladesDesign;
  return {...entry,label:'官方模型'+(entry.role?'（'+entry.role+'）':'')+' · '+entry.subject,source};
 }
 return {get,cols:6,rows:10};
})();
