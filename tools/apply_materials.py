#!/usr/bin/env python3
"""Collega le mappe PBR ai materiali di main.tscn (da eseguire una sola volta)."""
import re
from pathlib import Path
root = Path(__file__).resolve().parent.parent
scene = root / "main.tscn"
s = scene.read_text()
assert "mat_paint" not in s, "gia' applicato"

paths = dict((i, n) for n, i in re.findall(r'path="res://assets/gen/(\w+)\.png" id="(\w+)"', s))
new = {}
def ref(file):
    ident = "mat_" + file.split(".")[0]
    new[ident] = file
    return f'ExtResource("{ident}")'

# le texture opache passano a jpg
for ident, name in paths.items():
    if (root / f"assets/gen/{name}.jpg").exists():
        s = re.sub(rf'\[ext_resource type="Texture2D"[^\]]*path="res://assets/gen/{name}\.png" id="{ident}"\]',
                   f'[ext_resource type="Texture2D" path="res://assets/gen/{name}.jpg" id="{ident}"]', s)

def material(m):
    head, body = m.group(1), m.group(2).rstrip("\n")
    lines = [l for l in body.split("\n") if l]
    props = dict(l.split(" = ", 1) for l in lines)
    if props.get("shading_mode") == "0":
        return m.group(0)
    tex = re.match(r'ExtResource\("(\w+)"\)', props.get("albedo_texture", ""))
    if tex:
        name = paths[tex.group(1)]
    elif "transparency" in props:
        return m.group(0)
    else:
        name = "paint"
        props["albedo_texture"] = ref("paint.jpg")
        c = [float(v) for v in re.findall(r"[\d.]+", props.get("albedo_color", "Color(1, 1, 1, 1)")[6:])]
        props["albedo_color"] = "Color(%.3f, %.3f, %.3f, %g)" % (c[0] * 1.1, c[1] * 1.1, c[2] * 1.1, c[3])
        props.update(uv1_scale="Vector3(0.5, 0.5, 0.5)", uv1_triplanar="true", uv1_world_triplanar="true")
    props["texture_filter"] = "5"   # mipmap + anisotropico
    if (root / f"assets/gen/{name}_n.png").exists():
        props.update(normal_enabled="true", normal_texture=ref(f"{name}_n.png"),
                     roughness="1.0", roughness_texture=ref(f"{name}_r.jpg"), roughness_texture_channel="0")
    return head + "\n" + "".join(f"{k} = {v}\n" for k, v in props.items()) + "\n"

s = re.sub(r'(\[sub_resource type="StandardMaterial3D"[^\]]*\])\n(.*?\n)(?:\n|(?=\[))', material, s, flags=re.S)
ext = "".join(f'[ext_resource type="Texture2D" path="res://assets/gen/{f}" id="{i}"]\n' for i, f in new.items())
s = s.replace("[sub_resource", ext + "\n[sub_resource", 1)

# resa: tonemap ACES, luce indiretta a schermo, occlusione piu' marcata
s = s.replace("tonemap_mode = 2\nssao_enabled = true\n",
              "tonemap_mode = 3\ntonemap_exposure = 1.1\nssao_enabled = true\nssao_radius = 1.2\nssao_intensity = 2.5\nssil_enabled = true\n")
scene.write_text(s)

proj = root / "project.godot"
p = proj.read_text().rstrip("\n")
p += """
textures/default_filters/anisotropic_filtering_level=4
anti_aliasing/quality/msaa_3d=1
anti_aliasing/quality/use_debanding=true
lights_and_shadows/directional_shadow/soft_shadow_filter_quality=3
lights_and_shadows/positional_shadow/soft_shadow_filter_quality=3
"""
proj.write_text(p)

# import: compressione VRAM e mipmap
for f in sorted((root / "assets/gen").iterdir()):
    if f.suffix not in (".png", ".jpg"):
        continue
    imp = Path(str(f) + ".import")
    normal = f.stem.endswith("_n")
    if imp.exists():
        t = imp.read_text()
        t = re.sub(r"compress/mode=\d", "compress/mode=2", t)
        t = re.sub(r"mipmaps/generate=\w+", "mipmaps/generate=true", t)
        if normal:
            t = re.sub(r"compress/normal_map=\d", "compress/normal_map=1", t)
    else:
        t = ('[remap]\n\nimporter="texture"\ntype="CompressedTexture2D"\n\n[params]\n\n'
             f'compress/mode=2\ncompress/normal_map={int(normal)}\nmipmaps/generate=true\n')
    imp.write_text(t)
