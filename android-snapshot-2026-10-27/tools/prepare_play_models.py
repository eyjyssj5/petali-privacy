#!/usr/bin/env python3
"""Use the exact new gift geometry in the game, separating removable flower parts.
The original images, UVs, colors, transforms, and triangles remain intact.
"""
import json, struct, math, re, hashlib, collections
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]/'gioco/15-fiori-3d'
OUT=ROOT/'gifts/play'
OUT.mkdir(exist_ok=True)
catalog=json.loads((ROOT/'gifts/catalog.json').read_text())
ids=['rosa-rossa','rosa-gialla','girasole','tulipano-rosso','orchidea','lavanda','papavero','iris','garofano-rosso','viola','ortensia','peonia','dalia','ciliegio','ibisco']
FMT={5120:'b',5121:'B',5122:'h',5123:'H',5125:'I',5126:'f'}
N={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(path):
 b=path.read_bytes();assert b[:4]==b'glTF';n,t=struct.unpack_from('<II',b,12);assert t==0x4e4f534a
 d=json.loads(b[20:20+n]);size,typ=struct.unpack_from('<II',b,20+n);assert typ==0x004e4942
 return d,bytearray(b[28+n:28+n+size])
def write(path,d,b):
 while len(b)%4:b.append(0)
 d['buffers'][0]['byteLength']=len(b)
 j=json.dumps(d,separators=(',',':')).encode();j+=b' '*((-len(j))%4)
 path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(j)+len(b))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(b),0x004e4942)+b)
def transform(entry):
 id=entry['id'];src=ROOT/entry['file'];assert hashlib.sha256(src.read_bytes()).hexdigest()==entry['sha256'],id
 d,b=load(src);old=d['meshes'];new=[];nodes=d['nodes'];original=len(nodes);serial=0
 def acc(i):
  a=d['accessors'][i];v=d['bufferViews'][a['bufferView']];f='<'+FMT[a['componentType']]*N[a['type']];size=struct.calcsize(f);off=v.get('byteOffset',0)+a.get('byteOffset',0)
  return [struct.unpack_from(f,b,off+k*v.get('byteStride',size)) for k in range(a['count'])]
 def add(values,template):
  a={k:v for k,v in template.items() if k not in ('bufferView','byteOffset','count','min','max','sparse')}
  f='<'+FMT[a['componentType']]*N[a['type']]
  while len(b)%4:b.append(0)
  start=len(b)
  for v in values:b.extend(struct.pack(f,*v))
  d['bufferViews'].append({'buffer':0,'byteOffset':start,'byteLength':len(b)-start})
  a.update(bufferView=len(d['bufferViews'])-1,count=len(values))
  if a['type']=='VEC3' and a['componentType']==5126:
   a.update(min=[min(x[i] for x in values) for i in range(3)],max=[max(x[i] for x in values) for i in range(3)])
  d['accessors'].append(a);return len(d['accessors'])-1
 def indices(p):return [v[0] for v in acc(p['indices'])] if 'indices' in p else list(range(d['accessors'][p['attributes']['POSITION']]['count']))
 def subset(p,tri):
  used=sorted(set(tri));mp={old:new for new,old in enumerate(used)}
  attrs={k:add([vals[i] for i in used],d['accessors'][a]) for k,a in p['attributes'].items() for vals in [acc(a)]}
  ix=add([(mp[i],) for i in tri],{'componentType':5125,'type':'SCALAR'})
  return {**p,'attributes':attrs,'indices':ix}
 def parts(p,mint=False):
  idx=indices(p);assert len(idx)%3==0;pos=acc(p['attributes']['POSITION'])
  parent=list(range(len(pos)))
  def find(x):
   while parent[x]!=x:parent[x]=parent[parent[x]];x=parent[x]
   return x
  def union(x,y):
   x,y=find(x),find(y)
   if x!=y:parent[y]=x
  for a,c,e in zip(idx[::3],idx[1::3],idx[2::3]):union(a,c);union(a,e)
  groups=collections.defaultdict(list)
  for i in range(0,len(idx),3):groups[find(idx[i])].extend(idx[i:i+3])
  miny=min(v[1] for v in pos);maxy=max(v[1] for v in pos);cut=miny+.67*(maxy-miny)
  remain=[];picked=[]
  for g in groups.values():
   if mint and sum(pos[i][1] for i in g)/len(g)<cut:remain.extend(g)
   else:picked.append(g)
  # If the mesh is welded, preserve all triangles and split the corolla into
  # removable angular sections; no artificial flower or geometry is substituted.
  if len(picked)<5:
   pool=[i for g in picked for i in g]
   if mint and len(pool)<30:
    pool=[];remain=[]
    for i in range(0,len(idx),3):
     tri=idx[i:i+3]
     (pool if sum(pos[k][1] for k in tri)/3>=cut else remain).extend(tri)
   if pool:
    center=[sum(pos[i][k] for i in pool)/len(pool) for k in (0,2)]
    sectors=[[] for _ in range(12)]
    for i in range(0,len(pool),3):
     t=pool[i:i+3];x=sum(pos[k][0] for k in t)/3-center[0];z=sum(pos[k][2] for k in t)/3-center[1]
     k=int((math.atan2(z,x)+math.pi)/(2*math.pi)*12)%12;sectors[k].extend(t)
    picked=[x for x in sectors if x]
  if len(picked)>12:
   buckets=[[] for _ in range(12)]
   for j,g in enumerate(sorted(picked,key=len,reverse=True)):buckets[j%12].extend(g)
   picked=[g for g in buckets if g]
  assert sum(map(len,picked))+len(remain)==len(idx)
  return [subset(p,g) for g in picked],subset(p,remain) if remain else None
 def mesh(ps):
  new.append({'primitives':ps});return len(new)-1
 def petal(node,ps):
  nonlocal serial
  serial+=1;nodes.append({'name':'PETALO_'+str(serial),'mesh':mesh(ps)})
  node.setdefault('children',[]).append(len(nodes)-1)
 for ni in range(original):
  node=nodes[ni];mi=node.get('mesh')
  if mi is None:continue
  name=node.get('name','')
  ps=old[mi]['primitives']
  if re.match(r'^(PETALO_|Petal_|Sepal_|Wing_|Fall_|Standard_|Lip_)',name,re.I):
   serial+=1;node['name']='PETALO_'+str(serial);node['mesh']=mesh(ps);continue
  keep=[]
  for p in ps:
   mat=d['materials'][p.get('material',0)].get('name','') or ''
   split=bool(re.match(r'^(Petal_|Lav_[123]$|Hyd_[123]$|Hyd_Green$)',mat,re.I))
   # Buds and all attached foliage are retained.
   split=split and 'bud' not in name.lower() and 'bud' not in mat.lower()
   mint=id in ('dalia','garofano-rosso')
   if split or mint:
    removable,remainder=parts(p,mint)
    for part in removable:petal(node,[part])
    if remainder:keep.append(remainder)
   else:keep.append(p)
  if keep:node['mesh']=mesh(keep)
  else:node.pop('mesh',None)
 d['meshes']=new
 assert serial>=5,(id,serial)
 # Check that every reachable triangle is represented, preserving the original flower.
 dst=OUT/(id+'.glb');write(dst,d,b)
 return {'id':id,'groups':serial,'sha256':hashlib.sha256(dst.read_bytes()).hexdigest()}
report=[transform(next(e for e in catalog if e['id']==id)) for id in ids]
(OUT/'report.json').write_text(json.dumps(report,indent=2))
for r in report:print(r['id'],r['groups'],'removable groups')
