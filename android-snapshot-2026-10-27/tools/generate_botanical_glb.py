#!/usr/bin/env python3
"""Original botanical meshes with individually removable petals. No paid assets."""
import math, struct, json, random, sys
from pathlib import Path
PI=math.pi
def pad(b): return b+b'\0'*((-len(b))%4)
class GLB:
 def __init__(self):
  self.bin=bytearray();self.views=[];self.access=[];self.meshes=[];self.nodes=[];self.materials=[{'name':'Botanical surface','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':.76}}]
 def accessor(self,vals,fmt,typ,component,n,mins=None,maxs=None):
  offset=len(self.bin); raw=struct.pack('<'+fmt*len(vals),*vals);self.bin.extend(pad(raw))
  view=len(self.views);self.views.append({'buffer':0,'byteOffset':offset,'byteLength':len(raw)})
  a={'bufferView':view,'componentType':component,'count':n,'type':typ}
  if mins is not None:a.update(min=mins,max=maxs)
  self.access.append(a);return len(self.access)-1
 def surface(self,name,nu,nv,fn):
  pos=[];color=[];idx=[]
  for i in range(nu+1):
   for j in range(nv+1):
    p,c=fn(i/nu,j/nv);pos+=p;color+=c
  for i in range(nu):
   for j in range(nv):
    a=i*(nv+1)+j;b=a+nv+1;idx.extend([a,b,a+1,b,b+1,a+1])
  n=len(pos)//3
  p=self.accessor(pos,'f','VEC3',5126,n,[min(pos[k::3]) for k in range(3)],[max(pos[k::3]) for k in range(3)])
  c=self.accessor(color,'f','VEC4',5126,n)
  ix=self.accessor(idx,'H','SCALAR',5123,len(idx))
  self.meshes.append({'name':name,'primitives':[{'attributes':{'POSITION':p,'COLOR_0':c},'indices':ix,'material':0}]})
  self.nodes.append({'name':name,'mesh':len(self.meshes)-1})
 def write(self,path):
  doc={'asset':{'version':'2.0','generator':'AIVEVIA botanical geometry'},'scene':0,'scenes':[{'nodes':list(range(len(self.nodes)))}],'nodes':self.nodes,'meshes':self.meshes,'materials':self.materials,'accessors':self.access,'bufferViews':self.views,'buffers':[{'byteLength':len(self.bin)}]}
  j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*((-len(j))%4)
  path.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(j)+8+len(self.bin))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(self.bin),0x004e4942)+self.bin)
def blend(a,b,t):return [max(0,min(1,x+(y-x)*t)) for x,y in zip(a,b)]+[1]
def flower(path,kind):
 g=GLB();rng=random.Random(827)
 # The corolla faces the viewer, with the stem oriented vertically.
 def stem(u,v):
  a=v*2*PI;return [.045*math.cos(a)+.045*math.sin(PI*u),-1.42+1.75*u,.045*math.sin(a)-.16],blend([.08,.22,.07],[.28,.45,.12],.55+.45*math.cos(a))
 g.surface('STEM',36,16,stem)
 for k,(side,y,scale) in enumerate([(-1,-.60,.69),(1,-.31,.80),(-1,.03,.43),(1,.19,.38)]):
  def leaf(u,v,side=side,y=y,scale=scale):
   w=v*2-1; s=math.sin(PI*u)**.76; serr=1+.045*math.sin(24*PI*u)
   x=side*scale*(.10+u);dy=.38*scale*u+w*s*.21*scale*serr;z=-.14+.15*u+.075*(1-w*w)*s
   return [x,y+dy,z],blend([.025,.14,.035],[.15,.42,.12],.27+.58*(1-abs(w))+.12*math.sin(u*19))
  g.surface('LEAF_'+str(k),28,16,leaf)
 if kind=='middlemist':
  layers=[(10,.94,.37,.11),(11,.80,.35,.23),(10,.65,.31,.36),(9,.49,.25,.46),(7,.34,.19,.53),(5,.21,.115,.59)]
  dark=[.48,.055,.17];light=[.96,.43,.57]
 elif kind=='magnolia':
  layers=[(6,.94,.34,.18),(3,.78,.28,.40)]
  dark=[.62,.21,.39];light=[1,.94,.91]
 elif kind=='lotus':
  layers=[(9,1.02,.31,.12),(10,.83,.28,.25),(9,.64,.23,.39),(7,.44,.17,.53)]
  dark=[.56,.12,.33];light=[1,.79,.87]
 elif kind=='narcissus':
  layers=[(6,.94,.29,.12)]
  dark=[.86,.62,.045];light=[1,.97,.28]
 elif kind=='viola':
  layers=[(5,.87,.49,.14)]
  dark=[.17,.025,.32];light=[.57,.35,.88]
 else:
  layers=[(12,.87,.31,.13),(11,.68,.29,.26),(10,.50,.23,.39),(8,.34,.18,.49),(6,.20,.12,.55)]
  dark=[.38,.006,.02];light=[.95,.065,.13]
 num=0
 for layer,(count,length,width,zbase) in enumerate(layers):
  for j in range(count):
   num+=1;a=2*PI*(j+layer*.42)/count+rng.uniform(-.06,.06);phase=rng.uniform(0,2*PI)
   L=length*rng.uniform(.94,1.055);W=width*rng.uniform(.93,1.05)
   def petal(u,v,a=a,L=L,W=W,zbase=zbase,phase=phase,layer=layer):
    w=2*v-1; shape=math.sin(PI*(.02+.96*u))**.61
    if kind=='carnation':wave=.065*math.sin(24*v+phase)*u**4
    else:wave=.035*math.sin(8*v+phase)*u**3
    r=.055+L*u+(wave*L);t=W*shape*w
    if kind=='middlemist':
     shape=math.sin(PI*u/2)**.8
     r=.055+L*(u-.21*w*w*u**3)+.008*math.sin(5*v+phase)*u**2
     t=W*shape*w
    # concavity, subtly rolled edge, and asymmetric petal curvature.
    z=zbase+.22*math.sin(PI*u*.91)+.11*w*w*shape+.035*math.sin(PI*u*2+phase)*shape
    if kind in ('magnolia','lotus'):z+=.23*u*u
    if kind=='narcissus':z+=.07*u*u
    if kind=='middlemist':z=zbase+.12*math.sin(PI*u)+.11*u*u+.05*w*w*shape+.008*math.sin(PI*u*2+phase)*shape
    x=r*math.cos(a)-t*math.sin(a);y=.30+r*math.sin(a)+t*math.cos(a)
    shade=.25+.63*u+.08*math.sin(9*u+3*v+phase)-.06*abs(w)
    c=blend(dark,light,shade)
    if kind=='middlemist' and layer>=2:
     stripe=.30*math.exp(-((w-.025)/.065)**2)*math.sin(PI*u)**2
     c=blend(c[:3],[1,.90,.91],stripe)
    if kind=='viola':
     heart=math.exp(-((u-.29)/.22)**2-(w/.52)**2)
     c=blend(c[:3],[.99,.74,.12],heart)
     vein=.23*math.exp(-((w-.15*math.sin(9*u))/.04)**2)*(1-u)
     c=blend(c[:3],dark,vein)
    return [x,y,z],c
   g.surface('PETALO_'+str(num),28,22,petal)
 # Lotus seedpod and narcissus corona, separate from the removable outer petals.
 if kind=='lotus':
  def seedpod(u,v):
   a=2*PI*v;r=.12+.09*u
   return [r*math.cos(a),.30+r*math.sin(a),.56+.12*u],blend([.53,.39,.045],[.98,.83,.22],u)
  g.surface('SEEDPOD',18,36,seedpod)
 if kind=='narcissus':
  for k in range(6):
   a=k*2*PI/6
   def corona(u,v,a=a):
    t=a+v*2*PI/6;r=.16+.18*u+.025*math.sin(5*t)*u**4
    return [r*math.cos(t),.30+r*math.sin(t),.31+.48*u],blend([.91,.54,.014],[1,.81,.07],u)
   num+=1;g.surface('PETALO_'+str(num),28,22,corona)
 # Small central stamens for flowers whose centre is visible.
 if kind in ('magnolia','viola'):
  for k in range(16):
   a=2*PI*k/16
   def st(u,v,a=a):
    t=2*PI*v;rad=.014
    return [.11*math.cos(a)+rad*math.cos(t),.30+.11*math.sin(a)+rad*math.sin(t),.49+.12*u],blend([.80,.42,.07],[1,.90,.37],u)
   g.surface('CENTRO_'+str(k+1),8,10,st)
 g.write(path)
out=Path(__file__).resolve().parents[1]/'gioco/15-fiori-3d/assets'
out.mkdir(parents=True,exist_ok=True)
scheduled=[('lotus-play','lotus'),('narcissus-play','narcissus')]
original=[('middlemist-red','middlemist'),('magnolia-preview','magnolia'),('viola-nuova','viola'),('garofano-rosso-nuovo','carnation')]
for id,kind in (scheduled if '--scheduled-only' in sys.argv else original):flower(out/(id+'.glb'),kind)
