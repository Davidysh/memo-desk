const fs = require('fs');
const base = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/index.html';
const out = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/tests/out/wb-selftest.html';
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
  document.getElementById('testOut').textContent='=== WB SELFTEST ===\n'+lines.join('\n')+'\n=== '+pass+' PASS / '+fail+' FAIL ===';
}
function mkStore(){
  var files={},clock=100;
  function fh(key){
    return {
      getFile:function(){return Promise.resolve({lastModified:files[key].m,size:files[key].t.length,text:function(){return Promise.resolve(files[key].t)}})},
      createWritable:function(){var buf='';return Promise.resolve({
        write:function(s){buf=s;return Promise.resolve()},
        close:function(){files[key].t=buf;files[key].m=++clock;return Promise.resolve()}
      })}
    };
  }
  var dir={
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
  return dir;
}
var W=window.__wb,st=W.state;
async function run(){
 try{
  /* 1. token 解析 */
  var o=W.parseLine('明天 15:00 交周报 !高 #工作');
  ok('parseLine 标题',o.title==='交周报',JSON.stringify(o));
  ok('parseLine 优先级 !高 -> P0',o.p===0);
  ok('parseLine 周期 明天 -> day',o.scope==='day');
  ok('parseLine 时刻 15:00',/^\d{4}-\d{2}-\d{2} 15:00$/.test(o.due),o.due);
  ok('parseLine 标签 #工作',o.tags.join(',')==='工作');

  /* 2. frontmatter / 正文分离 */
  var body='## 需求背景\n这段正文是用户在 VS Code 里写的，界面不许覆盖。\n- [ ] 待核对\n';
  var t={id:'f1',title:'文件任务',p:1,order:1024,scope:'week',due:'',status:'todo',tags:['x'],created:'2026-11-26',changed:'',note:body,path:'tasks/20261126-wenjian.md'};
  var md=W.toMd(t),s=W.splitMd(md);
  ok('frontmatter 块可解析',s.ok);
  ok('正文逐字保留',s.body===body,JSON.stringify(s.body));
  var back=W.parseMd(md,'x.md');
  ok('parseMd 往返一致',back.title==='文件任务'&&back.p===1&&back.tags.join(',')==='x'&&back.note===body&&back.status==='todo');

  /* 3. inbox.md 行级重写 */
  var doc='# 收集箱\n\n我自己写的一段说明\n\n- [ ] 第一条 <!-- wb:a1 -->\n- [ ] 第二条 !高 <!-- wb:a2 -->\n';
  var r=W.renderInboxDoc({inbox:[{id:'a1',raw:'第一条'},{id:'a3',raw:'第三条'}],inboxDoc:doc});
  ok('保留用户手写说明',r.indexOf('我自己写的一段说明')>=0);
  ok('按 id 重建行',r.indexOf('wb:a1')>=0&&r.indexOf('wb:a3')>=0&&r.indexOf('wb:a2')<0);
  ok('勾掉的行不被删除',W.renderInboxDoc({inbox:[],inboxDoc:'- [ ] a <!-- wb:z -->\n- [x] 已完成\n'}).indexOf('- [x] 已完成')>=0);

  /* 4. 快速记录只进收集箱 */
  var taskCount=st.tasks.length,inboxCount=st.inbox.length;
  document.getElementById('addInput').value='给 agent 补一段上下文 !高 #工作';
  W.addFromInput();
  await W.commit('flush',function(){});
  ok('一行文本进收集箱',st.inbox.length===inboxCount+1,'inbox='+st.inbox.length);
  ok('录入不直接生成任务',st.tasks.length===taskCount);
  var cap=st.inbox[st.inbox.length-1];

  /* 5. 20 次提交 + 20 次撤销 */
  var first=st.tasks[0],startOrder=first.order;
  for(var i=0;i<20;i++)await W.commit('t'+i,function(){st.tasks[0].order=st.tasks[0].order+1});
  ok('20 次写操作全部入栈',W.undoStack.length>=20,'stack='+W.undoStack.length);
  ok('order 累加 20',st.tasks[0].order===startOrder+20,'order='+st.tasks[0].order);
  for(var j=0;j<20;j++)await W.undo();
  ok('20 次撤销逐步复原',st.tasks[0].order===startOrder,'order='+st.tasks[0].order);
  ok('重做栈有 20 条',W.redoStack.length===20,'redo='+W.redoStack.length);

  /* 6. 归类 */
  var pBefore=st.tasks.map(function(x){return x.p}).join(',');
  W.promote(cap.id,{scope:'week',p:1});
  await W.commit('flush2',function(){});
  var promoted=W.find(cap.id);
  ok('归类生成独立任务',!!promoted&&promoted.title==='给 agent 补一段上下文',promoted?promoted.title:'none');
  ok('归类可指定周期',!!promoted&&promoted.scope==='week');
  ok('归类可指定级别',!!promoted&&promoted.p===1);
  ok('归类不改动其它任务级别',st.tasks.slice(0,-1).map(function(x){return x.p}).join(',')===pBefore);
  ok('归类后收集箱减一',st.inbox.length===inboxCount);

  /* 7. 顺序与优先级分离 */
  var list=W.visible(),id0=list[0].id,p0=list[0].p,ord0=list[0].order;
  W.reorder(id0,1);
  await W.commit('flush3',function(){});
  var moved=W.find(id0);
  ok('拖动改变 order',moved.order!==ord0,ord0+' -> '+moved.order);
  ok('拖动不改 priority',moved.p===p0);
  ok('拖动切回手动排序',st.sortMode==='manual');

  /* 8. 真实文件写入：只换 frontmatter */
  var root=mkStore(),ts=mkStore(),as=mkStore();
  W.FS.on=true;W.FS.dir=root;W.FS.tasks=ts;W.FS.archive=as;
  var name='20261126-wenjian.md',path='tasks/'+name;
  root._put('inbox.md','# 收集箱\n\n');
  ts._put(name,W.buildMd(Object.assign({},t,{p:2}))+body);
  st.tasks=[Object.assign({},t)];st.inbox=[];st.inboxDoc='';st.mtime={};
  st.mtime[path]=ts._m(name);st.mtime['inbox.md']=root._m('inbox.md');
  var b1={tasks:[Object.assign({},t,{p:2})],inbox:[],inboxDoc:''};
  var a1={tasks:[Object.assign({},t,{p:1})],inbox:[],inboxDoc:''};
  await W.syncTo(b1,a1,{});
  var d1=ts._get(name);
  ok('写入后 frontmatter 更新',W.splitMd(d1).fm.indexOf('priority: P1')>=0);
  ok('写入后正文逐字不变',W.splitMd(d1).body===body);
  ok('写入未新建文件',ts._all().length===1,'files='+ts._all().join(','));

  /* 9. mtime 冲突检测 */
  st.mtime[path]=ts._m(name);
  var external=body+'\n## 外部补充\nagent 刚写进来的一段。\n';
  ts._put(name,W.buildMd(Object.assign({},t,{p:2}))+external);
  var b2={tasks:[Object.assign({},t,{p:2})],inbox:[],inboxDoc:''};
  var a2={tasks:[Object.assign({},t,{p:0})],inbox:[],inboxDoc:''};
  var caught=null;
  try{await W.syncTo(b2,a2,{})}catch(e){caught=e}
  ok('外部改动触发 CONFLICT',!!caught&&caught.code==='CONFLICT',caught?caught.code:'none');
  ok('冲突时磁盘正文未被覆盖',ts._get(name).indexOf('agent 刚写进来的一段')>=0);
  await W.syncTo(b2,a2,{conflictChoice:'merge'});
  var d2=W.splitMd(ts._get(name));
  ok('合并策略保留外部正文',d2.body===external);
  ok('合并策略仍写入新 frontmatter',d2.fm.indexOf('priority: P0')>=0);

  /* 10. 删除 / 撤销把文件带回来 */
  st.mtime[path]=ts._m(name);st.mtime['inbox.md']=root._m('inbox.md');
  st.tasks=[Object.assign({},t,{p:1})];st.inbox=[];st.inboxDoc='';
  await W.commit('删除任务',function(){st.tasks=[]});
  ok('删除后磁盘文件被移除',!ts._has(name));
  await W.undo();
  ok('撤销后任务恢复',st.tasks.length===1&&st.tasks[0].id==='f1');
  ok('撤销后磁盘文件恢复',ts._has(name));

  /* 11. 重连目录时合并离线新增，不覆盖磁盘 */
  var r2=mkStore(),ts2=mkStore(),as2=mkStore();
  W.FS.on=true;W.FS.dir=r2;W.FS.tasks=ts2;W.FS.archive=as2;
  r2._put('inbox.md','# 收集箱\n\n磁盘上原有的说明\n\n- [ ] 磁盘条目 <!-- wb:disk1 -->\n');
  ts2._put('20261126-cipan.md',W.buildMd(Object.assign({},t,{id:'diskT',title:'磁盘任务'}))+'磁盘正文\n');
  st.tasks=[{id:'localT',title:'离线新增',p:2,order:2048,scope:'day',due:'',status:'todo',tags:[],created:'2026-11-26',changed:'',note:'离线写的正文\n',path:''}];
  st.inbox=[{id:'localI',raw:'离线记的一行'}];
  st.mtime={};
  await W.bootFromDisk(true);
  ok('重连保留磁盘任务',!!W.find('diskT'));
  ok('重连补入离线新增任务',!!W.find('localT'));
  ok('重连保留磁盘收集箱行',st.inbox.some(function(x){return x.id==='disk1'}));
  ok('重连补入离线收集箱行',st.inbox.some(function(x){return x.id==='localI'}));
  ok('离线任务写成独立 md',ts2._all().length===2,'files='+ts2._all().join(','));
  ok('磁盘原有正文未被改写',ts2._get('20261126-cipan.md').indexOf('磁盘正文')>=0);
  ok('inbox.md 原有说明保留',r2._get('inbox.md').indexOf('磁盘上原有的说明')>=0);

  /* 12. P0 上限确认与键盘撤销 */
  function kt(id,title,p,o){return {id:id,title:title,p:p,order:o,scope:'day',due:'',status:'todo',tags:[],created:'2026-11-26',changed:'',note:'',path:''}}
  st.tasks=[kt('k1','甲',0,1024),kt('k2','乙',0,2048),kt('k3','丙',0,3072),kt('k4','丁',2,4096)];
  st.p0Cap=3;st.inbox=[];st.sortMode='manual';st.showArchived=false;W.render();
  W.setP('k4',0);
  ok('P0 超限时弹确认框',!document.getElementById('dialog').hidden);
  document.querySelectorAll('#dlgBtns button')[0].click();
  await new Promise(function(r){setTimeout(r,60)});
  ok('确认后仍可设为 P0',W.find('k4').p===0);
  ok('确认框已关闭',document.getElementById('dialog').hidden);
  var beforeUndo=W.undoStack.length;
  if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true}));
  await new Promise(function(r){setTimeout(r,60)});
  ok('Ctrl+Z 触发全局撤销',W.undoStack.length<beforeUndo,beforeUndo+' -> '+W.undoStack.length);

 }catch(e){lines.push('ERROR | '+e.message+' | '+(e.stack||'').split('\n')[1])}
 finish();
}
run();
})();
</script>
`;

fs.writeFileSync(out, html.replace('</body>', test + '</body>'), 'utf8');
console.log('written: ' + out + ' (' + fs.statSync(out).size + ' bytes)');
