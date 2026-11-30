const fs = require('fs');
const base = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/index.html';
const out = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/tests/out/wb-paltest.html';
const html = fs.readFileSync(base, 'utf8');

const test = String.raw`
<pre id="testOut" style="position:fixed;left:0;top:0;z-index:999;background:#fff;color:#000;font:12px monospace;padding:8px;white-space:pre-wrap">RUNNING</pre>
<script>
(function(){
var lines=[];
function ok(name,cond,extra){lines.push((cond?'PASS':'FAIL')+' | '+name+(extra?' | '+extra:''))}
function finish(){
  var pass=lines.filter(function(x){return /^PASS/.test(x)}).length;
  var fail=lines.length-pass;
  document.getElementById('testOut').textContent='=== WB COMMAND PALETTE SELFTEST ===\n'+lines.join('\n')+'\n=== '+pass+' PASS / '+fail+' FAIL ===';
}
function s(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function today(){return s(new Date())}
function mkStore(){
  var files={},clock=100;
  function fh(key){
    return {
      getFile:function(){return Promise.resolve({lastModified:files[key].m,size:files[key].t.length,text:function(){return Promise.resolve(files[key].t)}})},
      createWritable:function(){var buf='';return Promise.resolve({
        write:function(v){buf=v;return Promise.resolve()},
        close:function(){files[key].t=buf;files[key].m=++clock;return Promise.resolve()}
      })}
    };
  }
  return {
    _put:function(k,txt){files[k]={t:txt,m:++clock}},
    _get:function(k){return files[k]?files[k].t:null},
    _m:function(k){return files[k]?files[k].m:null},
    _has:function(k){return !!files[k]},
    _all:function(){return Object.keys(files)},
    getFileHandle:function(name,opt){
      if(!files[name]){
        if(!(opt&&opt.create))return Promise.reject(new Error('not found: '+name));
        files[name]={t:'',m:++clock};
      }
      return Promise.resolve(fh(name));
    },
    removeEntry:function(name){delete files[name];return Promise.resolve()},
    entries:function(){
      var keys=Object.keys(files),i=0;
      var it={next:function(){
        if(i>=keys.length)return Promise.resolve({done:true});
        var k=keys[i++];return Promise.resolve({done:false,value:[k,fh(k)]});
      }};
      it[Symbol.asyncIterator]=function(){return it};
      return it;
    }
  };
}
function mkTask(o){
  return Object.assign({id:'c1',title:'面板测试任务',p:1,order:1024,scope:'day',due:today()+' 10:00',
    status:'todo',tags:['测试'],created:'2026-11-20',changed:'',repeat:'',occurrences:0,lastCompleted:'',
    note:'## 需求背景\n这段正文由 VS Code 写，命令面板的任何操作都不许覆盖。\n- [ ] 待核对\n',path:''},o||{});
}
var W=window.__wb,st=W.state;
function $(id){return document.getElementById(id)}
function key(k,opt){document.dispatchEvent(new KeyboardEvent('keydown',Object.assign({key:k,bubbles:true,cancelable:true},opt||{})))}
function ctrl(k,shift){return key(k,{ctrlKey:true,shiftKey:!!shift})}
function typeIn(v){var el=$('palInput');el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}
function flush(tag){return W.commit('flush-'+tag,function(){})}
function cmdById(id,arr){
  var a=arr||W.palCommands();
  for(var i=0;i<a.length;i++)if(a[i].id===id)return a[i];
  return null;
}
/* 通过面板自身的执行路径跑一条命令，确保复用 palExec 的可用性判定与焦点逻辑 */
function execCmd(id){
  if(W.palette.open)W.closePalette();
  W.openPalette();
  var idx=-1;
  for(var i=0;i<W.palette.items.length;i++)if(W.palette.items[i].id===id)idx=i;
  if(idx<0){W.closePalette();return false}
  W.palette.cur=idx;W.palExec();
  return true;
}
function setupDisk(t){
  var root=mkStore(),ts=mkStore(),as=mkStore(),name='20261120-panel.md',path='tasks/'+name;
  W.FS.on=true;W.FS.dir=root;W.FS.tasks=ts;W.FS.archive=as;
  root._put('inbox.md','# 收集箱\n\n');
  ts._put(name,W.buildMd(t)+t.note);
  t.path=path;
  st.tasks=[t];st.inbox=[];st.inboxDoc='# 收集箱\n\n';st.mtime={};
  st.mtime[path]=ts._m(name);st.mtime['inbox.md']=root._m('inbox.md');
  st.selected=t.id;st.docOpen=true;st.docFor=null;st.view='month';st.query='';
  st.showArchived=false;st.p0Cap=3;st.sortMode='manual';
  W.undoStack.length=0;W.redoStack.length=0;W.render();
  return {root:root,ts:ts,as:as,name:name,path:path};
}
function offDisk(){W.FS.on=false;W.FS.dir=null;W.FS.tasks=null;W.FS.archive=null}

async function run(){
 try{
  /* ===== A. 注册表完整性 ===== */
  var S=W.STATIC_CMDS,all=W.palCommands(),ids={},dup=0;
  ok('A1 静态命令数量',S.length>=40,String(S.length));
  S.forEach(function(c){
    if(ids[c.id])dup++;ids[c.id]=1;
  });
  ok('A2 命令 id 唯一',dup===0,'dup='+dup);
  ok('A3 每条都有 label/group/run',S.every(function(c){return c.label&&c.group&&typeof c.run==='function'}));
  var groups=['录入','条目','重复','视图','文件','界面','跳转'];
  ok('A4 分组都在预期集合',S.every(function(c){return groups.indexOf(c.group)>=0}));
  ok('A5 六个静态分组都有命令',groups.slice(0,6).every(function(g){return S.some(function(c){return c.group===g})}));
  ok('A6 动态含任务跳转',all.some(function(c){return /^打开 · /.test(c.label)}));
  st.inbox=[{id:'probe-ib',raw:'明天 15:00 临时条目'}];
  ok('A7 有收集箱条目时动态含归类命令',W.palCommands().some(function(c){return c.group==='跳转'&&/^归类 · /.test(c.label)}));
  st.inbox=[];
  var must=['p0','p1','p2','p3','scope-day','scope-week','scope-month','scope-none',
    'done','archive','restore','up','down','editnote','rp-edit','rp-daily','rp-weekly','rp-monthly',
    'rp-skip','rp-catch','rp-end','promote','discard','capture','undo','redo','connect','import','backup'];
  ok('A8 关键写命令全部注册',must.every(function(k){return !!cmdById(k,S)}),
     must.filter(function(k){return !cmdById(k,S)}).join(','));
  ok('A9 need:task 的命令都标了依赖',S.filter(function(c){return /^(p[0-3]|scope-|done|archive|restore|up|down|editnote|rp-|export|copypath)/.test(c.id)})
    .every(function(c){return c.need==='task'}));

  /* ===== B. 模糊匹配 ===== */
  ok('B1 连续中文命中',W.fuzzyScore('撤销上一条命令','撤销')>100);
  ok('B2 子序列命中',W.fuzzyScore('撤销上一条命令','销令')>0);
  ok('B3 不相关返回 0',W.fuzzyScore('撤销上一条命令','zzz')===0);
  ok('B4 空词返回 1',W.fuzzyScore('任何','')===1);
  var cUndo=cmdById('undo',S);
  ok('B5 英文别名可命中',W.palScore(cUndo,['undo'])>0);
  ok('B6 快捷键可命中',W.palScore(cUndo,['⌃z'])>0);
  ok('B7 多词 AND',W.palScore(cUndo,['撤销','回退'])>0);
  ok('B7b 多词中有一词不命中即 0',W.palScore(cUndo,['撤销','导出'])===0);
  ok('B8 多词中有一词不命中即 0',W.palScore(cmdById('capture',S),['记一笔','zzz'])===0);
  W.openPalette();typeIn('归档');
  ok('B9 中文搜索有结果',W.palette.items.length>0&&W.palette.items.some(function(c){return c.label.indexOf('归档')>=0}));
  typeIn('P0');
  ok('B10 搜索 P0 时设为 P0 排在第一',W.palette.items[0].id==='p0',W.palette.items[0]&&W.palette.items[0].id);
  typeIn('完全不存在的词zzz');
  ok('B11 无匹配时给两条兜底',W.palette.items.length===2&&W.palette.items[0].id==='fallback-note',
     W.palette.items.map(function(x){return x.id}).join(','));
  W.closePalette();

  /* ===== C. 开关与焦点 ===== */
  ok('C1 初始隐藏',document.getElementById('palette').hidden);
  key('k',{ctrlKey:true});
  ok('C2 Ctrl+K 打开',W.palette.open===true&&!document.getElementById('palette').hidden);
  ok('C3 打开后焦点在命令输入',document.activeElement===$('palInput'));
  ctrl('k');
  ok('C4 再按 Ctrl+K 收起',W.palette.open===false&&document.getElementById('palette').hidden);
  $('addInput').focus();
  ctrl('k');
  ok('C5 输入框内也能唤起',W.palette.open===true);
  key('Escape');
  ok('C6 Esc 收起',W.palette.open===false);
  ok('C7 焦点恢复到原来的输入框',document.activeElement===$('addInput'),
     document.activeElement&&document.activeElement.id);
  $('palBtn').click();
  ok('C8 头部按钮可打开',W.palette.open===true);
  $('palShade').click();
  ok('C9 点遮罩可关闭',W.palette.open===false);
  $('dialog').hidden=false;ctrl('k');
  ok('C10 冲突对话框打开时不抢焦点',W.palette.open===false);
  $('dialog').hidden=true;
  $('addInput').blur();

  /* ===== D. 列表、分组与选择 ===== */
  offDisk();
  st.tasks=[mkTask({id:'d1',title:'甲任务',p:1}),mkTask({id:'d2',title:'乙任务',p:2,order:2048})];
  st.inbox=[{id:'ib1',raw:'明天 15:00 写需求 !高'}];
  st.selected=null;st.docOpen=false;st.docFor=null;st.view='month';W.render();
  W.openPalette();
  var groupsShown=document.querySelectorAll('#palList .pal-group').length;
  ok('D1 空查询显示分组标题',groupsShown>=6,String(groupsShown));
  ok('D2 空查询列出全部命令',W.palette.items.length===W.palCommands().length,
     W.palette.items.length+'/'+W.palCommands().length);
  ok('D3 默认选中第一条可用命令',W.cmdAvailable(W.palette.items[W.palette.cur]));
  var cur0=W.palette.cur;
  key('ArrowDown');
  ok('D4 ↓ 移动且跳过不可用项',W.palette.cur>cur0&&W.cmdAvailable(W.palette.items[W.palette.cur]),
     String(cur0)+' -> '+String(W.palette.cur));
  var cur1=W.palette.cur;
  ctrl('p');
  ok('D5 Ctrl+P 上移',W.palette.cur<cur1,String(W.palette.cur));
  ctrl('n');
  ok('D6 Ctrl+N 下移',W.palette.cur>cur1||W.palette.cur===cur1,String(W.palette.cur));
  var lab=W.palette.items[W.palette.cur].label;
  key('Tab');
  ok('D7 Tab 把命令名填进输入框',$('palInput').value===lab,$('palInput').value);
  ok('D8 补全后只剩精确结果',W.palette.items.length>=1&&W.palette.items[0].label===lab);
  typeIn('');
  ok('D9 清空后回到分组速查',W.palette.grouped===true);
  W.closePalette();

  /* ===== E. 面板里的写命令确实走 commit（含磁盘） ===== */
  var base=mkTask({p:1}),fx=setupDisk(base);
  var d0=W.undoStack.length;
  execCmd('p0');await flush('E1');
  ok('E1 面板设 P0 生效',W.find('c1').p===0,String(W.find('c1').p));
  ok('E2 写操作进了 undoStack',W.undoStack.length===d0+2,String(W.undoStack.length-d0));
  ok('E3 磁盘 frontmatter 已更新',W.splitMd(fx.ts._get(fx.name)).fm.indexOf('priority: P0')>=0);
  ok('E4 正文逐字未动',W.splitMd(fx.ts._get(fx.name)).body===base.note);
  ok('E5 执行后面板自动收起',W.palette.open===false);
  await W.undo();await W.undo();
  ok('E6 撤销回退到 P1',W.find('c1').p===1,String(W.find('c1').p));
  ok('E7 撤销把磁盘一起回退',W.splitMd(fx.ts._get(fx.name)).fm.indexOf('priority: P1')>=0);

  var base2=mkTask({repeat:'FREQ=DAILY;INTERVAL=1'}),due0=base2.due,f2=setupDisk(base2);
  execCmd('done');await flush('E8');
  ok('E8 面板完成本期推进 due',W.find('c1').due!==due0,W.find('c1').due);
  ok('E9 期数 +1',W.find('c1').occurrences===1);
  ok('E10 不生成新文件',f2.ts._all().length===1,f2.ts._all().join(','));
  ok('E11 磁盘正文不变',W.splitMd(f2.ts._get(f2.name)).body===base2.note);
  execCmd('scope-week');await flush('E12');
  ok('E12 面板改周期生效',W.find('c1').scope==='week');
  ok('E13 周期已落盘',W.splitMd(f2.ts._get(f2.name)).fm.indexOf('scope: week')>=0);
  execCmd('rp-end');await flush('E14');
  ok('E14 面板结束重复清空规则',W.find('c1').repeat==='');
  execCmd('rp-daily');await flush('E15');
  ok('E15 面板设每天重复',W.find('c1').repeat==='FREQ=DAILY;INTERVAL=1');
  var beforeArch=W.undoStack.length;
  execCmd('archive');await flush('E16');
  ok('E16 面板归档移动文件',W.find('c1').status==='archived'&&f2.as._has(f2.name),f2.as._all().join(','));
  ok('E17 归档也进撤销栈',W.undoStack.length===beforeArch+2);
  await W.undo();await W.undo();
  ok('E18 撤销把文件移回 tasks',W.find('c1').status==='todo'&&f2.ts._has(f2.name));

  /* ===== F. 键盘端到端 ===== */
  var f3=setupDisk(mkTask({p:2}));
  $('addInput').focus();
  ctrl('k');typeIn('设为 P3');key('Enter');
  await flush('F1');
  ok('F1 Ctrl+K → 输入 → 回车改了优先级',W.find('c1').p===3,String(W.find('c1').p));
  ok('F2 面板已关闭',W.palette.open===false);
  ok('F3 焦点回到原输入框',document.activeElement===$('addInput'));
  ok('F4 磁盘同步',W.splitMd(f3.ts._get(f3.name)).fm.indexOf('priority: P3')>=0);
  ctrl('k');typeIn('');
  var pBefore=W.find('c1').p,selBefore=st.selected;
  key('1');key('j');
  ok('F5 面板内按 1 不改优先级',W.find('c1').p===pBefore,String(W.find('c1').p));
  ok('F6 面板内按 J 不移动选中',st.selected===selBefore,String(st.selected));
  key('Escape');
  $('addInput').blur();
  key('z',{ctrlKey:true});   /* 第一次弹掉测试用的空 flush 记录 */
  key('z',{ctrlKey:true});   /* 第二次才是「调整优先级」 */
  await flush('F7');
  ok('F7 面板关闭后 Ctrl+Z 仍可全局撤销',W.find('c1').p===2,String(W.find('c1').p));

  /* ===== G. 动态跳转与兜底录入 ===== */
  offDisk();
  st.tasks=[mkTask({id:'g1',title:'季度报表',p:0,order:1024}),mkTask({id:'g2',title:'需求文档',p:2,order:2048})];
  st.inbox=[{id:'ig1',raw:'明天 15:00 写需求 !高'}];
  st.selected='g1';st.docOpen=true;st.docFor=null;st.view='day';st.query='';W.render();
  W.openPalette();typeIn('需求文档');
  ok('G1 按标题能搜到跳转命令',W.palette.items.some(function(c){return c.id==='goto-g2'}));
  var jumpIdx=-1;
  for(var qi=0;qi<W.palette.items.length;qi++)if(W.palette.items[qi].id==='goto-g2')jumpIdx=qi;
  if(jumpIdx>=0){W.palette.cur=jumpIdx;W.palExec()}
  ok('G2 跳转后选中目标并打开右页',st.selected==='g2'&&st.docOpen===true,st.selected);
  ok('G3 跳转自动切到月视图',st.view==='month',st.view);
  W.openPalette();typeIn('zzz完全没这个词');
  ok('G4 无匹配生成「记下」兜底',W.palette.items[0].id==='fallback-note');
  var inboxBefore=st.inbox.length;
  key('Enter');await flush('G5');
  ok('G5 兜底把整句收进收集箱',st.inbox.length===inboxBefore+1&&st.inbox[st.inbox.length-1].raw==='zzz完全没这个词');
  ok('G6 兜底走的是既有录入管线（可撤销）',W.undoStack.length>=2);
  W.openPalette();typeIn('qqq另一个不存在的词');
  var findIdx=-1;
  for(var fi=0;fi<W.palette.items.length;fi++)if(W.palette.items[fi].id==='fallback-find')findIdx=fi;
  if(findIdx>=0){W.palette.cur=findIdx;W.palExec()}
  ok('G7 兜底查找写入查询词',st.query==='qqq另一个不存在的词',st.query);
  W.closePalette();st.query='';$('searchInput').value='';W.render();

  /* ===== H. 视图 / 界面 / 可用性 ===== */
  offDisk();
  st.tasks=[mkTask({id:'h1',title:'单条任务'})];st.inbox=[];
  st.selected='h1';st.docOpen=true;st.docFor=null;st.view='month';st.query='';W.render();
  execCmd('view-day');
  ok('H1 面板切日视图',st.view==='day');
  ok('H2 tab 的 aria-selected 同步',document.querySelector('.views button[data-view="day"]').getAttribute('aria-selected')==='true');
  execCmd('view-month');
  ok('H3 面板切回月视图',st.view==='month');
  var capBefore=st.p0Cap;execCmd('cap');
  ok('H4 面板切 P0 上限',st.p0Cap!==capBefore,String(st.p0Cap));
  execCmd('sort-level');
  ok('H5 面板切按级排序',st.sortMode==='level');
  execCmd('doc-toggle');
  ok('H6 面板收起右页',st.docOpen===false);
  execCmd('doc-toggle');
  ok('H7 面板展开右页',st.docOpen===true);
  var th0=document.documentElement.dataset.theme;execCmd('theme');
  ok('H8 面板换底色',document.documentElement.dataset.theme!==th0);
  ok('H9 未连接时「断开目录」不可用',!W.cmdAvailable(cmdById('disconnect',S)));
  ok('H10 不可用原因可读',W.cmdWhy(cmdById('disconnect',S)).indexOf('连接')>=0,W.cmdWhy(cmdById('disconnect',S)));
  var len0=W.undoStack.length;
  W.openPalette();
  var di=-1;for(var hi=0;hi<W.palette.items.length;hi++)if(W.palette.items[hi].id==='disconnect')di=hi;
  W.palette.cur=di;W.palExec();
  ok('H13 有 toast 说明原因',document.getElementById('status').textContent.indexOf('连接')>=0,
     document.getElementById('status').textContent);
  await flush('H11');
  ok('H11 不可用命令执行后面板不关闭',W.palette.open===true);
  ok('H12 不可用命令不产生写操作',W.undoStack.length===len0+1,String(W.undoStack.length-len0));
  W.closePalette();
  var count0=st.tasks.length;
  execCmd('undo');await flush('H14');
  ok('H14 面板撤销命令可用',st.tasks.length===count0);

  /* ===== I. 点击执行与回归 ===== */
  offDisk();
  st.tasks=[mkTask({id:'i1',title:'点击测试',p:2})];st.inbox=[];
  st.selected='i1';st.docOpen=true;st.docFor=null;st.view='month';st.query='';W.render();
  W.openPalette();typeIn('设为 P1');
  var li=document.querySelector('#palList .pal-item.is-cur')||document.querySelector('#palList .pal-item');
  if(li)li.click();
  await flush('I1');
  ok('I1 鼠标点击也能执行命令',W.find('i1').p===1,String(W.find('i1').p));
  ok('I2 点击后面板关闭',W.palette.open===false);
  var before=st.tasks.length;
  W.openPalette();key('Escape');
  ok('I3 开关面板不改变数据',st.tasks.length===before);
  key('j');
  ok('I4 关闭后原有 J 快捷键仍工作',typeof st.selected==='string');
  ok('I5 面板未污染全局快捷键状态',st.tasks.every(function(t){return t.p===1||t.p===2}));

 }catch(e){lines.push('ERROR | '+e.message+' | '+(e.stack||'').split('\n')[1])}
 finish();
}
run();
})();
</script>
`;
fs.writeFileSync(out, html.replace('</body>', test + '</body>'), 'utf8');
console.log('generated', out);
