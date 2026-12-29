/* Wuhan map renderer · OpenStreetMap contributors (ODbL), via OpenFreeMap / OpenMapTiles. See THIRD_PARTY_NOTICES.txt. */
// Wuhan base map. Unpack the local OpenStreetMap geometry in GCJ-02.
// City paths store an initial offset from 114°E / 30°N, then 1e-5 degree deltas.
const raw=JSON.parse(fflate.strFromU8(fflate.gunzipSync(Uint8Array.from(atob(cityData),v=>v.charCodeAt(0)))));
window.cityData=null;
const refZoom=12, project=(x,y)=>L.CRS.EPSG3857.latLngToPoint(L.latLng(y,x),refZoom);
const city={},labels=[];
for(const [k,features] of Object.entries(raw)){
 if(k==='labels')continue;
 city[k]=features.map(arr=>{
  let x=0,y=0,minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const points=new Float32Array(arr.length);
  for(let i=0;i<arr.length;i+=2){
   x+=arr[i];y+=arr[i+1];const p=project(114+x/1e5,30+y/1e5);
   points[i]=p.x;points[i+1]=p.y;
   minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);
  }
  return {minX,minY,maxX,maxY,points};
 });
 delete raw[k]
}
const desktop=()=>!matchMedia('(max-width:690px)').matches;
const map=L.map('map',{attributionControl:false,zoomControl:false,zoomSnap:.25,zoomDelta:.5,wheelPxPerZoomLevel:100,minZoom:9,maxZoom:17,maxBounds:[[29.7,113.28],[31.67,115.5]],maxBoundsViscosity:.9,preferCanvas:true});
function shift(){
 const cs=getComputedStyle(document.body),closed=document.body.classList.contains('folded');
 return desktop()?L.point(closed?0:parseInt(cs.getPropertyValue('--side'))/2+10,0):L.point(0,-document.getElementById('side').getBoundingClientRect().height/2)
}
function focusAt(ll,z=map.getZoom(),animate=false){const pt=map.project(ll,z).subtract(shift());map.setView(map.unproject(pt,z),z,{animate})}
function home(){focusAt([30.578,114.303],desktop()?(innerWidth>1200?12:11.5):11)}
home();
let isHeat=false,showDistrict=true;
const CityGrid=L.GridLayer.extend({
 createTile({x,y,z}){
  const canvas=document.createElement('canvas'),dpr=Math.min(2,window.devicePixelRatio||1);
  const size=512;
  canvas.width=canvas.height=size*dpr;
  const ctx=canvas.getContext('2d'),s=2**(z-refZoom),ox=x*size/s,oy=y*size/s;
  ctx.scale(dpr,dpr);
  const night=isHeat;
  ctx.fillStyle=night?'#172839':'#edf0ec';ctx.fillRect(0,0,size,size);
  ctx.lineJoin=ctx.lineCap='round';
  const paths={};
  for(const [key,features] of Object.entries(city)){
   const path=new Path2D();paths[key]=path;
   for(const g of features){
    if(g.maxX<ox-10/s||g.maxY<oy-10/s||g.minX>ox+(size+10)/s||g.minY>oy+(size+10)/s)continue;
    const a=g.points;
    path.moveTo((a[0]-ox)*s,(a[1]-oy)*s);
    for(let k=2;k<a.length;k+=2)path.lineTo((a[k]-ox)*s,(a[k+1]-oy)*s)
   }
  }
  function line(key,color,w){
   ctx.strokeStyle=color;ctx.lineWidth=w*Math.max(.65,Math.min(2.6,s**.44));ctx.stroke(paths[key]);
  }
  function fill(key,color){ctx.fillStyle=color;ctx.fill(paths[key],'evenodd')}
  fill('campus',night?'#1d3247':'#e4e9e2');fill('green',night?'#163b40':'#cee6cf');
  line('river',night?'#254766':'#afd6ef',3);
  fill('water',night?'#234765':'#abd4ee');
  line('rail',night?'#30455a':'#d3d9d6',1.6);ctx.setLineDash([5,4]);line('rail',night?'#1f3346':'#fafbf8',.8);ctx.setLineDash([]);
  line('minor',night?'#20364b':'#fff',1.35);
  line('sub',night?'#274059':'#fefefe',2.35);
  line('main',night?'#2c4359':'#dce1dd',4.4);line('high',night?'#314c5f':'#dfddcc',5.5);
  line('main',night?'#32495f':'#fff',3.2);line('high',night?'#3d586f':'#fff9e3',4.1);
  return canvas
 }
});
const grid=new CityGrid({tileSize:512,keepBuffer:1,updateWhenIdle:true}).addTo(map);
L.control.scale({imperial:false,position:'bottomleft',maxWidth:84}).addTo(map);
const zoneNames=[['江岸区',114.31,30.624],['江汉区',114.257,30.611],['硚口区',114.206,30.587],['汉阳区',114.216,30.552],['武昌区',114.318,30.545],['青山区',114.418,30.643],['洪山区',114.383,30.495]];
districts.features.forEach(f=>{if(!zoneNames.some(v=>v[0]===f.properties.name))zoneNames.push([f.properties.name,...f.properties.centroid])});
function label(x,y,t,type,ang=0){const pt=project(x,y);labels.push({pt,t,type,ang})}
zoneNames.forEach(([t,x,y])=>label(x,y,t,'district'));
label(114.314,30.6,'长　江','river',-35);label(114.24,30.576,'汉　江','river',-10);
for(const [x,y,t,type,a] of raw.labels)label(x/100000+114,y/100000+30,t,type,a);
const ink=document.createElement('canvas');ink.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:420';map.getContainer().append(ink);
const styles={district:[9,16,'#465a5b',700,65],river:[11,15,'#407998',550,22],lake:[10,13,'#447f9d',500,18],stop:[12,11,'#687778',500,19],place:[11,12,'#586969',500,20],street:[12,11,'#81908f',400,19]};
labels.sort((a,b)=>Object.keys(styles).indexOf(a.type)-Object.keys(styles).indexOf(b.type));
let frame;
function placeNames(){
 const {x:w,y:h}=map.getSize(),d=Math.min(devicePixelRatio||1,2),z=map.getZoom(),s=2**(z-refZoom);
 ink.width=w*d;ink.height=h*d;ink.style.width=w+'px';ink.style.height=h+'px';
 const ctx=ink.getContext('2d');ctx.scale(d,d);ctx.textBaseline='middle';ctx.textAlign='center';ctx.lineJoin='round';
 const origin=map.project(map.getCenter(),z).subtract([w/2,h/2]);
 const boxes=[];
 document.querySelectorAll('.leaflet-marker-pane .bubble,.leaflet-marker-pane .pin').forEach(el=>{const b=el.getBoundingClientRect(),t=map.getContainer().getBoundingClientRect();boxes.push([b.left-t.left,b.top-t.top,b.right-t.left,b.bottom-t.top])});
 for(const {pt,t,type,ang} of labels){
  let [min,size,color,weight,pad]=styles[type];
  if(z<min||(!showDistrict&&type==='district'))continue;
  let x=pt.x*s-origin.x,y=pt.y*s-origin.y;
  if(x<-50||y<-20||x>w+50||y>h+20)continue;
  if(z<11.5&&type==='district')size=13;
  if(z>=14&&type!=='district')size+=1;
  const half=t.length*size*.52;
  const options=type==='district'?[[0,0],[0,25],[0,-25],[30,15],[-30,-15],[-36,22],[38,-22],[0,45],[0,-45]]:[[0,0]];
  for(const [dx,dy] of options){
   const X=x+dx,Y=y+dy,dist=type==='district'?3:6;
   if(boxes.some(b=>X+half+dist>b[0]&&X-half-dist<b[2]&&Y+size*.6+dist>b[1]&&Y-size*.6-dist<b[3]))continue;
   boxes.push([X-half-pad/2,Y-pad/2-size*.55,X+half+pad/2,Y+pad/2+size*.55]);
   ctx.save();ctx.translate(X,Y);ctx.rotate(ang*Math.PI/180);
   ctx.font=weight+' '+size+'px "Microsoft YaHei","Noto Sans CJK SC",sans-serif';
   ctx.lineWidth=type==='district'?4:2.6;ctx.strokeStyle=isHeat?'#172839c7':type==='river'||type==='lake'?'#c6e6f2':'#fffffff2';
   ctx.strokeText(t,0,0);ctx.fillStyle=isHeat?'#bfccd7':color;ctx.fillText(t,0,0);ctx.restore();break;
  }
 }
}
function redrawNames(){cancelAnimationFrame(frame);frame=requestAnimationFrame(placeNames)}
map.on('movestart zoomstart',()=>ink.style.visibility='hidden');
map.on('moveend zoomend resize',()=>{ink.style.visibility='';redrawNames()});
const normalZone=()=>({color:isHeat?'#95aec6':'#728894',weight:1.35,opacity:.76,dashArray:'5 5',fillColor:'#53ac96',fillOpacity:0});
const zones=L.geoJSON(districts,{style:normalZone,onEachFeature(f,l){
 l.on('mouseover',()=>{if(!picking())l.setStyle({fillOpacity:.068})});
 l.on('mouseout',()=>l.setStyle({fillOpacity:0}));
 l.on('click',e=>{if(!picking())L.popup().setLatLng(e.latlng).setContent('<strong>'+f.properties.name+'</strong>').openOn(map)})
}}).addTo(map);
