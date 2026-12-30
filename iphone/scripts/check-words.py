# Every sentence on the screen has its Cantonese, and no translation is left over.
import re, sys
from pathlib import Path
app = Path(__file__).resolve().parents[1] / 'App'
src = {f: f.read_text() for f in app.rglob('*.swift') if f.name != 'Cantonese.swift'}
S = r'"((?:[^"\\]|\\.)*)"'
found = set()
for f, t in src.items():
    for m in re.finditer(r'\b(?:Say|word|Btn|Label3|AltStoreButton)\((?:title: )?' + S, t): found.add(m.group(1))
    for m in re.finditer(r'(?:\bhint|\blabel|\btitle|\bsub|\btext|\bfault =|MenuRow\(icon: "\w+", title|localizedReason):? ' + S, t): found.add(m.group(1))
    for m in re.finditer(r'\? ' + S + r' : ' + S, t): found.update(m.groups())
    for m in re.finditer(r'\? ' + S + r' : nil', t): found.add(m.group(1))
    for m in re.finditer(r'\bline\("\w+", ' + S, t): found.add(m.group(1))
    if f.name in ('SettingsScreens.swift',):
        for m in re.finditer(r'case \.\w+: ' + S, t): found.add(m.group(1))
        for m in re.finditer(r'\(\.?\w*\.?(?:phone|light|dark), ' + S, t): found.add(m.group(1))
    if f.name == 'Parts.swift':
        for m in re.finditer(r'\(' + S + r', "[^"]*"\)', t): found.add(m.group(1))
        for m in re.finditer(r'^\s*private static let bits.*$', t, re.M): found.update(re.findall(r'\("([^"]+)", ', m.group(0)))
    if 'fact(' in t:
        for m in re.finditer(r'fact\(' + S + ', ' + S, t): found.update(m.groups())
SKIP = {'', '🐤', 'English', '廣東話', '廣東話 + English', '_fill', 'image', 'file', 'home', 'dns', 'check', 'up', 'chev', 'lock', 'shieldlock', 'TRUE', 'page', '/', 'link', 'iPhone', 'find', 'HF Control', 'mobile', 'Google Sans Code', 'Google Sans Flex'}
found = {x for x in found if x not in SKIP and not x.startswith('#') and '\\(' not in x and re.search('[A-Za-z]{2}', x)}
if len(sys.argv) > 1: print('\n'.join(sorted(found))); sys.exit()
known = dict(re.findall(r'^    ' + S + ': ' + S + ',$', (app / 'UI/Cantonese.swift').read_text(), re.M))
missing = sorted(found - set(known)); odd = sorted(k for k, v in known.items() if k.count('%@') != v.count('%@'))
left = sorted(k for k in known if not any(f'"{k}"' in t for t in src.values()))
for name, l in (('without Cantonese', missing), ('with another number of blanks', odd), ('not used', left)):
    if l: print(f'{len(l)} {name}:', *l, sep='\n  ')
print(f'{len(found)} sentences, {len(known)} in Cantonese'); sys.exit(bool(missing or odd or left))
