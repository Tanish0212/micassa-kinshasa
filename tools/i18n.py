# lang/fr.json is the source of truth. This copies the French text into index.html (for SEO and
# no-JS visitors) and fails if a key is missing in any language.   python -I tools/i18n.py
import json, re, sys

langs = {l: json.load(open(f"lang/{l}.json", encoding="utf-8")) for l in ("fr", "en", "ln")}
html = open("index.html", encoding="utf-8").read()
fr = langs["fr"]
used = set()


def text(m):
    key = m.group(3)
    used.add(key)
    return m.group(1) + fr[key] + m.group(4)


# <tag ... data-i18n="key" ...>content</tag>   (content never contains the same tag)
html = re.sub(r'(<(\w+)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>).*?(</\2>)', text, html, flags=re.S)


def attrs(m):
    tag = m.group(0)
    for pair in m.group(1).split(","):
        name, key = pair.split("=")
        used.add(key)
        val = fr[key].replace('"', "&quot;")
        if re.search(rf'\s{name}="[^"]*"', tag):
            tag = re.sub(rf'(\s{name}=")[^"]*(")', lambda x: x.group(1) + val + x.group(2), tag)
        else:
            tag = tag.replace(" data-i18n-attr=", f' {name}="{val}" data-i18n-attr=', 1)
    return tag


html = re.sub(r'<[^>]*\bdata-i18n-attr="([^"]+)"[^>]*>', attrs, html)
open("index.html", "w", encoding="utf-8", newline="\n").write(html)

# keys used from JS
js = open("js/main.js", encoding="utf-8").read()
used |= set(re.findall(r"""\bt\(['"]([\w.-]+)['"]""", js)) | set(re.findall(r'data-wa="([\w.]+)"', html))

bad = 0
for l, d in langs.items():
    for k in sorted(used - d.keys()):
        print(f"MISSING {l}: {k}"); bad += 1
for k in sorted(fr.keys() - used - {"_note"}):
    if not k.startswith(("alt.", "slot.", "book.night", "wa.", "room.prev", "room.next")):
        print(f"unused: {k}")
for l in ("en", "ln"):
    for k in sorted(langs[l].keys() - fr.keys() - {"_note"}):
        print(f"EXTRA {l}: {k}"); bad += 1
print("i18n OK" if not bad else f"{bad} problem(s)")
sys.exit(1 if bad else 0)
