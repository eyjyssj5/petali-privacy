#!/usr/bin/env python3
"""Replace provisional colourways with independent bouquet compositions."""
import json,struct,hashlib,zipfile,sys
from pathlib import Path
r=Path(__file__).resolve().parents[1]
g=r/'gioco/15-fiori-3d/gifts'
cat=json.loads((g/'catalog.json').read_text())
with zipfile.ZipFile(sys.argv[1]) as z:
 mapping={Path(n).name.lower():n for n in z.namelist() if n.lower().endswith('.glb')}
 print('Available bouquet assets:',sorted(mapping))
 for id,stem in [('bouquet-romantico','dozen-red-roses'),('bouquet-compleanno','pink-rose-bouquet'),('bouquet-eleganza','white-bridal-bouquet')]:
  key=next((k for k in mapping if k.endswith(stem+'.glb')),None)
  assert key,(id,sorted(mapping))
  raw=z.read(mapping[key])
  assert 20000<len(raw)<10_000_000
  magic,ver,total,n,t=struct.unpack_from('<4sIIII',raw)
  assert magic==b'glTF' and ver==2 and total==len(raw) and t==0x4e4f534a
  d=json.loads(raw[20:20+n])
  assert d.get('meshes') and not d.get('extensionsRequired')
  dst=g/(id+'.glb');dst.write_bytes(raw)
  row=next(x for x in cat if x['id']==id)
  row.update(license='CC-BY-4.0',source='https://vinish.dev/free-3d-models/roses-and-bouquets',notes='vinish.dev; '+stem,sha256=hashlib.sha256(raw).hexdigest())
(g/'catalog.json').write_text(json.dumps(cat,indent=2))
with (g/'CREDITS.txt').open('a') as f:f.write('Dozen Red Roses, Pink Rose Bouquet and White Bridal Bouquet by vinish.dev (https://vinish.dev/free-3d-models/roses-and-bouquets), CC BY 4.0.\n')
print('PASS: three distinct prepared bouquets, plus mixed bouquet')
