/* Petali gift renderer. Uses the identical packaged GLB models and WebGL shaders as the 3D game.
 * The offscreen scene is destroyed after each export, and never modifies the game or purchases. */
(function(w){
'use strict';
let catalogPromise;
const catalog=()=>catalogPromise||(catalogPromise=fetch('15-fiori-3d/gifts/catalog.json').then(r=>{if(!r.ok)throw Error('Missing 3D catalog');return r.json()}).catch(e=>{catalogPromise=null;throw e}));
async function open(id,{size=420}={}){size=Math.max(128,Math.min(1024,Number(size)||420));
 let gl,prog,loc,current=null,model=null,center=[0,0,0],radius=1,yaw=-.26,pitch=.12,zoom=1,bloom=1,lost=false,closed=false;
 const canvas=document.createElement('canvas');
 canvas.setAttribute('aria-hidden','true');
 canvas.style.cssText='position:fixed;left:-10000px;top:0;width:'+size+'px;height:'+size+'px;pointer-events:none';
 document.body.append(canvas);
 const I=()=>new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
function mul(a,b){const r=new Float32Array(16);for(let c=0;c<4;c++)for(let n=0;n<4;n++)for(let k=0;k<4;k++)r[c*4+n]+=a[k*4+n]*b[c*4+k];return r;}
function tr(v){const m=I();m[12]=v[0]||0;m[13]=v[1]||0;m[14]=v[2]||0;return m;}
function sc(v){const m=I();m[0]=v[0];m[5]=v[1];m[10]=v[2];return m;}
function qt(q){const [x,y,z,w]=q;const m=I(),xx=x*x, yy=y*y, zz=z*z,xy=x*y,xz=x*z,yz=y*z,wx=w*x,wy=w*y,wz=w*z;
m[0]=1-2*(yy+zz);m[1]=2*(xy+wz);m[2]=2*(xz-wy);m[4]=2*(xy-wz);m[5]=1-2*(xx+zz);m[6]=2*(yz+wx);m[8]=2*(xz+wy);m[9]=2*(yz-wx);m[10]=1-2*(xx+yy);return m;}
function nodeMatrix(n){if(n.matrix)return Float32Array.from(n.matrix);return mul(mul(tr(n.translation||[0,0,0]),qt(n.rotation||[0,0,0,1])),sc(n.scale||[1,1,1]));}
function vtransform(m,p){const x=p[0],y=p[1],z=p[2];return[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];}
function perspective(fov,ratio,near,far){let f=1/Math.tan(fov/2),a=new Float32Array(16);a[0]=f/ratio;a[5]=f;a[10]=(far+near)/(near-far);a[11]=-1;a[14]=2*far*near/(near-far);return a;}
function lookAt(eye,at){const up=[0,1,0],sub=(a,b)=>a.map((x,i)=>x-b[i]),norm=v=>{const d=Math.hypot(...v)||1;return v.map(x=>x/d)},cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const z=norm(sub(eye,at)),x=norm(cross(up,z)),y=cross(z,x);const m=I();m[0]=x[0];m[1]=y[0];m[2]=z[0];m[4]=x[1];m[5]=y[1];m[6]=z[1];m[8]=x[2];m[9]=y[2];m[10]=z[2];m[12]=-(x[0]*eye[0]+x[1]*eye[1]+x[2]*eye[2]);m[13]=-(y[0]*eye[0]+y[1]*eye[1]+y[2]*eye[2]);m[14]=-(z[0]*eye[0]+z[1]*eye[1]+z[2]*eye[2]);return m;}
function err(msg){throw Error(msg);}
function glShader(type,code){const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
function init(){gl=canvas.getContext('webgl2',{antialias:true,alpha:true,depth:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});if(!gl)throw Error('WebGL2 non disponibile su questo dispositivo');
const vs=`#version 300 es
precision highp float;layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec2 aUV;layout(location=3)in vec4 aColor;uniform mat4 uMVP;uniform mat4 uModel;out vec3 vN;out vec2 vUV;out vec4 vColor;void main(){gl_Position=uMVP*vec4(aP,1.);vN=mat3(uModel)*aN;vUV=aUV;vColor=aColor;}`;
const fs=`#version 300 es
precision highp float;in vec3 vN;in vec2 vUV;in vec4 vColor;uniform vec4 uTint;uniform sampler2D uTex;uniform bool uTextured;uniform mat3 uUVmat;uniform float uCutoff;out vec4 c;void main(){vec4 t=uTextured?texture(uTex,(uUVmat*vec3(vUV,1.)).xy):vec4(1.);vec4 base=t*vColor*uTint;if(base.a<uCutoff)discard;vec3 n=normalize(vN);float front=max(dot(n,normalize(vec3(.37,.62,.7))),0.);float back=max(dot(n,normalize(vec3(-.6,.4,-.2))),0.);float intensity=.54+.39*front+.18*back;vec3 rgb=base.rgb*intensity;c=vec4(pow(max(rgb,vec3(0.)),vec3(.85)),base.a);}`;
prog=gl.createProgram();gl.attachShader(prog,glShader(gl.VERTEX_SHADER,vs));gl.attachShader(prog,glShader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));gl.useProgram(prog);
loc={mvp:gl.getUniformLocation(prog,'uMVP'),model:gl.getUniformLocation(prog,'uModel'),tint:gl.getUniformLocation(prog,'uTint'),tex:gl.getUniformLocation(prog,'uTex'),textured:gl.getUniformLocation(prog,'uTextured'),uvmat:gl.getUniformLocation(prog,'uUVmat'),cutoff:gl.getUniformLocation(prog,'uCutoff')};gl.uniform1i(loc.tex,0);
gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true});
}
function componentInfo(type){return{5120:[Int8Array,1],5121:[Uint8Array,1],5122:[Int16Array,2],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]}[type];}
function normalizeComp(v,type){return type===5121?v/255:type===5123?v/65535:type===5120?Math.max(-1,v/127):type===5122?Math.max(-1,v/32767):v;}
function dataAccessor(doc,bin,id){const a=doc.accessors[id],bv=doc.bufferViews[a.bufferView];const [Ctor,bytes]=componentInfo(a.componentType);const comps={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type];if(!comps||a.sparse)throw Error('Accessor GLB non supportato');const stride=bv.byteStride||comps*bytes;const start=(bv.byteOffset||0)+(a.byteOffset||0);const dv=new DataView(bin,start,bv.byteLength-(a.byteOffset||0));const raw=new Float32Array(a.count*comps);const rd=(i)=>a.componentType===5126?dv.getFloat32(i,true):a.componentType===5125?dv.getUint32(i,true):a.componentType===5123?dv.getUint16(i,true):a.componentType===5122?dv.getInt16(i,true):a.componentType===5121?dv.getUint8(i):dv.getInt8(i);
for(let n=0;n<a.count;n++)for(let k=0;k<comps;k++){const x=rd(n*stride+k*bytes);raw[n*comps+k]=a.normalized?normalizeComp(x,a.componentType):x;}return{data:raw,comps,count:a.count,type:a.componentType};}
function vecNormals(pos,ids){const n=new Float32Array(pos.length);for(let i=0;i<ids.length;i+=3){const ia=ids[i]*3,ib=ids[i+1]*3,ic=ids[i+2]*3;const ax=pos[ib]-pos[ia],ay=pos[ib+1]-pos[ia+1],az=pos[ib+2]-pos[ia+2],bx=pos[ic]-pos[ia],by=pos[ic+1]-pos[ia+1],bz=pos[ic+2]-pos[ia+2],x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;for(const j of[ia,ib,ic]){n[j]+=x;n[j+1]+=y;n[j+2]+=z;}}for(let i=0;i<n.length;i+=3){const len=Math.hypot(n[i],n[i+1],n[i+2])||1;n[i]/=len;n[i+1]/=len;n[i+2]/=len;}return n;}
function attr(slot,data,comps){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);gl.enableVertexAttribArray(slot);gl.vertexAttribPointer(slot,comps,gl.FLOAT,false,0,0);return b;}
function matTextureParams(texture){const s=texture||{};return s;}
function parseGLB(buffer){const dv=new DataView(buffer);if(dv.getUint32(0,true)!==0x46546c67||dv.getUint32(4,true)!==2)throw Error('Modello 3D non valido');let off=12,doc=null,bin=null;while(off<buffer.byteLength){const n=dv.getUint32(off,true),type=dv.getUint32(off+4,true);if(type===0x4e4f534a)doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,off+8,n)));if(type===0x004e4942)bin=buffer.slice(off+8,off+8+n);off+=8+n;}if(!doc||!bin)throw Error('Dati 3D incompleti');return{doc,bin};}
async function loadMaterials(doc,bin){const texs=[];for(const entry of doc.textures||[]){const im=doc.images?.[entry.source];if(!im){texs.push(null);continue;}let image;if(im.bufferView!==undefined){const b=doc.bufferViews[im.bufferView];const blob=new Blob([bin.slice(b.byteOffset||0,(b.byteOffset||0)+b.byteLength)],{type:im.mimeType||'image/png'});image=await createImageBitmap(blob);}else{texs.push(null);continue;}
const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.generateMipmap(gl.TEXTURE_2D);image.close?.();texs.push(tex);}
return texs;}
async function createModel(ab,item){const {doc,bin}=parseGLB(ab),textures=await loadMaterials(doc,bin);const accessorCache=new Map();function acc(i){if(!accessorCache.has(i))accessorCache.set(i,dataAccessor(doc,bin,i));return accessorCache.get(i);}
const meshes=[];for(const mesh of doc.meshes||[]){let prim=[];for(const p of mesh.primitives||[]){if(p.mode!==undefined&&p.mode!==4)continue;const pos=acc(p.attributes.POSITION),n=pos.count,idx=p.indices!==undefined?Array.from(acc(p.indices).data):Array.from({length:n},(_,i)=>i);const nor=p.attributes.NORMAL!==undefined?acc(p.attributes.NORMAL).data:vecNormals(pos.data,idx),uv=p.attributes.TEXCOORD_0!==undefined?acc(p.attributes.TEXCOORD_0).data:new Float32Array(n*2),orig=p.attributes.COLOR_0!==undefined?acc(p.attributes.COLOR_0):null;const cols=new Float32Array(n*4);for(let i=0;i<n;i++){cols.set(orig?(orig.comps===4?orig.data.slice(i*4,i*4+4):[orig.data[i*3],orig.data[i*3+1],orig.data[i*3+2],1]):[1,1,1,1],i*4);}const vao=gl.createVertexArray();gl.bindVertexArray(vao);attr(0,pos.data,3);attr(1,nor,3);attr(2,uv,2);attr(3,cols,4);const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(idx),gl.STATIC_DRAW);gl.bindVertexArray(null);
const mat=doc.materials?.[p.material]||{},pbr=mat.pbrMetallicRoughness||{},base=pbr.baseColorFactor||[1,1,1,1],tinfo=pbr.baseColorTexture,transform=tinfo?.extensions?.KHR_texture_transform||{};const scale=transform.scale||[1,1],angle=transform.rotation||0,ofs=transform.offset||[0,0];const cosa=Math.cos(angle),sina=Math.sin(angle);const uvm=new Float32Array([cosa*scale[0],sina*scale[0],0,-sina*scale[1],cosa*scale[1],0,ofs[0],ofs[1],1]);const bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};for(let i=0;i<n;i++)for(let k=0;k<3;k++){const v=pos.data[i*3+k];bounds.min[k]=Math.min(bounds.min[k],v);bounds.max[k]=Math.max(bounds.max[k],v);}prim.push({vao,count:idx.length,base,texture:tinfo?textures[tinfo.index]:null,cutoff:mat.alphaMode==='MASK'?(mat.alphaCutoff??.5):.005,uvm,bounds});}meshes.push(prim);}
const nodes=(doc.nodes||[]).map((n,i)=>({id:i,name:n.name||'',mesh:n.mesh,children:n.children||[],local:nodeMatrix(n),world:I()}));const refs=new Set(nodes.flatMap(n=>n.children));const roots=doc.scenes?.[doc.scene??0]?.nodes||nodes.filter(n=>!refs.has(n.id)).map(n=>n.id);const drawable=[];let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];function walk(idx,parent){const o=nodes[idx];if(!o)return;o.world=mul(parent,o.local);if(o.mesh!==undefined){for(const p of meshes[o.mesh]||[]){drawable.push({node:o,prim:p});for(let xi=0;xi<2;xi++)for(let yi=0;yi<2;yi++)for(let zi=0;zi<2;zi++){const pos=[xi?p.bounds.max[0]:p.bounds.min[0],yi?p.bounds.max[1]:p.bounds.min[1],zi?p.bounds.max[2]:p.bounds.min[2]],pt=vtransform(o.world,pos);for(let k=0;k<3;k++){min[k]=Math.min(min[k],pt[k]);max[k]=Math.max(max[k],pt[k]);}}}}for(const child of o.children)walk(child,o.world);}for(const ix of roots)walk(ix,I());if(!drawable.length)throw Error('Modello senza superfici visualizzabili');
// A single real tulip GLB: no synthetic cloning or floating copies.
const groups=[];const labelMap=new Map();function addGroup(name,ids){if(!ids.length)return;groups.push({name,ids,visible:true});}for(const o of [...new Map(drawable.map(d=>[d.node.id,d.node])).values()]){const name=o.name;let mark=false;if(item.metodo==='rose')mark=/Rose layer \d+ curved petal \d+/i.test(name);else if(item.metodo==='sunflower')mark=/sunflower finite ray floret \d+$/i.test(name);else if(item.metodo==='tulip')mark=/tulip tulip (inner|outer) tepal \d+$/i.test(name);else if(item.metodo==='orchid')mark=/Orchid flower \d+ (Broad petal|Sepal)/i.test(name);else if(item.metodo==='hydrangea'){const m=/Hydrangea Floret (\d+) (centre|enlarged sepal \d+)/i.exec(name);if(m){if(!labelMap.has(m[1]))labelMap.set(m[1],[]);labelMap.get(m[1]).push(o.id);}}else if(item.metodo==='lavender')mark=/^PETALO_\d+$/i.test(name);else mark=/^PETALO_\d+$/i.test(name);if(mark)addGroup(name,[o.id]);}
for(const [name,ids]of labelMap)addGroup(name,ids);
if(groups.length<6)console.warn('Pochi petali individuali per',item.id,groups.length);
const mid=min.map((x,k)=>(x+max[k])/2),diag=Math.hypot(...min.map((v,k)=>max[k]-v));return{doc,nodes,drawables:drawable,groups,mid,radius:Math.max(.01,diag*.52),textures};}
// Only floral surfaces move. The original stems, leaves, textures and open pose stay intact.
function boundsFor(drawables){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const d of drawables)for(let x=0;x<2;x++)for(let y=0;y<2;y++)for(let z=0;z<2;z++){
  const p=d.prim.bounds,q=vtransform(d.node.world,[x?p.max[0]:p.min[0],y?p.max[1]:p.min[1],z?p.max[2]:p.min[2]]);
  for(let k=0;k<3;k++){min[k]=Math.min(min[k],q[k]);max[k]=Math.max(max[k],q[k]);}
 }
 return {min,max,mid:min.map((v,k)=>(v+max[k])/2)};
}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=a=>{const n=Math.hypot(...a);return n>1e-8?a.map(x=>x/n):null},cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function bloomParts(m,item){
 const byNode=new Map();
 for(const d of m.drawables){if(!byNode.has(d.node.id))byNode.set(d.node.id,[]);byNode.get(d.node.id).push(d)}
 const entries=[...byNode.values()].map(ds=>({node:ds[0].node,b:boundsFor(ds)}));
 const pattern={rose:/Rose layer \d+ curved petal \d+/i,tulip:/tulip tulip (inner|outer) tepal \d+$/i,sunflower:/sunflower finite ray floret \d+$/i,orchid:/Orchid flower \d+ (Broad petal|Sepal)/i,hydrangea:/Hydrangea Floret \d+ enlarged sepal \d+/i,lavender:/^PETALO_\d+$/i,petals:/^PETALO_\d+$/i}[item.metodo];
 const petals=entries.filter(e=>pattern?.test(e.node.name));
 const cores=entries.filter(e=>/^CENTRO_\\d+$|(?:Hydrangea Floret \\d+ centre)|(?:Orchid flower \\d+ (?:centre|center|column))|(?:sunflower.*(?:disc|center|centre))/i.test(e.node.name));
 if(!petals.length)return new Map();
 const shared=petals.reduce((a,e)=>a.map((x,k)=>x+e.b.mid[k]/petals.length),[0,0,0]);
 const worldAxis=['rose','tulip','sunflower'].includes(item.metodo)?[0,1,0]:[0,0,1];
 const meanHeight=Math.min(...petals.map(e=>dot(e.b.min,worldAxis)));
 const parts=new Map();
 for(const e of petals){
  const n=e.node.name,b=e.b,cluster=n.match(/(?:Orchid flower|Hydrangea Floret) (\\d+)/i);
  const local=cluster?petals.filter(x=>x.node.name.match(/(?:Orchid flower|Hydrangea Floret) (\\d+)/i)?.[1]===cluster[1]):petals;
  let center=cluster?local.reduce((a,x)=>a.map((v,k)=>v+x.b.mid[k]/local.length),[0,0,0]):shared;
  let core=cores.filter(x=>!cluster||x.node.name.match(/(?:Orchid flower|Hydrangea Floret) (\\d+)/i)?.[1]===cluster[1]).sort((a,c)=>Math.hypot(...sub(a.b.mid,b.mid))-Math.hypot(...sub(c.b.mid,b.mid)))[0];
  if(core)center=core.b.mid;
  const axial=dot(sub(b.mid,center),worldAxis);
  let radial=norm(sub(sub(b.mid,center),worldAxis.map(x=>x*axial)));
  if(!radial)radial=[1,0,0];
  const tangent=norm(cross(radial,worldAxis));
  if(!tangent)continue;
  const extent=b.max.map((x,k)=>(x-b.min[k])/2),half=extent.reduce((v,x,k)=>v+x*Math.abs(radial[k]),0);
  const inward=Math.min(half,Math.hypot(...sub(b.mid,center))*.85);
  const anchor=b.mid.map((x,k)=>x-radial[k]*inward);
  const lower=dot(b.min,worldAxis);
  for(let k=0;k<3;k++)anchor[k]+=worldAxis[k]*(lower-dot(anchor,worldAxis));
  if(item.metodo==='rose'||item.metodo==='tulip')for(let k=0;k<3;k++)anchor[k]+=worldAxis[k]*(meanHeight-lower);
  const angle=item.metodo==='rose'?.67:item.metodo==='tulip'?.75:item.metodo==='sunflower'?.85:item.metodo==='lavender'?.38:.88;
  const layer=Number(n.match(/layer (\\d+)/i)?.[1]||1);
  parts.set(e.node.id,{anchor,tangent,angle,delay:item.metodo==='rose'?Math.min(.24,(layer-1)*.025):0});
 }
 return parts;
}
function bloomMatrix(part,progress){
 if(!part||progress>=1)return I();
 const t=Math.max(0,Math.min(1,(progress-part.delay)/(1-part.delay))),eased=t*t*(3-2*t);
 const angle=part.angle*(1-eased),h=angle/2,q=[...part.tangent.map(v=>v*Math.sin(h)),Math.cos(h)];
 return mul(mul(tr(part.anchor),qt(q)),tr(part.anchor.map(x=>-x)));
}
function isHiddenNode(n){return model?.groups.some(g=>!g.visible&&g.ids.includes(n.id));}
function draw(){if(!gl)return;const w=canvas.clientWidth,h=canvas.clientHeight;if(w<=0||h<=0)return;const dpr=1,ww=Math.round(w*dpr),hh=Math.round(h*dpr);if(canvas.width!==ww||canvas.height!==hh){canvas.width=ww;canvas.height=hh;gl.viewport(0,0,ww,hh);}gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);if(!model)return;const dist=radius*(current?.metodo==='rose'?2.35:current?.metodo==='tulip'?2.65:current?.metodo==='sunflower'?2.65:current?.metodo==='hydrangea'?2.7:2.85)*zoom,elev=Math.max(-1.43,Math.min(1.43,pitch)),eye=[center[0]+Math.sin(yaw)*Math.cos(elev)*dist,center[1]+Math.sin(elev)*dist,center[2]+Math.cos(yaw)*Math.cos(elev)*dist],vp=mul(perspective(Math.PI/4,w/h,Math.max(radius*.001,.0001),Math.max(radius*100,dist+radius*5)),lookAt(eye,center));gl.useProgram(prog);
for(const d of model.drawables){if(isHiddenNode(d.node))continue;const p=d.prim,fac=p.base.slice();const world=bloom>=1?d.node.world:mul(bloomMatrix(model.bloomParts.get(d.node.id),bloom),d.node.world);gl.uniformMatrix4fv(loc.mvp,false,mul(vp,world));gl.uniformMatrix4fv(loc.model,false,world);gl.uniform4fv(loc.tint,fac);gl.uniform1i(loc.textured,p.texture?1:0);gl.uniformMatrix3fv(loc.uvmat,false,p.uvm);gl.uniform1f(loc.cutoff,p.cutoff);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,p.texture);gl.bindVertexArray(p.vao);gl.drawElements(gl.TRIANGLES,p.count,gl.UNSIGNED_INT,0);}
gl.bindVertexArray(null);}

 function close(){if(closed)return;closed=true;try{gl?.getExtension('WEBGL_lose_context')?.loseContext()}catch(_){}canvas.remove();model=null;gl=null}
 try{
 const key=id==='tulipano'?'tulipano-rosso':id==='garofano'?'garofano-rosso':id;
 current=(await catalog()).find(x=>x.id===key);
 if(!current||typeof current.file!=='string'||!/^models\/|^modelli\/|^\.\//.test(current.file)){if(!current||typeof current.file!=='string'||current.file.includes('..')||current.file.includes(':'))throw Error('Missing 3D flower')}
 init();const response=await fetch('15-fiori-3d/'+current.file);if(!response.ok)throw Error('Missing 3D model');model=await createModel(await response.arrayBuffer(),current);center=model.mid;radius=model.radius;model.bloomParts=bloomParts(model,current);
 return Object.freeze({frame(phase=1){if(closed||lost)throw Error('Renderer unavailable');bloom=Math.max(0,Math.min(1,phase));const opening=model.bloomParts.size>0;if(!opening){yaw=-.60+.34*bloom;zoom=1.12-.12*bloom;bloom=1;}else{yaw=-.26;zoom=1;}pitch=.12;draw();return canvas},close});
 }catch(e){close();throw e}
}
w.PetaliGiftRenderer=Object.freeze({open});
})(window);
