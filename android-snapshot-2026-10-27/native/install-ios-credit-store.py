#!/usr/bin/env python3
"""Install the local StoreKit 2 plugin into the generated Capacitor iOS app only."""
from pathlib import Path
import re
root = Path(__file__).resolve().parents[1]
source = (root / "native/ios/PetaliCreditStore.swift").read_text(encoding="utf-8")
delegate = root / "ios/App/App/AppDelegate.swift"
storyboard = root / "ios/App/App/Base.lproj/Main.storyboard"
original = delegate.read_text(encoding="utf-8")
xml = storyboard.read_text(encoding="utf-8")
marker = "class PetaliCreditStorePlugin:"
if marker not in original:
    delegate.write_text(source + "\n" + original, encoding="utf-8")
if 'customClass="PetaliCreditViewController"' not in xml:
    tags = re.findall(r'<viewController\b[^>]*customClass="CAPBridgeViewController"[^>]*>', xml)
    if len(tags) != 1:
        raise SystemExit("Expected one generated Capacitor bridge view controller")
    tag = tags[0].replace('customClass="CAPBridgeViewController"', 'customClass="PetaliCreditViewController"')
    tag = re.sub(r'\s+customModule="[^"]*"', '', tag)
    tag = re.sub(r'\s+customModuleProvider="[^"]*"', '', tag)
    tag = tag[:-1] + ' customModule="App" customModuleProvider="target">'
    storyboard.write_text(xml.replace(tags[0], tag, 1), encoding="utf-8")
assert marker in delegate.read_text(encoding="utf-8")
assert 'customClass="PetaliCreditViewController"' in storyboard.read_text(encoding="utf-8")
print("PETALI StoreKit credit plugin installed in iOS target")
