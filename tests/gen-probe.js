const fs = require('fs');
const h = fs.readFileSync('C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/index.html', 'utf8');
const inject = [
  '<pre id="probe"></pre>',
  '<script>',
  'document.getElementById("probe").textContent=JSON.stringify({',
  '  fsa:typeof window.showDirectoryPicker,',
  '  secure:isSecureContext,',
  '  indexedDB:typeof window.indexedDB,',
  '  localStorage:(function(){try{localStorage.setItem("__p","1");var v=localStorage.getItem("__p");localStorage.removeItem("__p");return v==="1"?"ok":"bad"}catch(e){return "blocked:"+e.name}})(),',
  '  origin:location.origin',
  '});',
  '<' + '/script>'
].join('\n');
fs.writeFileSync('C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/tests/out/wb-probe.html', h.replace('</body>', inject + '</body>'), 'utf8');
console.log('probe written');
