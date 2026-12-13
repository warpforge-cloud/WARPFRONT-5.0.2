// Portrait crops use the official photos already present in official-units.webp.
window.WFCommanderArt = (() => {
 const datasheets = 'https://assets.warhammer-community.com/eng_warhammer40000_astra_militarum_dec24-opqyscxb6d-om7f8dcfaf.pdf';
 const portraits = {
  cadia: {label: '官方模型 · 卡迪亚军官', source: datasheets + '#page=11'},
  steel: {label: '官方模型 · 黎曼鲁斯车长形象', source: datasheets + '#page=73'},
  artillery: {label: '官方模型 · 炮兵军官形象', source: datasheets + '#page=25'},
  marbo: {label: '官方模型 · 斯莱·马博', source: datasheets + '#page=39'},
  straken: {label: '官方模型 · “铁手”斯特拉肯', source: datasheets + '#page=19'},
  emperors: {
   label: '官方模型 · 福格瑞姆',
   source: 'https://www.warhammer-community.com/en-gb/articles/s1gkweef/sunday-preview-overwhelm-your-senses-with-the-emperors-children/',
  },
 };
 return {
  get(id) {
   if (!Object.hasOwn(portraits, id)) return null;
   return {...portraits[id], path: 'assets/commander-art/' + id + '.webp'};
  },
 };
})();
