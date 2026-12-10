#!/usr/bin/env python3
"""Minimaler Compiler: AndroidManifest.xml (Text) -> Android Binary XML (ohne aapt2)."""
import struct
import sys
import xml.etree.ElementTree as ET

ANDROID_NS = "http://schemas.android.com/apk/res/android"

# name -> (resource id, kind)
ATTRS = {
    "theme": (0x01010000, "ref"),
    "label": (0x01010001, "str"),
    "icon": (0x01010002, "ref"),
    "name": (0x01010003, "str"),
    "permission": (0x01010006, "str"),
    "exported": (0x01010010, "bool"),
    "screenOrientation": (0x0101001E, "orient"),
    "configChanges": (0x0101001F, "config"),
    "value": (0x01010024, "str"),
    "versionCode": (0x0101021B, "int"),
    "versionName": (0x0101021C, "str"),
    "minSdkVersion": (0x0101020C, "int"),
    "targetSdkVersion": (0x01010270, "int"),
    "required": (0x0101028E, "bool"),
    "foregroundServiceType": (0x01010599, "fgs"),
    "usesCleartextTraffic": (0x010104EC, "bool"),
}
REFS = {
    "@android:drawable/ic_menu_my_calendar": 17301574,
    "@android:style/Theme.DeviceDefault.Light.NoActionBar": 16974124,
    "@android:drawable/ic_menu_camera": 17301559,
    "@android:style/Theme.DeviceDefault.NoActionBar.Fullscreen": 16974122,
}
CONFIG = {"keyboardHidden": 0x20, "orientation": 0x80, "screenSize": 0x400}
FGS = {"specialUse": 0x40000000}
ORIENT = {"portrait": 1, "landscape": 0, "unspecified": -1}

T_REF, T_STR, T_DEC, T_HEX, T_BOOL = 0x01, 0x03, 0x10, 0x11, 0x12


def main(src, dst):
    tree = ET.parse(src)
    root = tree.getroot()
    package = root.get("package")

    # Strings sammeln: zuerst Attributnamen mit Ressourcen-ID (sortiert nach ID), dann der Rest
    used_res = set()
    for el in root.iter():
        for k in el.attrib:
            if k.startswith("{%s}" % ANDROID_NS):
                n = k.split("}")[1]
                if n not in ATTRS:
                    raise SystemExit("Unbekanntes Attribut: " + n)
                used_res.add(n)
    res_names = sorted(used_res, key=lambda n: ATTRS[n][0])
    strings = list(res_names)
    index = {s: i for i, s in enumerate(strings)}

    def s(x):
        if x not in index:
            index[x] = len(strings)
            strings.append(x)
        return index[x]

    s("android")
    s(ANDROID_NS)

    def fix_class(v):
        if v.startswith("."):
            return package + v
        if "." not in v:
            return package + "." + v
        return v

    chunks = []
    chunks.append(struct.pack("<HHIIIII", 0x0100, 16, 24, 1, 0xFFFFFFFF, s("android"), s(ANDROID_NS)))

    line = [1]

    def emit(el):
        line[0] += 1
        tag = el.tag
        attrs = []
        for k, v in el.attrib.items():
            if k.startswith("{"):
                n = k.split("}")[1]
                rid, kind = ATTRS[n]
                ns = s(ANDROID_NS)
                name = index[n]
                if kind == "str":
                    if n == "name" and tag in ("activity", "service", "receiver", "provider", "application"):
                        v = fix_class(v)
                    raw = s(v)
                    t, d = T_STR, raw
                elif kind == "ref":
                    raw, t, d = 0xFFFFFFFF, T_REF, REFS[v]
                elif kind == "bool":
                    raw, t, d = 0xFFFFFFFF, T_BOOL, 0xFFFFFFFF if v == "true" else 0
                elif kind == "int":
                    raw, t, d = 0xFFFFFFFF, T_DEC, int(v)
                elif kind == "orient":
                    raw, t, d = 0xFFFFFFFF, T_DEC, ORIENT[v] & 0xFFFFFFFF
                elif kind == "config":
                    f = 0
                    for p in v.split("|"):
                        f |= CONFIG[p]
                    raw, t, d = 0xFFFFFFFF, T_HEX, f
                elif kind == "fgs":
                    f = 0
                    for p in v.split("|"):
                        f |= FGS[p]
                    raw, t, d = 0xFFFFFFFF, T_HEX, f
                attrs.append((rid, ns, name, raw, t, d))
            else:
                raw = s(v)
                attrs.append((0xFFFFFFFF + 1, 0xFFFFFFFF, s(k), raw, T_STR, raw))
        attrs.sort(key=lambda a: a[0])
        body = struct.pack("<IIHHHHHH", 0xFFFFFFFF, s(tag), 20, 20, len(attrs), 0, 0, 0)
        for _, ns, name, raw, t, d in attrs:
            body += struct.pack("<IIIHBBI", ns, name, raw, 8, 0, t, d)
        chunks.append(struct.pack("<HHIII", 0x0102, 16, 16 + len(body), line[0], 0xFFFFFFFF) + body)
        for child in el:
            emit(child)
        line[0] += 1
        chunks.append(struct.pack("<HHIIIII", 0x0103, 16, 24, line[0], 0xFFFFFFFF, 0xFFFFFFFF, s(tag)))

    emit(root)
    chunks.append(struct.pack("<HHIIIII", 0x0101, 16, 24, line[0] + 1, 0xFFFFFFFF, s("android"), s(ANDROID_NS)))

    # String-Pool (UTF-16, wie es aapt für Manifeste macht)
    data = b""
    offsets = []
    for st in strings:
        offsets.append(len(data))
        enc = st.encode("utf-16-le")
        n = len(st)
        if n > 0x7FFF:
            raise SystemExit("String zu lang")
        data += struct.pack("<H", n) + enc + b"\x00\x00"
    while len(data) % 4:
        data += b"\x00"
    header_size = 28
    strings_start = header_size + 4 * len(strings)
    pool_size = strings_start + len(data)
    pool = struct.pack("<HHIIIIII", 0x0001, header_size, pool_size, len(strings), 0, 0, strings_start, 0)
    pool += b"".join(struct.pack("<I", o) for o in offsets) + data

    resmap = struct.pack("<HHI", 0x0180, 8, 8 + 4 * len(res_names)) + b"".join(
        struct.pack("<I", ATTRS[n][0]) for n in res_names)

    body = pool + resmap + b"".join(chunks)
    out = struct.pack("<HHI", 0x0003, 8, 8 + len(body)) + body
    with open(dst, "wb") as f:
        f.write(out)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
