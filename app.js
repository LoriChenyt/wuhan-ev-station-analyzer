/* 站点、筛选与 2 km 空间分析。默认数据来自 examples.js，本地导入的记录只保存在当前页面内存中。 */
'use strict';
const $=id=>document.getElementById(id);
const ico=name=>'<svg aria-hidden="true" class="ic" viewBox="0 0 24 24">'+ICONS[name]+'</svg>';
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');
document.querySelectorAll('[data-i]').forEach(el=>el.outerHTML=ico(el.dataset.i));
const brands=['哪儿充','国家电网','小桔充电','特来电','依威能源','云快充','巨电新能源','达克云','开迈斯','星星充电','蔚景云','壳牌','蔚来','特斯拉'];
const brandOf=name=>brands.find(b=>name.includes(b)||(b==='小桔充电'&&name.includes('小桔充')))||'其他';
const iconOf=b=>b==='其他'?'<span class="other">'+ico('Zap')+'</span>':'<img alt="" src="'+(window.logoFiles?.[b]||'assets/'+b+(b==='巨电新能源'?'.JPG':'.PNG'))+'">';
const nav=[['sites','MapPin','站点分布'],['heat','Flame','热力图'],['circle','Radar','生活圈'],['blind','ScanEye','服务盲区'],['sim','MapPinned','模拟选址']];
const modes=Object.fromEntries(nav.map(([k,i,t])=>[k,t]));
let mode='sites',selected=new Set(),stations=[],groups,cluster,heat,coverage=null,existing=null,sim=[],nearPoint=null,simArea=0,source='demo',busy=false;
const analysis=L.layerGroup().addTo(map),pins=L.layerGroup().addTo(map);
const picking=()=>mode==='circle'||mode==='sim';
const bd2gcj=(lng,lat)=>{
 const x=lng-.0065,y=lat-.006,a=Math.PI*3000/180,z=Math.hypot(x,y)-.00002*Math.sin(y*a),t=Math.atan2(y,x)-.000003*Math.cos(x*a);
 return [z*Math.cos(t),z*Math.sin(t)]
};
function toBd({lng:x,lat:y}){
 const a=Math.PI*3000/180,z=Math.hypot(x,y)+.00002*Math.sin(y*a),t=Math.atan2(y,x)+.000003*Math.cos(x*a);
 return {lng:z*Math.cos(t)+.0065,lat:z*Math.sin(t)+.006}
}
function parseLocal(list){
 if(!Array.isArray(list)||!list.length||list.length>5000)throw Error('请选择包含 1 至 5000 条记录的站点数组。');
 return list.map((p,i)=>{
  const {lng,lat}=p?.location||{};
  if(!Number.isFinite(lng)||!Number.isFinite(lat)||lng<113.6||lng>115.2||lat<29.9||lat>31.5||typeof p.name!=='string')throw Error('第 '+(i+1)+' 条记录缺少有效的名称或武汉地区 BD-09 坐标。');
  const [x,y]=bd2gcj(lng,lat);
  return {id:i,name:p.name,area:String(p.area||''),brand:brandOf(p.name),addr:String(p.address||''),tel:String(p.telephone||''),ll:L.latLng(y,x),bd:p.location}
 })
}
function demo(){
 return examples.map(([x,y,brand,area,place],id)=>{
  const ll=L.latLng(y,x);
  return {id,ll,bd:toBd(ll),brand,area,name:(brand==='其他'?'公共':brand)+'充电站 · '+place+' '+String(id+1).padStart(3,'0'),addr:area+' · '+place+'附近（模拟点位）',tel:''}
 })
}
function counts(list){
 const c=new Map();
 for(const s of list)c.set(s.brand,(c.get(s.brand)||0)+1);
 return [...c].sort(([a,x],[b,y])=>a==='其他'?1:b==='其他'?-1:y-x);
}
function useData(list,kind){
 source=kind;stations=list;groups=counts(stations);coverage=existing=null;
 selected.clear();$('search').value='';sim=[];nearPoint=null;
 $('dataBadge').textContent=kind==='demo'?'模拟数据':'本地数据';
 $('origin').textContent=kind==='demo'?'武汉市充电站覆盖评估与模拟选址系统 · 作品演示。按原项目各区、各品牌汇总数量，在路网附近生成 784 个模拟站点。位置、名称与分析结果均为演示，不代表实际运营情况。':'当前使用本地载入的 '+list.length+' 条站点记录。数据为历史快照，电话与站点状态未实时核验。文件不会上传。';
 $('restore').hidden=kind==='demo';switchMode('sites');home()
}
const markerShape=(color,inner)=>'<svg width="30" height="37" viewBox="0 0 30 37"><path d="M15 35 Q1.4 24 1.4 15a13.6 13.6 0 1 1 27.2 0Q28.6 24 15 35Z" fill="'+color+'" stroke="#fff" stroke-width="2.2"/>'+inner+'</svg>';
const bolt='<path fill="white" d="m17 6-9 11h6l-1 7 9-12h-6z"/>';
function icon(brand,num){
 const html=num?markerShape('#e47821','<text x="15" y="20" text-anchor="middle" font-size="13" font-family="Arial" fill="white" font-weight="bold">'+num+'</text>'):markerShape('#008970',bolt)+(brand&&brand!=='其他'&&map.getZoom()>=14?iconOf(brand):'');
 return L.divIcon({html,className:'pin',iconSize:[30,37],iconAnchor:[15,35],popupAnchor:[0,-32]})
}
function popup(s){
 return '<div class="pop"><strong>'+iconOf(s.brand)+esc(s.name)+'</strong><p>'+ico('MapPin')+esc(s.addr||s.area||'暂无地址')+'</p><p>'+ico('Phone')+esc(s.tel||(source==='demo'?'模拟站点，无联系电话':'暂无电话'))+'</p></div>'
}
function matching(){
 const q=$('search').value.trim().toLowerCase();
 return stations.filter(s=>(!selected.size||selected.has(s.brand))&&(!q||[s.name,s.addr,s.brand,s.area].join(' ').toLowerCase().includes(q)))
}
function clearLayers(){
 map.closePopup();analysis.clearLayers();pins.clearLayers();
 if(cluster){map.removeLayer(cluster);cluster=null}
 if(heat){map.removeLayer(heat);heat=null}
}
function showMarkers(list){
 if(cluster)map.removeLayer(cluster);
 const group=cluster=L.markerClusterGroup({showCoverageOnHover:false,animate:false,spiderfyOnMaxZoom:true,maxClusterRadius:z=>z<=12?72:z<15?51:30,iconCreateFunction(c){
  const n=c.getChildCount(),d=n>=30?48:n>=12?41:n>=6?35:30;
  return L.divIcon({className:'bubble'+(n>=20?' big':''),html:'<div>'+n+'</div>',iconSize:[d,d]})
 }});
 group.addLayers(list.map(s=>{
  const mk=L.marker(s.ll,{icon:icon(s.brand),title:s.name,alt:s.name});
  mk.brand=s.brand;mk.bindPopup(()=>popup(s),{minWidth:190,maxWidth:260,autoPanPaddingTopLeft:[desktop()&&!document.body.classList.contains('folded')?370:12,38],autoPanPaddingBottomRight:[22,desktop()?50:$('side').offsetHeight+15]});
  s.marker=mk;return mk
 }));
 group.on('animationend spiderfied unspiderfied',redrawNames);
 group.addTo(map);redrawNames();
}
let wasClose=false;
map.on('zoomend',()=>{
 const now=map.getZoom()>=14;
 if(wasClose!==now&&cluster)cluster.eachLayer(m=>{if(m.brand)m.setIcon(icon(m.brand))});
 wasClose=now;$('zoomIn').disabled=map.getZoom()>=17;$('zoomOut').disabled=map.getZoom()<=9;
});
function stats(list){
 $('stats').innerHTML=[[list.length,list.length===stations.length?'充电站点':'筛选站点'],[new Set(list.map(s=>s.brand).filter(b=>b!=='其他')).size,'运营品牌'],[new Set(list.map(s=>s.area).filter(Boolean)).size,'覆盖行政区']].map(([n,t])=>'<div><b>'+n+'</b><small>'+t+'</small></div>').join('')
}
function refresh(){
 const q=$('search').value.trim(),list=matching(),el=$('brands');
 $('clearSearch').hidden=!q;$('reset').disabled=!selected.size&&!q;
 $('listTitle').textContent=q?'搜索结果 · '+list.length:'品牌分布';
 const max=Math.max(...groups.map(g=>g[1]));
 const y=el.scrollTop;
 el.innerHTML=q?(list.length?list.map(s=>'<button class="station" data-id="'+s.id+'">'+iconOf(s.brand)+'<span>'+esc(s.name)+'<small>'+esc(s.addr||s.area)+'</small></span>'+ico('ChevronRight')+'</button>').join(''):'<p class="empty">未找到站点，请更换关键词或重置筛选。</p>'):groups.map(([b,n])=>'<button class="brand" data-name="'+b+'" aria-pressed="'+selected.has(b)+'">'+iconOf(b)+'<span>'+b+'</span><span class="track"><span style="width:'+n/max*100+'%"></span></span><strong>'+n+'</strong></button>').join('');
 if(!q)el.scrollTop=y;
 $('hint').innerHTML=ico('MousePointerClick')+(q?'点击结果定位到地图':selected.size?'已选 '+selected.size+' 类 · 再次点击取消选择':'点击品牌筛选站点，支持多选');
 stats(list);showMarkers(list)
}
$('brands').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.name){const name=b.dataset.name;selected.has(name)?selected.delete(name):selected.add(name);refresh();$('brands').querySelector('[data-name="'+name+'"]').focus({preventScroll:true})}
 else{
  const s=stations[Number(b.dataset.id)];$('search').blur();focusAt(s.ll,16);
  L.popup({minWidth:180,maxWidth:236,offset:[0,-22],autoPan:false}).setLatLng(s.ll).setContent(popup(s)).openOn(map);
 }
};
$('search').oninput=()=>{$('brands').scrollTop=0;refresh()};
$('clearSearch').onclick=()=>{$('search').value='';refresh();$('search').focus()};
$('reset').onclick=()=>{selected.clear();$('search').value='';$('brands').scrollTop=0;refresh()};
function guide(text){return '<div class="guide">'+ico('MousePointerClick')+'<span>'+text+'</span></div>'}
function metric(n,unit,label){return '<div class="metric"><b class="num">'+n+'</b> '+unit+'<small>'+label+'</small></div>'}
function go(k){return '<button class="primary" data-mode="'+k+'">'+modes[k]+ico('ArrowRight')+'</button>'}
function key(color,text){return '<span><i class="sw" style="background:'+color+'"></i>'+text+'</span>'}
function legend(){
 const keys={sites:'<span>'+ico('MapPin')+'充电站</span><span><b class="k">8</b>站点聚合</span>',heat:'<span>低密度</span><div class="ramp"></div><span>高密度</span>',circle:key('#008c75','2 km 生活圈')+key('#324e61','圈内站点'),blind:key('#1fa98c','已覆盖')+key('#fb9167','服务盲区'),sim:key('#1fa98c','已有覆盖')+key('#e47821','模拟站点')};
 $('legend').innerHTML=keys[mode]+(showDistrict&&mode==='sites'?'<span><i class="dash"></i>行政区界</span>':'');
 $('district').setAttribute('aria-pressed',showDistrict)
}
function switchMode(k){
 const previous=mode;mode=k;
 clearLayers();document.body.classList.toggle('heat',k==='heat');
 if(isHeat!==(k==='heat')){isHeat=k==='heat';grid.redraw();zones.setStyle(normalZone())}
 if(k!==previous&&document.body.classList.contains('folded'))fold(false);
 $('map').classList.toggle('pick',picking());
 $('nav').querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.mode===k);b.setAttribute('aria-pressed',b.dataset.mode===k)});
 $('analysis').innerHTML='';$('analysis').scrollTop=0;
 document.querySelector('h1').textContent=k==='sites'?'站点概览':modes[k];
 legend();stats(stations);
 if(k==='sites')refresh();
 if(k==='heat'){
  heat=L.heatLayer(stations.map(s=>[s.ll.lat,s.ll.lng,1]),{radius:29,blur:23,minOpacity:.25,maxZoom:12,max:5,gradient:{.1:'#4f67e9',.28:'#00cce0',.49:'#36df92',.7:'#ffdd39',1:'#ff5034'}}).addTo(map);
  $('analysis').innerHTML=guide('缩放地图，查看全市站点的密集程度。')+'<h2>各区站点数</h2><p class="note">颜色越暖，站点越集中。每个站点权重相同，不代表充电需求或利用率。</p>'+districts.features.map(f=>[f.properties.name,stations.filter(s=>s.area===f.properties.name).length]).sort((a,b)=>b[1]-a[1]).map(([a,c])=>'<div class="row">'+a+'<b>'+c+'</b></div>').join('')
 }
 if(k==='circle')drawLife();
 if(k==='blind'||k==='sim'){
  if(k==='blind')focusAt([30.569,114.32],desktop()?11.25:10);
  $('analysis').innerHTML=guide('正在合并 2 公里服务范围…');
  setTimeout(()=>{if(k!==mode)return;try{k==='blind'?drawBlind():drawSim()}catch(e){fail(e)}},30)
 }
 redrawNames();
}
function fail(e){console.error(e);$('analysis').innerHTML='<p class="note">空间计算未完成，请检查站点坐标后重试。</p>'+go('sites')}
function nearby(ll){
 const p=toBd(ll),rad=Math.PI/180;
 return stations.filter(s=>{
  const q=s.bd,a=Math.sin((q.lat-p.lat)*rad/2)**2+Math.cos(p.lat*rad)*Math.cos(q.lat*rad)*Math.sin((q.lng-p.lng)*rad/2)**2;
  return 12742000*Math.atan2(Math.sqrt(a),Math.sqrt(1-a))<=2000
 })
}
function pointText(ll){return ll.lng.toFixed(4)+'° E　'+ll.lat.toFixed(4)+'° N'}
function drawLife(){
 analysis.clearLayers();pins.clearLayers();map.closePopup();
 let html=guide('点击地图任意位置，查看直线距离 2 公里内的全部站点。');
 if(nearPoint){
  const list=nearby(nearPoint);
  L.circle(nearPoint,{radius:2000,color:'#00846a',fillOpacity:.14,weight:2,interactive:false}).addTo(analysis);
  for(const s of list)L.circleMarker(s.ll,{radius:5,color:'white',weight:1.6,fillColor:'#324e61',fillOpacity:1,bubblingMouseEvents:false}).addTo(pins).bindPopup(popup(s));
  L.marker(nearPoint,{icon:icon(),interactive:false}).addTo(pins);
  html=metric(list.length,'个站点','2 km 生活圈 · '+pointText(nearPoint))+'<div class="sectionHead"><h2>圈内品牌分布</h2><button id="clearLife">清除选点</button></div>'+counts(list).map(([b,n])=>'<div class="row">'+iconOf(b)+b+'<b>'+n+'</b></div>').join('')+(list.length?'':'<p class="note">这里的 2 公里范围内没有样本站点。</p>')+'<p class="note">点击别处重新检测。统计包含所有品牌。</p>'+go('sim')
 }else{
  stations.forEach(s=>L.circleMarker(s.ll,{radius:3.5,color:'#fff',weight:1,fillColor:'#008872',fillOpacity:.84,interactive:false}).addTo(analysis));
  html+='<div class="tip"><h3>从哪里开始？</h3><p class="note">试试在江汉路或东湖周边点选，比较圈内站点数量和运营品牌。</p><button class="primary" id="tryLife">查看江汉路生活圈</button></div>'
 }
 $('analysis').innerHTML=html;
 if($('tryLife'))$('tryLife').onclick=()=>lifeAt(L.latLng(30.581,114.292));
 if($('clearLife'))$('clearLife').onclick=()=>{nearPoint=null;drawLife()}
}
function lifeAt(ll){nearPoint=ll;drawLife();focusAt(ll,Math.min(14,Math.max(11,Math.floor(Math.log2(Math.max(180,Math.min(map.getSize().y-(desktop()?100:$('side').offsetHeight+50),map.getSize().x-(desktop()?390:50)))*33800/4300)*4)/4)))}
// Pairwise union avoids repeatedly clipping hundreds of points against the full city.
function merge(parts){
 let a=parts.filter(Boolean);
 while(a.length>1){
  const next=[];
  for(let i=0;i<a.length;i+=2)next.push(a[i+1]?turf.union(a[i],a[i+1]):a[i]);
  a=next
 }
 return a[0]||null
}
const point=ll=>turf.point([ll.lng,ll.lat]);
const buffer=ll=>turf.buffer(point(ll),2,{units:'kilometers'});
const areaOf=g=>g?turf.area(g)/1e6:0;
function buffers(list){return merge([...list].sort((a,b)=>a.ll.lng-b.ll.lng).map(s=>s.buffer??=buffer(s.ll)))}
function shape(g,c,o){if(g)L.geoJSON(g,{style:{color:c,fillColor:c,opacity:.8,weight:1,fillOpacity:o,interactive:false},interactive:false}).addTo(analysis)}
function drawBlind(){
 if(!coverage){
  const central=merge(districts.features.filter(f=>zoneNames.slice(0,7).some(d=>f.properties.name===d[0])));
  const inside=stations.filter(s=>turf.booleanPointInPolygon(point(s.ll),central)),u=buffers(inside);
  const covered=u?turf.intersect(central,u):null,blind=covered?turf.difference(central,covered):central;
  coverage={n:inside.length,total:areaOf(central),area:areaOf(covered),covered,blind}
 }
 const {n,total,area,covered,blind}=coverage,rate=(100*area/total).toFixed(1);
 shape(covered,'#00a286',.33);shape(blind,'#fd8051',.38);
 $('analysis').innerHTML='<div class="metric"><small>中心城区 7 区 · 2 km 服务覆盖率</small><p><b class="num">'+rate+'%</b></p><div class="meter"><i style="width:'+rate+'%"></i></div></div><h2>覆盖分析</h2>'+[['区内站点',n+' 个'],['分析总面积',total.toFixed(2)+' km²'],['已覆盖面积',area.toFixed(2)+' km²'],['盲区面积',(total-area).toFixed(2)+' km²']].map(([l,v])=>'<div class="row">'+l+'<b>'+v+'</b></div>').join('')+'<p class="note">以中心城区内站点为圆心，合并 2 公里服务范围后裁剪至七区边界。橙色区域含水域，不能直接视为可建设用地。</p>'+go('sim')
}
function drawSim(){
 if(!existing)existing=buffers(stations);
 analysis.clearLayers();pins.clearLayers();map.closePopup();
 shape(existing,'#008c75',.20);
 let union=merge(sim.map(s=>s.buffer)),delta=union?turf.difference(union,existing):null;
 simArea=areaOf(delta);shape(delta,'#f18c27',.45);
 sim.forEach((s,i)=>{
  L.circle(s.ll,{radius:2000,color:'#dc701c',weight:2,fillOpacity:.08,interactive:false}).addTo(analysis);
  s.marker=L.marker(s.ll,{icon:icon(null,i+1)}).addTo(pins).bindPopup('<strong>候选点 '+(i+1)+'</strong><br>2 km 内已有 '+s.count+' 个站点')
 });
 $('analysis').innerHTML=(sim.length?'':guide('点击地图添加候选站点，比较周边竞争和新增覆盖。'))+metric(simArea.toFixed(2),'km²','合计新增覆盖面积')+'<div class="sectionHead"><h2>候选点 · '+sim.length+'</h2>'+(sim.length?'<div><button id="undo">撤销</button><button id="clearSim">清空</button></div>':'')+'</div>'+sim.map((s,i)=>'<div class="row"><button class="candidate" data-idx="'+i+'"><b>'+(i+1)+'</b><span>2 km 内已有 <strong>'+s.count+'</strong> 个站点<small>'+pointText(s.ll)+'</small></span></button><button aria-label="移除候选点 '+(i+1)+'" data-delete="'+i+'">'+ico('X')+'</button></div>').reverse().join('')+'<p class="note">按所有候选点的 2 公里服务范围计算，已扣除与现有站点及候选点之间的重复覆盖。统计不限于中心七区。</p>';
 if($('undo'))$('undo').onclick=()=>{sim.pop();drawSim()};
 if($('clearSim'))$('clearSim').onclick=()=>{sim=[];drawSim()};
 $('analysis').scrollTop=0
}
$('analysis').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.mode)switchMode(b.dataset.mode);
 if(b.dataset.idx!=null){const s=sim[+b.dataset.idx];focusAt(s.ll,13);s.marker.openPopup()}
 if(b.dataset.delete!=null){sim.splice(+b.dataset.delete,1);drawSim()}
});
map.on('click',e=>{
 if(!picking())return;
 if(document.body.classList.contains('folded'))fold(false);
 if(mode==='circle')lifeAt(e.latlng);
 else try{sim.push({ll:e.latlng,count:nearby(e.latlng).length,buffer:buffer(e.latlng)});drawSim()}catch(err){sim.pop();fail(err)}
});
$('nav').innerHTML=nav.map(([k,i,t])=>'<button data-mode="'+k+'">'+ico(i)+t+'</button>').join('');
$('nav').onclick=e=>{const b=e.target.closest('button');if(b&&b.dataset.mode!==mode)switchMode(b.dataset.mode)};
$('district').onclick=()=>{showDistrict=!showDistrict;if(showDistrict)zones.addTo(map);else map.removeLayer(zones);map.closePopup();legend();redrawNames()};
$('home').onclick=()=>{map.closePopup();home()};
$('zoomIn').onclick=()=>map.zoomIn(1);$('zoomOut').onclick=()=>map.zoomOut(1);
function fold(val){
 document.body.classList.toggle('folded',val);
 const s=val?'展开面板':'收起面板';$('fold').title=s;$('fold').setAttribute('aria-label',s);
 $('side').querySelector('.body').inert=val;
}
$('fold').onclick=()=>fold(!document.body.classList.contains('folded'));
$('help').onclick=$('dataBadge').onclick=()=>$('about').showModal();
document.querySelector('.close').onclick=()=>$('about').close();
$('about').onclick=e=>{if(e.target===$('about')&&e.clientX<$('about').getBoundingClientRect().left)$('about').close()};
$('load').onclick=()=>$('inputFile').click();
$('restore').onclick=()=>{useData(demo(),'demo');$('about').close()};
$('inputFile').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 try{if(file.size>6e6)throw Error('文件过大，请使用 6 MB 以内的 JSON。');const list=parseLocal(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));useData(list,'local');$('fileMsg').textContent='数据只在当前页面处理。';$('about').close()}catch(err){$('fileMsg').textContent=err instanceof SyntaxError?'文件格式有误，请检查 JSON。':err.message}
 e.target.value='';
};
if(!document.fullscreenEnabled){$('full').hidden=true;document.querySelector('.vline').hidden=true}
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
document.addEventListener('fullscreenchange',()=>{$('full').innerHTML=ico(document.fullscreenElement?'Minimize':'Maximize');$('full').title=document.fullscreenElement?'退出全屏':'全屏';map.invalidateSize()});
useData(demo(),'demo');
