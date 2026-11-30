const fs = require('fs');
const base = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/index.html';
const T = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/tests/out';
const html = fs.readFileSync(base, 'utf8');

const cases = [
  { name: 'main', w: 1440, h: 1000, init: '' },
  { name: 'open', w: 1440, h: 1000, init: 'W.openPalette();' },
  { name: 'search', w: 1440, h: 1000, init: "W.openPalette();var e=document.getElementById('palInput');e.value='重复';e.dispatchEvent(new Event('input',{bubbles:true}));" },
  { name: 'fallback', w: 1440, h: 1000, init: "W.openPalette();var e=document.getElementById('palInput');e.value='qqq没有这个词';e.dispatchEvent(new Event('input',{bubbles:true}));" },
  { name: 'dark', w: 1440, h: 1000, dark: true, init: 'W.openPalette();' },
  { name: 'n840', w: 840, h: 1000, init: 'W.openPalette();' },
  { name: 'n560', w: 560, h: 1000, init: 'W.openPalette();' }
];

const setup = String.raw`
<script>
(function(){
 var W=window.__wb,st=W.state;
 st.inbox=[{id:'v1',raw:'明天 15:00 交周报 !高 #报表'},{id:'v2',raw:'每周一、三、五 站会 !中'},{id:'v3',raw:'整理书签 !低'}];
 st.selected=st.tasks[0]?st.tasks[0].id:null;
 st.docOpen=true;st.docFor=null;st.view='month';st.query='';
 W.render();
 __INIT__
})();
</script>
`;

cases.forEach(function (c) {
  const inject = setup.replace('__INIT__', c.init || '');
  const file = T + '/wb-v-pal-' + c.name + '.html';
  fs.writeFileSync(file, html.replace('</body>', inject + '</body>'), 'utf8');
  console.log(c.name, c.w + 'x' + c.h, c.dark ? 'dark' : 'light');
});
