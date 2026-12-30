# Writes the colours, shapes, icons and fonts of the app from the same sources as the desktop app.
#   python3 iphone/scripts/make-resources.py PATH_TO_MATERIAL_SYMBOLS/rounded
# Needs fonttools and brotli for the fonts. The results are committed, so a build needs none of this.
import json, re, shutil, sys, os
from pathlib import Path
root = Path(__file__).resolve().parents[2]
app = root / 'iphone/App'
sym = Path(sys.argv[1])
ICONS = dict(back='arrow_back', next='arrow_forward', chev='keyboard_arrow_down', more='more_vert', check='check', close='close', search='search', sliders='tune',
  link='link', paste='content_paste', devices='devices', dns='dns', wifi='wifi', nowifi='wifi_off', lan='lan', copy='content_copy', shieldlock='shield_lock', bad='gpp_bad',
  linkoff='link_off', settings='settings', retry='refresh', plus='add', bell='notifications', bellon='notifications_active', radar='radar', lock='lock', face='familiar_face_and_zone',
  clock='schedule', eyeoff='visibility_off', palette='palette', sun='light_mode', dark='dark_mode', phone='mobile', translate='translate', hour='hourglass_top', renew='autorenew',
  store='deployed_code', trash='delete', rocket='rocket_launch', openin='open_in_new', share='ios_share', file='draft', image='image', down='download', safari='explore',
  home='home', person='person', edit='edit', stop='stop_circle', up='keyboard_arrow_up')
cat = app / 'Assets.xcassets'
for d in cat.glob('i_*.imageset'): shutil.rmtree(d)
for key, name in ICONS.items():
    for suffix, src in (('', f'{name}.svg'), ('_fill', f'{name}-fill.svg')):
        f = sym / src
        if not f.exists(): sys.exit(f'missing {src}')
        d = cat / f'i_{key}{suffix}.imageset'; d.mkdir(parents=True)
        svg = f.read_text(); path = re.search(r' d="([^"]+)"', svg).group(1)
        (d / 'i.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 -960 960 960"><path d="{path}"/></svg>\n')
        (d / 'Contents.json').write_text(json.dumps({'images': [{'filename': 'i.svg', 'idiom': 'universal'}], 'info': {'author': 'xcode', 'version': 1}, 'properties': {'preserves-vector-representation': True, 'template-rendering-intent': 'template'}}) + '\n')
css = (root / 'design/material.css').read_text()
def block(sel):
    m = re.search(re.escape(sel) + r'\{(--bg:[^}]*)\}', css); return dict(re.findall(r'--(\w+):(#[0-9a-f]{6})\b', m.group(1)))
ROLES = dict(bg='surface', on='onSurface', on2='onVariant', ln='outlineVariant', ln2='outline', p='primary', onp='onPrimary', pc='primaryContainer', onpc='onPrimaryContainer', sc='secondaryContainer',
  onsc='onSecondaryContainer', t='tertiary', tc='tertiaryContainer', ontc='onTertiaryContainer', e='error', ec='errorContainer', onec='onErrorContainer', g='good', s1='low', s2='container', s3='high', s4='highest', o2='sheet', o3='menu')
out = ['// Made by scripts/make-resources.py from design/material.css and design/icons.json. Do not edit by hand.', 'import SwiftUI', '', 'struct Palette: Equatable {', '    let ' + ', '.join(ROLES.values()) + ': Color', '}', '', 'extension Palette {', '    static func of(_ seed: Seed, dark: Bool) -> Palette {', '        switch (seed, dark) {']
for seed, cls in (('blue', ''), ('marigold', '.marigold'), ('jade', '.jade'), ('coral', '.coral')):
    for dark in (True, False):
        v = block('.app' + ('' if dark else '.light') + cls)
        out.append(f'        case (.{seed}, {str(dark).lower()}): return Palette(' + ', '.join(f'{r}: Color(hex: 0x{v[k][1:]})' for k, r in ROLES.items()) + ')')
out += ['        }', '    }', '}', '', 'enum Blob: String {', '    case ' + ', '.join(k for k in ('cookie', 'clover', 'sunny', 'puffy', 'burst', 'gem')), '', '    /// Points of the outline in a square of 100.', '    var points: [CGPoint] {', '        switch self {']
shapes = json.loads((root / 'design/icons.json').read_text())['shapes']
for k in ('cookie', 'clover', 'sunny', 'puffy', 'burst', 'gem'):
    n = re.findall(r'-?\d+(?:\.\d+)?', shapes[k]); assert re.fullmatch(r'M[\d. L-]+[zZ]?', shapes[k]), k
    out.append(f'        case .{k}: return Blob.pairs([{", ".join(n)}])')
out += ['        }', '    }', '', '    private static func pairs(_ v: [Double]) -> [CGPoint] { stride(from: 0, to: v.count - 1, by: 2).map { CGPoint(x: v[$0], y: v[$0 + 1]) } }', '}', '']
(app / 'UI/Palette.swift').write_text('\n'.join(out))
from fontTools.ttLib import TTFont
for name in ('flex', 'code'):
    f = TTFont(root / f'site/fonts/google-sans-{name}.woff2'); f.flavor = None; f.save(app / f'Resources/google-sans-{name}.ttf')
    shutil.copy(root / f'site/fonts/LICENSE-google-sans-{name}.txt', app / 'Resources')
    print(name, [str(n) for n in f['name'].names if n.nameID in (1, 4, 6, 16)][:6], [a.axisTag for a in f['fvar'].axes] if 'fvar' in f else 'static', len(f.getGlyphOrder()))
