#!/usr/bin/env python3
"""Package new static gift models, preserving independent game geometry and asset provenance."""
from pathlib import Path
import json, struct, shutil, copy, hashlib
from PIL import Image, ImageOps
from io import BytesIO
r=Path(__file__).resolve().parents[1]
stage=r.parent/'design/flower-candidates'
dest=r/'gioco/15-fiori-3d/gifts'
dest.mkdir(exist_ok=True)
generated=r/'gioco/15-fiori-3d/assets'
def read(p):
 b=p.read_bytes()
 magic,version,length,n,k=struct.unpack_from('<4sIIII',b)
 assert magic==b'glTF' and version==2 and length==len(b) and k==0x4e4f534a,p
 d=json.loads(b[20:20+n])
 size,k=struct.unpack_from('<II',b,20+n);assert k==0x004e4942
 return d,bytearray(b[28+n:28+n+size])
def write(p,d,b):
 d['buffers'][0]['byteLength']=len(b)
 j=json.dumps(d,separators=(',',':')).encode();j+=b' '*((-len(j))%4);b+=b'\0'*((-len(b))%4)
 p.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(j)+8+len(b))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(b),0x004e4942)+b)
def change_petals(src,dst,hue,mat_filter=None,all_tex=False):
 d,b=read(src)
 ids=set()
 for m in d.get('materials',[]):
  p=m.get('pbrMetallicRoughness',{})
  if mat_filter is not None and not mat_filter(m.get('name','')):continue
  t=p.get('baseColorTexture')
  if t:ids.add(d['textures'][t['index']]['source'])
 for i in ids:
  im=d['images'][i];v=d['bufferViews'][im['bufferView']];off=v.get('byteOffset',0)
  img=Image.open(BytesIO(bytes(b[off:off+v['byteLength']]))).convert('RGBA')
  hsv=img.convert('RGB').convert('HSV'); hh,ss,vv=hsv.split()
  # Recolour red/magenta floral pigments only, retaining the natural leaf greens.
  vals=list(zip(hh.getdata(),ss.getdata(),vv.getdata()))
  out=[(hue,s,max(60,value)) if s>48 and (not all_tex or h<32 or h>165) else (h,s,value) for h,s,value in vals]
  hsv.putdata(out);rgb=hsv.convert('RGB');rgb.putalpha(img.getchannel('A'))
  stream=BytesIO();rgb.save(stream,format='PNG',optimize=True);raw=stream.getvalue()
  b+=b'\0'*((-len(b))%4);off=len(b);b.extend(raw)
  im['bufferView']=len(d['bufferViews']);im['mimeType']='image/png'
  d['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(raw)})
 write(dst,d,b)
def only_tulip(src,dst):
 d,b=read(src)
 # Single tulip branch, not three different coloured tulips.
 root=d['scenes'][d.get('scene',0)]['nodes'][0]
 child=d['nodes'][root]['children'][0]
 d['nodes'][root]['children']=[child]
 write(dst,d,b)
 change_petals(dst,dst,0,lambda n:n.startswith('Petal_Tulip'))
src={
'rosa-rossa':('vinish-rose.glb','rose'),
'girasole':('vinish-sunflower.glb','petals'),
'orchidea':('vinish-orchid.glb','petals'),
'lavanda':('vinish-lavender.glb','petals'),
'papavero':('vinish-poppies.glb','petals'),
'iris':('vinish-iris.glb','petals'),
'ortensia':('vinish-hydrangea.glb','petals'),
'peonia':('vinish-peony.glb','petals'),
'dalia':('mint-dalia.glb','petals'),
'ciliegio':('vinish-cherry-blossom.glb','petals'),
'ibisco':('vinish-hibiscus.glb','petals'),
'fiore-di-loto':('mint-loto-bianco.glb','petals'),
'narciso':('mint-narciso.glb','petals'),
'bouquet-misto':('vinish-flower-bouquet.glb','petals')}
catalog=[]
def add(id,method='petals',license='Original',source='AIVEVIA',notes=''):
 p=dest/(id+'.glb')
 d,_=read(p)
 assert not d.get('extensionsRequired') and d.get('meshes') and d.get('nodes'),p
 catalog.append({'id':id,'file':'gifts/'+p.name,'metodo':method,'license':license,'source':source,'notes':notes,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()})
for id,(filename,method) in src.items():
 shutil.copyfile(stage/filename,dest/(id+'.glb'))
 by=filename.startswith('vinish-')
 add(id,method,'CC-BY-4.0' if by else 'CC0-1.0','https://vinish.dev/free-3d-models/flowers' if by else 'https://mint.gg/free-3d-models', 'vinish.dev' if by else 'Mint')
change_petals(stage/'vinish-rose.glb',dest/'rosa-gialla.glb',38,lambda n:'Petal_Rose' in n)
add('rosa-gialla','rose','CC-BY-4.0','https://vinish.dev/free-3d-models/flowers','vinish.dev; recoloured yellow')
only_tulip(stage/'vinish-tulips.glb',dest/'tulipano-rosso.glb')
add('tulipano-rosso','petals','CC-BY-4.0','https://vinish.dev/free-3d-models/flowers','vinish.dev; single red tulip selected and recoloured')
change_petals(stage/'mint-garofano-rosa.glb',dest/'garofano-rosso.glb',0,all_tex=True)
add('garofano-rosso','petals','CC0-1.0','https://mint.gg/free-3d-models/pink-carnation-flower','Red petal recolour')
for id,filename in [('viola','viola-nuova'),('magnolia','magnolia-preview'),('middlemist-red','middlemist-red')]:
 shutil.copyfile(generated/(filename+'.glb'),dest/(id+'.glb'));add(id)
# The bouquet variations use the original wrapped bouquet geometry with unique colourways.
for id,hue in [('bouquet-romantico',0),('bouquet-compleanno',35),('bouquet-eleganza',20)]:
 change_petals(stage/'vinish-flower-bouquet.glb',dest/(id+'.glb'),hue,lambda n:n.startswith('Petal_Rose'))
 add(id,'petals','CC-BY-4.0','https://vinish.dev/free-3d-models/flowers','vinish.dev; floral colourway modified')
expected={'rosa-rossa','rosa-gialla','girasole','tulipano-rosso','orchidea','lavanda','papavero','iris','garofano-rosso','viola','ortensia','peonia','dalia','ciliegio','ibisco','magnolia','fiore-di-loto','narciso','middlemist-red','bouquet-romantico','bouquet-compleanno','bouquet-eleganza','bouquet-misto'}
assert {x['id'] for x in catalog}==expected
(dest/'catalog.json').write_text(json.dumps(catalog,indent=2))
(dest/'CREDITS.txt').write_text('PETALI 3D gifts\nFlower models by vinish.dev (https://vinish.dev/free-3d-models/flowers), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); some recoloured and isolated by AIVEVIA. Mint models CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/). Magnolia, Viola and Middlemist’s Red are original botanical interpretations by AIVEVIA. See catalog.json for per-model provenance.\n')
print('PASS: packaged 15 renewed gifts, 3 previews, legendary and 4 bouquets')
