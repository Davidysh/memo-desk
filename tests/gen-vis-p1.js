const fs = require('fs');
const base = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/index.html';
const h = fs.readFileSync(base, 'utf8');
const kill = '<style>*,*::before,*::after{animation:none!important;transition:none!important}</style>';
const dir = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/tests/out/';

function make(name, extra) {
  const inject = kill + (extra ? '<script>window.addEventListener("load",function(){setTimeout(function(){' + extra + '},80)})<\/script>' : '');
  fs.writeFileSync(dir + name, h.replace('</body>', inject + '</body>'), 'utf8');
}

make('wb-v-p1-light.html', '');
make('wb-v-p1-day.html',
  'var W=window.__wb;W.state.view="day";document.querySelectorAll(".views button").forEach(function(b){b.setAttribute("aria-selected",b.dataset.view==="day"?"true":"false")});W.state.docFor=null;W.render();');
make('wb-v-p1-edit.html',
  'var W=window.__wb;W.state.selected=W.state.tasks[1].id;W.state.docOpen=true;W.state.docFor=null;W.render();W.openRepeatEdit();');
make('wb-v-p1-overdue.html',
  'var W=window.__wb;W.state.tasks[2].due="2026-11-20 09:30";W.state.docFor=null;W.render();');
console.log('variants written');
