"""Genera los iconos PNG de la extensión (casa + destello sobre degradado coral)."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
OUT.mkdir(exist_ok=True)
S = 512  # se dibuja grande y se reduce (antialias)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    c1, c2 = (255, 146, 92), (255, 72, 104)
    for y in range(S):
        gd.line([(0, y), (S, y)], fill=lerp(c1, c2, y / S) + (255,))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.23), fill=255)
    img.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(img)
    white = (255, 255, 255, 255)
    # Casa
    roof = [(S * 0.17, S * 0.50), (S * 0.47, S * 0.24), (S * 0.77, S * 0.50)]
    d.line(roof, fill=white, width=int(S * 0.075), joint="curve")
    for p in (roof[0], roof[2]):
        r = S * 0.0375
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=white)
    d.rounded_rectangle([S * 0.26, S * 0.46, S * 0.68, S * 0.80], radius=int(S * 0.05), fill=white)
    # Puerta (hueco)
    d.rounded_rectangle([S * 0.41, S * 0.60, S * 0.53, S * 0.80], radius=int(S * 0.03), fill=lerp(c1, c2, 0.7) + (255,))
    # Destello
    cx, cy, R, r = S * 0.76, S * 0.25, S * 0.13, S * 0.03
    star = [(cx, cy - R), (cx + r, cy - r), (cx + R, cy), (cx + r, cy + r), (cx, cy + R), (cx - r, cy + r), (cx - R, cy), (cx - r, cy - r)]
    d.polygon(star, fill=(255, 241, 196, 255))
    return img


big = draw()
for size in (16, 32, 48, 128):
    big.resize((size, size), Image.LANCZOS).save(OUT / f"icon{size}.png")
print("ok")
