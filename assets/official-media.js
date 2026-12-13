/* Only manually verified unit matches are used. Unmatched cards retain original art. */
window.WFOfficialMedia = (() => {
 const verified = {"卡迪亚震击部队": {"index": 9, "x": 60.0, "y": 11.11111111111111, "subject": "CADIAN SHOCK TROOPS", "key": "cadian"}, "卡斯尔金": {"index": 29, "x": 100.0, "y": 44.44444444444444, "subject": "KASRKIN", "key": "pdf-40"}, "重武器小队": {"index": 11, "x": 100.0, "y": 11.11111111111111, "subject": "HEAVY WEAPONS SQUAD", "key": "heavy"}, "政委": {"index": 34, "x": 80.0, "y": 55.55555555555556, "subject": "COMMISSAR", "key": "pdf-50"}, "连指挥部": {"index": 10, "x": 80.0, "y": 11.11111111111111, "subject": "CADIAN COMMAND SQUAD", "key": "command"}, "克里格死亡兵团": {"index": 26, "x": 40.0, "y": 44.44444444444444, "subject": "DEATH KORPS OF KRIEG", "key": "pdf-34"}, "卡塔昌丛林战士": {"index": 27, "x": 60.0, "y": 44.44444444444444, "subject": "CATACHAN JUNGLE FIGHTERS", "key": "pdf-36"}, "哨兵机甲": {"index": 12, "x": 0.0, "y": 22.22222222222222, "subject": "SENTINEL", "key": "sentinel"}, "奇美拉装甲运兵车": {"index": 49, "x": 20.0, "y": 88.88888888888889, "subject": "CHIMERA", "key": "pdf-96"}, "黎曼鲁斯主战坦克": {"index": 43, "x": 20.0, "y": 77.77777777777779, "subject": "LEMAN RUSS BATTLE TANK", "key": "pdf-72"}, "毒刃超重型坦克": {"index": 13, "x": 20.0, "y": 22.22222222222222, "subject": "BANEBLADE", "key": "baneblade"}, "噪音战士": {"index": 1, "x": 20.0, "y": 0.0, "subject": "NOISE MARINES", "key": "noise"}, "传奇·“枪手”哈克": {"index": 31, "x": 20.0, "y": 55.55555555555556, "subject": "SERGEANT HARKER", "key": "pdf-44"}, "地狱犬喷火坦克": {"index": 40, "x": 80.0, "y": 66.66666666666666, "subject": "HELLHOUND", "key": "pdf-64"}, "军务部牧师": {"index": 30, "x": 0.0, "y": 55.55555555555556, "subject": "MINISTORUM PRIEST", "key": "pdf-42"}};
 function get(card,id) {
  if(id===29)return {provided:true,label:'原有法比乌斯角色肖像'};
  const entry=verified[card.name];
  if(!entry)return null;
  const source=entry.key.startsWith('pdf-')
    ?'https://assets.warhammer-community.com/eng_warhammer40000_astra_militarum_dec24-opqyscxb6d-om7f8dcfaf.pdf'
    :entry.key==='noise'
      ?'https://www.warhammer-community.com/en-gb/articles/s1gkweef/sunday-preview-overwhelm-your-senses-with-the-emperors-children/'
      :'https://www.warhammer-community.com/en-gb/articles/6xrbjxd6/sunday-preview-your-emperor-needs-you-join-the-astra-militarum/';
  return {...entry,label:'官方单位图片 · '+entry.subject,source};
 }
 return {get,cols:6,rows:10};
})();