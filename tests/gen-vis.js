const fs = require('fs');
const base = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/index.html';
const html = fs.readFileSync(base, 'utf8');
const dir = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/tests/out/';

function make(name, js) {
  const inject = '<script>\n(function(){\n' + js + '\n})();\n</script>\n';
  fs.writeFileSync(dir + name, html.replace('</body>', inject + '</body>'), 'utf8');
  console.log('written ' + name);
}

make('wb-vis-inbox.html', `
var W=window.__wb;
W.state.inbox=[
 {id:'v1',raw:'想一下周报口径 !高 #工作'},
 {id:'v2',raw:'给 agent 补一段上下文 明天 15:00'},
 {id:'v3',raw:'整理书签 本月 !低'}
];
W.state.inboxSel='v1';
W.render();
`);

make('wb-vis-dialog.html', `
var W=window.__wb;
W.state.inbox=[{id:'v1',raw:'想一下周报口径 !高 #工作'},{id:'v2',raw:'给 agent 补一段上下文 明天 15:00'}];
W.state.inboxSel='v1';
W.render();
W.showDialog({title:'有人从外面改了这个文件',body:'<div class="dlg-cols"><div><span class="dlg-lbl">磁盘上的正文</span><pre>## 需求背景\\n财务要 Q3 汇总口径。\\n\\n## 外部补充\\nagent 刚写进来的一段说明，需要保留。</pre></div><div><span class="dlg-lbl">页面里的正文</span><pre>## 需求背景\\n财务要 Q3 汇总口径。\\n\\n## 验收标准\\n- 三张表口径一致</pre></div></div><p class="dlg-note">tasks/20261126-tijiao.md 在页面之外被改过。默认只重写 frontmatter，正文原样保留磁盘版本。</p>',buttons:[{label:'只合并 frontmatter（推荐）',value:'merge',primary:true},{label:'用页面版本覆盖',value:'overwrite'},{label:'放弃改动，读磁盘',value:'disk'}]});
`);

make('wb-vis-archived.html', `
var W=window.__wb;
W.state.showArchived=true;
W.state.tasks[1].status='archived';
W.state.tasks[1].path='archive/20261126-zhouwu.md';
W.render();
`);
