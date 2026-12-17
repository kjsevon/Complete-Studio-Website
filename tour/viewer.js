// The small cutaway and full walkthrough use the same unlit GLB renderer.
async function loadStudioModel(c, preview = false) {
 const gl = c.getContext('webgl2',{alpha:true, antialias:true});
 if(!gl) throw Error('WebGL 2 is unavailable');
 const res = await fetch(preview ? 'tour/orbit.bin' : 'tour/studio.glb');
 if(!res.ok) throw Error('Could not load studio model');
 // orbit.bin is a gzipped, simplified GLB with the roof and close walls removed.
 const data = preview
   ? await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
   : await res.arrayBuffer();
 const size=new DataView(data).getUint32(12,true), model=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,size)));
 function view(i){let v=model.bufferViews[i];return new Uint8Array(data,28+size+v.byteOffset,v.byteLength)}
 const prog=gl.createProgram();
 function shader(k,text){let sh=gl.createShader(k);gl.shaderSource(sh,'#version 300 es\n'+text);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));gl.attachShader(prog,sh)}
 shader(gl.VERTEX_SHADER,`layout(location=0) in vec3 p;layout(location=1) in vec2 uv;layout(location=2) in vec4 col;
 uniform bool mapView;uniform vec2 shift;uniform vec3 eye,forward,right,up;uniform vec2 lens;out vec2 coords;out vec3 light;
 void main(){vec3 rel=p-eye;float z=dot(rel,forward);
 vec2 screen=vec2(dot(rel,right),dot(rel,up))*lens;
 gl_Position=mapView ? vec4(screen+shift,z/65.,1.) : vec4(screen,1.0008*z-.060024,z);
 coords=uv;light=col.rgb;}`);
 shader(gl.FRAGMENT_SHADER,`precision highp float;in vec2 coords;in vec3 light;uniform sampler2D tex;uniform bool mapped;out vec4 color;
 void main(){vec3 s=light;vec3 rgb=mix(s*12.92,1.055*pow(s,vec3(1./2.4))-.055,step(vec3(.0031308),s));color=vec4(mapped?texture(tex,coords).rgb:rgb,1.);}`);
 gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog);
 const u=Object.fromEntries(['eye','forward','right','up','lens','mapped','mapView','shift'].map(n=>[n,gl.getUniformLocation(prog,n)]));
 const ext=gl.getExtension('EXT_texture_filter_anisotropic');
 const tex=await Promise.all(model.images.map(async im=>{
  let pic=await createImageBitmap(new Blob([view(im.bufferView)],{type:im.mimeType}));
  let t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,pic);pic.close();
  for(let a of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,a,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
  if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));return t
 }));
 const draws=model.meshes.map(m=>{
  const p=m.primitives[0],vao=gl.createVertexArray();gl.bindVertexArray(vao);
  function bind(i,loc){let a=model.accessors[i],kind=loc<0?gl.ELEMENT_ARRAY_BUFFER:gl.ARRAY_BUFFER;
   gl.bindBuffer(kind,gl.createBuffer());gl.bufferData(kind,view(a.bufferView),gl.STATIC_DRAW);
   if(loc>=0){gl.vertexAttribPointer(loc,+a.type[3],a.componentType,!!a.normalized,0,0);gl.enableVertexAttribArray(loc)}return a}
  bind(p.attributes.POSITION,0);let texture=model.materials[p.material].pbrMetallicRoughness.baseColorTexture;
  if(texture)bind(p.attributes.TEXCOORD_0,1);else bind(p.attributes.COLOR_0,2);
  return {name:m.name,vao,t:texture&&tex[texture.index],a:bind(p.indices,-1)}
 });
 gl.enable(gl.DEPTH_TEST);gl.clearColor(.7,.81,.91,1);
 // Floor coordinates are metres. Exclude the ceiling, overhead rig and close walls in overview.
 const cutaway = new Set(['overhead','ceiling','rigging','trusses','rib','supports','facade','wall','hall','rose','artE','tag']);
 function orient(overview,sn,cs,sp,cp) {
  gl.uniform1i(u.mapView,overview);
  gl.uniform3f(u.forward,-sn*cp,sp,-cs*cp);
  gl.uniform3f(u.right,cs,0,-sn);
  gl.uniform3f(u.up,sn*sp,cp,cs*sp);
 }
 function draw(overview) {
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  for(const {name,vao,t,a} of draws){
   if(overview&&!preview&&cutaway.has(name))continue;
   gl.bindVertexArray(vao);gl.uniform1i(u.mapped,!!t);
   gl.bindTexture(gl.TEXTURE_2D,t||tex[0]);gl.drawElements(gl.TRIANGLES,a.count,a.componentType,0)
  }
 }
 return {gl,u,orient,draw};
}

// Street end of the recessed front door, in floor metres. Both maps use
// the same point, projected at ground level with their respective cameras.
function projectEntrance(entry, eyeX, eyeY, height, sn, cs, sp, cp, scale, cx, cy, bounds) {
 const x=-5.26-eyeX, y=-eyeY;
 const left=cx+(x*cs+y*sn)*scale;
 const top=cy-((x*sn-y*cs)*sp-height*cp)*scale;
 if(bounds){
  const {w,h}=bounds;
  const clearance=h<=540&&w>h?98:w<=760||h<=600?146:158;
  entry.hidden=left<16||left>w-16||top<80||top>h-clearance||
    (left>w-105&&Math.abs(top+20-h/2)<106);
  if(entry.hidden)return;
 }
 entry.style.setProperty('--entry-x',left+'px');
 entry.style.top=top+'px';
}

// Match the still image's orthographic camera, then move the camera and
// reproject room coordinates together so that the buttons stay on the floor.
async function createStudioPreview(canvas, pins, entry) {
 const {gl,u,orient,draw} = await loadStudioModel(canvas, true);
 const points = [[-5.7,8.8],[-7.85,16],[-5.85,28.45]];
 gl.clearColor(0,0,0,0);
 return function render(turn,tilt) {
  const width = Math.round(Math.min(1750, canvas.clientWidth * Math.min(devicePixelRatio, 2)));
  if (!width) return;
  if (canvas.width !== width || canvas.height !== Math.round(width*.6)) {
   canvas.width = width;
   canvas.height = Math.round(width*.6);
   gl.viewport(0,0,width,canvas.height);
  }
  const yaw = 1.206 + turn, pitch = -.807 - turn*.34 + tilt;
  const sn=Math.sin(yaw), cs=Math.cos(yaw), sp=Math.sin(pitch), cp=Math.cos(pitch);
  // Give the far corner more room at steeper angles.
  const extra = Math.max(0,-turn);
  const height = 1.7 + 4*extra, span = 42.6 + 15*extra;
  orient(true,sn,cs,sp,cp);
  gl.uniform3f(u.eye,-5.5,height,-18.18);
  gl.uniform2f(u.lens,2/span,2/(span*.6));
  draw(true);
  const w=canvas.clientWidth;
  projectEntrance(entry,-5.5,18.18,height,sn,cs,sp,cp,w/span,w/2,w*.3);
  pins.forEach((pin,i) => {
   const x=points[i][0]+5.5, y=points[i][1]-18.18;
   pin.style.left = (50 + 100*(x*cs+y*sn)/span) + '%';
   pin.style.top = (50 - 100*((sn*x-cs*y)*sp+(.35-height)*cp)/(span*.6)) + '%';
  });
 };
}

async function createTour(tour) {
 const $ = selector => tour.querySelector(selector);
 const c = $('canvas'), pad = $('#pad');
 const {gl,u,orient,draw} = await loadStudioModel(c);
 const stops=[[-3.03,1.62,.21,-.052],[-1.52,11.95,.12,-.06],[-3.88,16.35,1.62,.088],[-1.16,19.35,.57,.034],[-7.35,22.85,-.58,.055]];

 const pins = [...tour.querySelectorAll('#pins button')];
 const entry = $('#pins .entry-sign');
 const rooms = [...tour.querySelectorAll('#stops button')];
 const modes = [...tour.querySelectorAll('[data-view]')];
 const anchors = [[-4,6],[-7,16],[-5,27.5]];
 const keys = new Set(), pointers = new Map();
 let saved,x,y,yaw,pitch,overview,stop=0,zoom=1,sx=0,sy=0,raf=0,last=0,stick,joy=[0,0];
 const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
 const small=()=>c.clientWidth<700 || matchMedia('(pointer: coarse)').matches;
 function schedule(){ if(!raf && tour.open)raf=requestAnimationFrame(frame) }
 function resize(){
  const r=Math.min(devicePixelRatio,1.75,2200/Math.max(c.clientWidth,c.clientHeight));
  c.width=Math.round(c.clientWidth*r);c.height=Math.round(c.clientHeight*r);
  gl.viewport(0,0,c.width,c.height); schedule();
 }
 function releasePad(){stick=null;joy=[0,0];pad.firstElementChild.style.transform='none'}
 function release(){keys.clear();pointers.clear();releasePad()}
 function hint(){
  $('#hint').textContent=overview ?
    (small()?'Drag to rotate · Pinch to zoom · Tap a room':'Drag to rotate · Scroll to zoom · Shift + drag to pan · Select a room to walk') :
    (small()?'Slide the joystick to walk · Drag to look':'WASD or arrows to walk · Drag to look · Scroll to zoom');
 }
 function mark(i){rooms.forEach((btn,j)=>btn.setAttribute('aria-pressed',i===j))}
 function show(where,resume=false){
  if(resume && overview===false && where==='overview') saved=[x,y,yaw,pitch,zoom];
  if(!resume) saved=null;
  release();resize();overview=where==='overview';zoom=1;sx=sy=0;
  if(overview){
   const portrait=c.clientHeight>c.clientWidth;
   yaw=portrait?.22:1.23; pitch=portrait?-1.12:-.88;
  }else{
   stop=Number(where); [x,y,yaw,pitch]=stops[stop];
   if(resume && saved)[x,y,yaw,pitch,zoom]=saved;
  }
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches && c.animate){
   c.animate([{opacity:.66,transform:'scale(.975)'},{opacity:1,transform:'scale(1)'}],{duration:285,easing:'ease-out'})
  }
  tour.dataset.mode=overview?'overview':'walk';
  modes.forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===tour.dataset.mode));
  mark(overview?-1:(y<13.36?0:y<18.5?(x< -3.25?2:1):y<22.4?3:4));hint();setZoom(1);c.focus({preventScroll:true});
 }
 function setZoom(factor,px=0,py=0){
  const prev=zoom;zoom=clamp(zoom*factor,overview?1:.72,overview?6:3.2);
  if(overview){
   sx=px-(px-sx)*zoom/prev;sy=py-(py-sy)*zoom/prev;
   limitPan();
  }
  $('#zoom-in').disabled=zoom>=(overview?6:3.2);
  $('#zoom-out').disabled=zoom<=(overview?1:.72);
  schedule()
 }
 function limitPan(){
  const limit=zoom-1;sx=clamp(sx,-limit,limit);sy=clamp(sy,-limit,limit)
 }
 function pan(dx,dy){sx+=2*dx/c.clientWidth;sy-=2*dy/c.clientHeight;limitPan();schedule()}
 function allowed(a,b){
  if(a>-.24||b<.26||b>36.18)return false;
  if(b<13.36){
   if(a< -8.76||b<6.94&&a< -7.46||b<3.39&&a< -5.65||b<1.38&&a< -4.47)return false;
   if(Math.abs(b-6.53)<.3&&[-.5,-4.45,-7.64].some(q=>Math.abs(a-q)<.31))return false;
   if(b>13.13&&a< -3.02)return false
  }else if(b<18.49){
   if(a< -10.56||b<13.7&&a< -3.02)return false;
   if(a< -3.03&&a> -3.56&&(b<16.44||b>17.03))return false;
   if(a>=-3.24&&a< -1.99&&Math.abs(b-(17.3-(a+3.24)*.205))<.21)return false;
   if(b>18.15&&(a> -3.56||a< -4.25))return false
  }else{
   if(a< -9.46||a>-.38||b<18.84&&(a> -3.56||a< -4.25))return false;
   if(a< -8.67&&b<25.21||a< -7.42&&b<20.12||Math.hypot(a+7.41,b-34.93)<.52||Math.hypot(a+.81,b-33.68)<.55)return false
  }return true
 }
 function frame(t){
  raf=0;
  if(!tour.open)return;
  const dt=Math.min(.05,(t-last)*.001);last=t;
  const k=(...names)=>+names.some(n=>keys.has(n));
  const dx=joy[0]+k('d','arrowright')-k('a','arrowleft');
  const dy=joy[1]+k('w','arrowup')-k('s','arrowdown');
  if(overview&&(dx||dy)){
   yaw+=dx*dt;pitch=clamp(pitch-dy*dt,-1.55,-.36);schedule()
  }
  const sn=Math.sin(yaw),cs=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
  if(!overview&&(dx||dy)){
   const step=dt*(keys.has('shift')?3.6:1.95)/Math.max(1,Math.hypot(dx,dy));
   const X=x+step*(dx*cs-dy*sn),Y=y+step*(dx*sn+dy*cs);
   if(allowed(X,y))x=X;if(allowed(x,Y))y=Y;
   mark(y<13.36?0:y<18.5?(x< -3.25?2:1):y<22.4?3:4);schedule()
  }
  const w=c.clientWidth,h=c.clientHeight,aspect=w/h;
  orient(overview,sn,cs,sp,cp);
  if(overview){
   // Fit the rotated bounds into the clear space between the view controls.
   const wide=12.4*Math.abs(cs)+37.4*Math.abs(sn);
   const tall=(37.4*Math.abs(cs)+12.4*Math.abs(sn))*Math.abs(sp)+6*cp;
   // Leave space for the entrance arrow above the walking controls in portrait.
   const entrySpace=h>w?42:0;
   const scale=zoom*Math.min((w-(w<500?60:125))/wide,(h-(h<520?112:192)-entrySpace)/tall);
   const W=2*scale/w,H=2*scale/h,top=sy+.025+entrySpace/h;
   gl.clearColor(0,0,0,0);gl.uniform3f(u.eye,-5.65,1.65,-18.2);
   gl.uniform2f(u.lens,W,H);gl.uniform2f(u.shift,sx,top);
   projectEntrance(entry,-5.65,18.2,1.65,sn,cs,sp,cp,scale,(1+sx)*w/2,(1-top)*h/2,{w,h});
   let lastPin;
   pins.forEach((btn,i)=>{
    const X=anchors[i][0]+5.65,Y=anchors[i][1]-18.2;
    const left=(1+sx+(X*cs+Y*sn)*W)*w/2;
    const yPos=(1-top-((sn*X-cs*Y)*sp-1.35*cp)*H)*h/2-34;
    btn.hidden=left<38||left>w-38||yPos<85||yPos>h-100||
      (left>w-105&&Math.abs(yPos-h/2)<100)||
      (lastPin&&Math.abs(left-lastPin[0])<82&&Math.abs(yPos-lastPin[1])<50);
    btn.style.left=left+'px';btn.style.top=yPos+'px';
    if(!btn.hidden)lastPin=[left,yPos]
   });
  }else{
   $('#direction').setAttribute('transform','translate('+y+' '+(12+x)+') rotate('+(-yaw*180/Math.PI)+')');
   const focal=zoom/Math.tan(aspect<1?.699:.505);
   gl.clearColor(.7,.81,.91,1);gl.uniform3f(u.eye,x,1.625,-y);
   gl.uniform2f(u.lens,focal/aspect,focal);
  }
  draw(overview);
 }
 $('#locator').onclick=()=>show('overview',true);
 modes.forEach(btn=>btn.onclick=()=>{
  if(btn.dataset.view!==tour.dataset.mode)show(btn.dataset.view==='overview'?'overview':stop,true)
 });
 for(const b of [...pins,...rooms])b.onclick=()=>show(b.dataset.stop);
 $('#zoom-in').onclick=()=>setZoom(1.3);
 $('#zoom-out').onclick=()=>setZoom(1/1.3);
 $('#reset-view').onclick=()=>show(overview?'overview':stop);
 tour.addEventListener('keydown',e=>{
  if(e.metaKey||e.altKey||e.ctrlKey)return;
  const k=e.key.toLowerCase();
  if(['w','a','s','d','arrowleft','arrowright','arrowup','arrowdown','shift'].includes(k)){
   e.preventDefault();keys.add(k);schedule()
  }else if(k==='+'||k==='=')setZoom(1.2);
  else if(k==='-')setZoom(1/1.2);
  else if(k==='r')show(overview?'overview':stop)
 });
 tour.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
 window.addEventListener('blur',release);
 tour.querySelector('[data-plan]').addEventListener('click',release);
 tour.addEventListener('close',release);
 window.addEventListener('resize',()=>{if(tour.open){resize();hint()}});
 c.onwheel=e=>{
  e.preventDefault();
  setZoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?15:1)*.002,-.35,.35)),2*e.clientX/c.clientWidth-1,1-2*e.clientY/c.clientHeight)
 };
 c.onpointerdown=e=>{
  c.focus();pointers.set(e.pointerId,[e.clientX,e.clientY]);c.setPointerCapture(e.pointerId)
 };
 c.onlostpointercapture=e=>pointers.delete(e.pointerId);
 c.onpointermove=e=>{
  const before=pointers.get(e.pointerId);
  if(!before)return;
  const X=e.clientX,Y=e.clientY,dx=X-before[0],dy=Y-before[1];
  pointers.set(e.pointerId,[X,Y]);
  if(pointers.size>1){
   const [ox,oy]=[...pointers].find(([id])=>id!==e.pointerId)[1];
   const a=Math.hypot(before[0]-ox,before[1]-oy),b=Math.hypot(X-ox,Y-oy);
   if(a>2&&b>2)setZoom(b/a,(ox+X)/c.clientWidth-1,1-(oy+Y)/c.clientHeight);
   if(overview)pan(dx/2,dy/2);
  }else if(overview&&e.shiftKey)pan(dx,dy);
  else{
   const k=(overview?3.3:1.5/zoom)/Math.max(290,Math.min(c.clientWidth,c.clientHeight));
   yaw+=dx*k;pitch=clamp(pitch+dy*k,overview?-1.55:-1.48,overview?-.36:1.48);schedule()
  }
 };
 pad.onpointerdown=e=>{stick=e.pointerId;pad.setPointerCapture(stick);pad.onpointermove(e)};
 pad.onpointermove=e=>{
  if(e.pointerId!==stick)return;
  const box=pad.getBoundingClientRect(),a=e.clientX-box.left-box.width/2,d=e.clientY-box.top-box.height/2;
  const r=box.width*.31,z=Math.max(r,Math.hypot(a,d));
  joy=[a/z,-d/z];pad.firstElementChild.style.transform='translate('+r*joy[0]+'px,'+(-r*joy[1])+'px)';schedule()
 };
 pad.onlostpointercapture=releasePad;
 c.addEventListener('webglcontextlost',e=>e.preventDefault());
 c.addEventListener('webglcontextrestored',()=>location.reload());
 return show
}
