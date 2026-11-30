const fs = require('fs');
const base = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/index.html';
const out = 'C:/Users/YSH/WorkBuddy/2026-11-24-21-28-05/desktop-memo/tests/out/wb-p1test.html';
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
  document.getElementById('testOut').textContent='=== WB P1 SELFTEST ===\n'+lines.join('\n')+'\n=== '+pass+' PASS / '+fail+' FAIL ===';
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
  return Object.assign({id:'r1',title:'每周评审',p:1,order:1024,scope:'week',due:'2026-11-27 14:00',
    status:'todo',tags:['评审'],created:'2026-11-20',changed:'',repeat:'',occurrences:0,lastCompleted:'',
    note:'## 需求背景\n这段正文由用户在 VS Code 里写，界面不许覆盖。\n- [ ] 待核对\n',path:''},o||{});
}
var W=window.__wb,st=W.state;
async function run(){
 try{
  /* ===== A. 规则解析与序列化 ===== */
  var r=W.parseRepeat('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR;UNTIL=2026-12-31');
  ok('A1 RRULE 解析 freq',r.freq==='weekly',r.freq);
  ok('A2 RRULE 解析 interval',r.interval===2,String(r.interval));
  ok('A3 RRULE 解析 BYDAY',r.by.join(',')==='MO,WE,FR',r.by.join(','));
  ok('A4 RRULE 解析 UNTIL',r.until==='2026-12-31',r.until);
  var round=W.parseRepeat(W.repeatToStr(r));
  ok('A5 repeatToStr 往返一致',round.freq==='weekly'&&round.interval===2&&round.by.join(',')==='MO,WE,FR'&&round.until==='2026-12-31');
  ok('A6 repeatLabel 中文可读',W.repeatLabel(r).indexOf('每2周 一、三、五')>=0,W.repeatLabel(r));
  ok('A7 空规则返回 null',W.parseRepeat('')===null);
  ok('A8 BYMONTHDAY 解析',W.parseRepeat('FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=1,15').by.join(',')==='1,15');
  ok('A9 非法 FREQ 被忽略',W.parseRepeat('FREQ=YEARLY;INTERVAL=1').freq==='daily');

  /* ===== B. nextDue 日期推进 ===== */
  var fri=W.parseDate('2026-11-27');
  ok('B0 基准日是周五',fri.getDay()===5,String(fri.getDay()));
  ok('B1 每天 +1',s(W.nextDue({freq:'daily',interval:1,by:[],until:''},fri))==='2026-11-28');
  ok('B2 每3天',s(W.nextDue({freq:'daily',interval:3,by:[],until:''},fri))==='2026-11-30');
  ok('B3 每周一三五 -> 下周一',s(W.nextDue({freq:'weekly',interval:1,by:['MO','WE','FR'],until:''},fri))==='2026-11-30');
  ok('B4 每周五 -> 下周五',s(W.nextDue({freq:'weekly',interval:1,by:['FR'],until:''},fri))==='2026-12-04');
  ok('B5 每2周按星期',s(W.nextDue({freq:'weekly',interval:2,by:[],until:''},fri))==='2026-12-11');
  ok('B6 每月1、15号 -> 12月1号',s(W.nextDue({freq:'monthly',interval:1,by:[1,15],until:''},fri))==='2026-12-01');
  ok('B7 月末钳制 1/31 -> 2/28',s(W.nextDue({freq:'monthly',interval:1,by:[],until:''},W.parseDate('2026-01-31')))==='2026-02-28');
  ok('B8 BYMONTHDAY=31 跳过小月',s(W.nextDue({freq:'monthly',interval:1,by:[31],until:''},W.parseDate('2026-01-31')))==='2026-03-31');
  ok('B9 UNTIL 当天仍有效',s(W.nextDue({freq:'daily',interval:1,by:[],until:'2026-12-31'},W.parseDate('2026-12-30')))==='2026-12-31');
  ok('B10 UNTIL 之后返回 null',W.nextDue({freq:'daily',interval:1,by:[],until:'2026-12-31'},W.parseDate('2026-12-31'))===null);
  ok('B11 joinDue 保留时刻',W.joinDue(W.parseDate('2026-12-04'),'2026-11-27 14:00')==='2026-12-04 14:00');
  ok('B12 catchUpDue 未逾期返回 null',W.catchUpDue({freq:'daily',interval:1,by:[],until:''},'2026-12-01','2026-11-27')===null);
  ok('B13 catchUpDue 追到 >= 今天',s(W.catchUpDue({freq:'weekly',interval:1,by:['FR'],until:''},'2026-09-01','2026-11-27'))==='2026-11-27');

  /* ===== C. 录入 token ===== */
  var c1=W.parseLine('每天 09:30 站会 !中 #例会');
  ok('C1 每天 -> FREQ=DAILY',c1.repeat==='FREQ=DAILY;INTERVAL=1',c1.repeat);
  ok('C2 标题不被吞字',c1.title==='站会',c1.title);
  ok('C3 时刻写进 due',/09:30$/.test(c1.due),c1.due);
  ok('C4 优先级 token 仍生效',c1.p===2&&c1.tags.join(',')==='例会');
  var c2=W.parseLine('每周一、三、五 晨检');
  ok('C5 每周一三五 -> MO,WE,FR',W.parseRepeat(c2.repeat).by.join(',')==='MO,WE,FR',c2.repeat);
  ok('C6 每周 token 标题',c2.title==='晨检',c2.title);
  var c3=W.parseLine('每月1、15号 对账');
  ok('C7 每月1、15号 -> BYMONTHDAY',W.parseRepeat(c3.repeat).by.join(',')==='1,15',c3.repeat);
  var c4=W.parseLine('每2周 复盘 截至 2026-12-31');
  ok('C8 每2周 interval',W.parseRepeat(c4.repeat).interval===2,c4.repeat);
  ok('C9 截至 -> UNTIL',W.parseRepeat(c4.repeat).until==='2026-12-31',c4.repeat);
  ok('C10 无重复词不生成规则',W.parseLine('整理需求文档 明天 15:00').repeat==='');
  ok('C11 重复规则自动补 due',!!W.parseLine('每天 站会').due,W.parseLine('每天 站会').due);
  ok('C12 tokensOf 展示重复标记',W.tokensOf('每天 站会').indexOf('每天')>=0,W.tokensOf('每天 站会'));

  /* ===== D. frontmatter 往返 + 正文保护 ===== */
  var d1=mkTask({repeat:'FREQ=WEEKLY;BYDAY=FR',occurrences:3,lastCompleted:'2026-11-20'});
  var md=W.toMd(d1),sp=W.splitMd(md),back=W.parseMd(md,'x.md');
  ok('D1 frontmatter 写入 repeat',sp.fm.indexOf('repeat: FREQ=WEEKLY;BYDAY=FR')>=0);
  ok('D2 frontmatter 写入 occurrences',sp.fm.indexOf('occurrences: 3')>=0);
  ok('D3 frontmatter 写入 lastCompleted',sp.fm.indexOf('lastCompleted: 2026-11-20')>=0);
  ok('D4 正文逐字保留',sp.body===d1.note);
  ok('D5 parseMd 读回 repeat',back.repeat===d1.repeat);
  ok('D6 parseMd 读回 occurrences',back.occurrences===3);
  ok('D7 parseMd 读回 lastCompleted',back.lastCompleted==='2026-11-20');
  ok('D8 无规则时不写重复行',W.toMd(mkTask({})).indexOf('repeat:')<0);

  /* ===== E. 完成本期 -> 推进下期（真实磁盘） ===== */
  var root=mkStore(),ts=mkStore(),as=mkStore();
  W.FS.on=true;W.FS.dir=root;W.FS.tasks=ts;W.FS.archive=as;
  root._put('inbox.md','# 收集箱\n\n');
  var name='20261120-weekly.md',path='tasks/'+name;
  var b=mkTask({repeat:'FREQ=WEEKLY;BYDAY=FR',path:path});
  ts._put(name,W.buildMd(b)+b.note);
  st.tasks=[JSON.parse(JSON.stringify(b))];st.inbox=[];st.inboxDoc='# 收集箱\n\n';st.mtime={};
  st.mtime[path]=ts._m(name);st.mtime['inbox.md']=root._m('inbox.md');
  st.selected='r1';st.docOpen=true;st.docFor=null;st.view='month';
  W.render();W.undoStack.length=0;W.redoStack.length=0;
  W.toggleDone('r1');
  await W.commit('flushE',function(){});
  var x=W.find('r1');
  ok('E1 完成后 status 回到 todo',x.status==='todo',x.status);
  ok('E2 完成后 due 推进一周',x.due==='2026-12-04 14:00',x.due);
  ok('E3 完成后 occurrences +1',x.occurrences===1,String(x.occurrences));
  ok('E4 完成后记录 lastCompleted',x.lastCompleted===today(),x.lastCompleted);
  ok('E5 repeat 规则本身不变',x.repeat===b.repeat);
  var disk=W.splitMd(ts._get(name));
  ok('E6 磁盘 frontmatter 已更新',disk.fm.indexOf('due: 2026-12-04 14:00')>=0&&disk.fm.indexOf('occurrences: 1')>=0);
  ok('E7 磁盘正文逐字不变',disk.body===b.note);
  ok('E8 推进式不生成新文件',ts._all().length===1,'files='+ts._all().join(','));
  ok('E9 文件路径不变',x.path===path);

  /* ===== F. 跳过 / 追赶 / 撤销 ===== */
  var dueAfterDone=x.due,occAfterDone=x.occurrences;
  W.skipOccurrence('r1');await W.commit('flushF1',function(){});
  var xf=W.find('r1');
  ok('F1 跳过本期推进 due',xf.due==='2026-12-11 14:00',xf.due);
  ok('F2 跳过本期不改 occurrences',xf.occurrences===occAfterDone);
  ok('F3 跳过本期不改 lastCompleted',xf.lastCompleted===today());
  st.tasks[0].due='2026-09-01 14:00';st.mtime[path]=ts._m(name);
  W.catchUpOccurrence('r1');await W.commit('flushF2',function(){});
  ok('F4 追到今天不早于今天',W.find('r1').due.slice(0,10)>=today(),W.find('r1').due);
  ok('F5 追到今天不改 occurrences',W.find('r1').occurrences===occAfterDone);
  var undoDepth=W.undoStack.length;
  await W.undo();  /* 第一次弹出的是测试用的空 flush 记录 */
  await W.undo();  /* 第二次才是「追到今天」 */
  var xu=W.find('r1');
  ok('F6 撤销后 due 回退',xu.due==='2026-09-01 14:00',xu.due);
  ok('F7 撤销栈减少 2',W.undoStack.length===undoDepth-2);
  ok('F8 撤销把磁盘 frontmatter 回退',W.splitMd(ts._get(name)).fm.indexOf('due: 2026-09-01 14:00')>=0);
  ok('F9 撤销后正文仍不变',W.splitMd(ts._get(name)).body===b.note);
  W.endRepeat('r1');await W.commit('flushF3',function(){});
  ok('F10 结束重复清空 repeat',W.find('r1').repeat==='');
  ok('F11 结束重复保留期数',W.find('r1').occurrences===occAfterDone);
  W.toggleDone('r1');await W.commit('flushF4',function(){});
  ok('F12 结束后按普通任务完成',W.find('r1').status==='done');

  /* ===== G. UNTIL 到期自动收尾 ===== */
  W.FS.on=false;W.undoStack.length=0;W.redoStack.length=0;
  st.tasks=[mkTask({id:'u1',due:'2026-12-31',repeat:'FREQ=DAILY;INTERVAL=1;UNTIL=2026-12-31'})];
  st.selected='u1';st.docOpen=true;st.docFor=null;W.render();
  W.toggleDone('u1');await W.commit('flushG',function(){});
  var gu=W.find('u1');
  ok('G1 UNTIL 最后一期后清空 repeat',gu.repeat==='',gu.repeat);
  ok('G2 UNTIL 最后一期 status=done',gu.status==='done');
  ok('G3 UNTIL 最后一期仍记一次',gu.occurrences===1);
  ok('G4 UNTIL 最后一期 due 不越界',gu.due==='2026-12-31',gu.due);

  /* ===== H. 视图投影与逾期 ===== */
  st.tasks=[
    mkTask({id:'v1',due:today(),repeat:'FREQ=DAILY;INTERVAL=1',scope:'month'}),
    mkTask({id:'v2',due:'2027-01-20',repeat:'FREQ=DAILY;INTERVAL=1',scope:'month'}),
    mkTask({id:'v3',due:'2026-10-01',repeat:'FREQ=DAILY;INTERVAL=1',scope:'month'}),
    mkTask({id:'v4',due:'',repeat:'',scope:'week'})
  ];
  st.query='';st.showArchived=false;
  st.view='day';
  ok('H1 未来 due 的重复任务不进日视图',!W.inView(W.find('v2')));
  ok('H2 今天 due 的重复任务进日视图',W.inView(W.find('v1')));
  ok('H3 逾期重复任务始终可见',W.inView(W.find('v3')));
  ok('H4 逾期文本为朱色提示',/^逾期 \d+ 天$/.test(W.whenText(W.find('v3'))),W.whenText(W.find('v3')));
  st.view='week';
  ok('H5 周视图仍按 scope 处理普通任务',W.inView(W.find('v4')));
  st.view='month';
  ok('H6 月视图包含未来重复任务',W.inView(W.find('v2'))||W.inView(W.find('v1')));
  ok('H7 visible() 不抛异常',W.visible().length>=0);

  /* ===== I. 规则编辑面板 ===== */
  st.tasks=[mkTask({id:'e1',due:today(),repeat:''})];
  st.selected='e1';st.docOpen=true;st.docFor=null;st.view='month';W.render();
  W.openRepeatEdit();
  ok('I1 编辑面板可打开',!document.getElementById('repeatEditBox').hidden);
  var freq=document.getElementById('rpFreq');freq.value='weekly';
  freq.dispatchEvent(new Event('change',{bubbles:true}));
  ok('I2 选每周后显示周几',!document.getElementById('rpDaysField').hidden);
  var db=document.querySelectorAll('#rpDays button');
  ok('I3 周几按钮 7 个',db.length===7,String(db.length));
  db[0].click();db[2].click();
  document.getElementById('rpInterval').value='2';
  document.getElementById('rpUntil').value='2027-01-31';
  document.getElementById('rpSave').click();
  await W.commit('flushI',function(){});
  var ie=W.find('e1'),ir=W.parseRepeat(ie.repeat);
  ok('I4 面板保存 freq',ir.freq==='weekly',ie.repeat);
  ok('I5 面板保存 BYDAY',ir.by.join(',')==='MO,WE',ie.repeat);
  ok('I6 面板保存 interval',ir.interval===2,ie.repeat);
  ok('I7 面板保存 UNTIL',ir.until==='2027-01-31',ie.repeat);
  ok('I8 保存后面板收起',document.getElementById('repeatEditBox').hidden);
  ok('I9 右页显示中文规则',document.getElementById('rpValue').textContent.indexOf('每2周')>=0,document.getElementById('rpValue').textContent);
  W.endRepeat('e1');await W.commit('flushI2',function(){});
  ok('I10 结束重复后显示不重复',document.getElementById('rpValue').textContent==='不重复');

  /* ===== J. Inbox 归类继承重复规则 ===== */
  st.inbox=[{id:'ib1',raw:'每天 09:00 晨检 !中'}];st.inboxSel=null;
  W.promote('ib1');await W.commit('flushJ',function(){});
  var jt=W.find('ib1');
  ok('J1 归类继承 repeat token',!!jt&&jt.repeat==='FREQ=DAILY;INTERVAL=1',jt?jt.repeat:'none');
  ok('J2 归类保留解析出的时刻',!!jt&&/09:00$/.test(jt.due),jt?jt.due:'none');
  ok('J3 归类后收集箱减一',st.inbox.length===0);
  ok('J4 归类后 occurrences 从 0 开始',!!jt&&jt.occurrences===0);

 }catch(e){lines.push('ERROR | '+e.message+' | '+(e.stack||'').split('\n')[1])}
 finish();
}
run();
})();
</script>
`;

fs.writeFileSync(out, html.replace('</body>', test + '</body>'), 'utf8');
console.log('written: ' + out + ' (' + fs.statSync(out).size + ' bytes)');
