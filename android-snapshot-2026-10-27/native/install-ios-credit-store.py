#!/usr/bin/env python3
"""Install the local StoreKit 2 plugin into the generated Capacitor iOS app only."""
from pathlib import Path
import xml.etree.ElementTree as ET
import json
root = Path(__file__).resolve().parents[1]
source = (root / "native/ios/PetaliCreditStore.swift").read_text(encoding="utf-8")
delegate = root / "ios/App/App/AppDelegate.swift"
storyboard = root / "ios/App/App/Base.lproj/Main.storyboard"
original = delegate.read_text(encoding="utf-8")
marker = "class PetaliCreditStorePlugin:"
if marker not in original:
    delegate.write_text(source + "\n" + original, encoding="utf-8")
tree = ET.parse(storyboard)
controllers = tree.findall(".//viewController")
existing = [v for v in controllers if v.get("customClass") == "PetaliCreditViewController"]
if not existing:
    candidates = [v for v in controllers if v.get("customClass") == "CAPBridgeViewController"]
    if len(candidates) != 1:
        raise SystemExit("Expected one generated Capacitor bridge view controller")
    view = candidates[0]
    view.set("customClass", "PetaliCreditViewController")
    view.set("customModule", "App")
    view.set("customModuleProvider", "target")
    tree.write(storyboard, encoding="utf-8", xml_declaration=True)
ET.parse(storyboard)
assert marker in delegate.read_text(encoding="utf-8")
assert 'customClass="PetaliCreditViewController"' in storyboard.read_text(encoding="utf-8")
# Register the Objective-C-visible class in Capacitor's generated native plugin list.
# This works with the standard bridge controller too, including native engine launch paths.
config = root / "ios/App/App/capacitor.config.json"
data = json.loads(config.read_text(encoding="utf-8"))
classes = data.setdefault("packageClassList", [])
if not isinstance(classes, list):
    raise SystemExit("Invalid Capacitor packageClassList")
if "PetaliCreditStorePlugin" not in classes:
    classes.append("PetaliCreditStorePlugin")
config.write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
assert "PetaliCreditStorePlugin" in json.loads(config.read_text())["packageClassList"]
print("PETALI StoreKit credit plugin installed in iOS target and registered in packageClassList")
