"""Crea fotos de prueba: dos 'estancias', un 'plano' (con marcador PLAN) y la imagen 'decorada' que devuelve el mock."""
from pathlib import Path
from PIL import Image, ImageDraw

D = Path(__file__).resolve().parent / "fixtures"
D.mkdir(exist_ok=True)

def room(name, color):
    im = Image.new("RGB", (800, 600), color)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 420, 800, 600], fill=(120, 100, 80))     # suelo
    d.rectangle([520, 120, 700, 330], fill=(200, 225, 245))  # ventana
    d.text((30, 30), name, fill=(0, 0, 0))
    im.save(D / f"{name}.jpg", quality=85)
    im.save(D / f"{name}.webp", quality=85)

room("salon", (226, 214, 196))
room("dormitorio", (210, 220, 230))

plan = Image.new("RGB", (800, 600), (255, 255, 255))
pd = ImageDraw.Draw(plan)
pd.rectangle([60, 60, 740, 540], outline=(0, 0, 0), width=6)
pd.line([400, 60, 400, 540], fill=(0, 0, 0), width=4)
plan.save(D / "plano.jpg", quality=85, comment=b"PLAN")

out = Image.new("RGB", (1024, 768), (60, 140, 90))
od = ImageDraw.Draw(out)
od.ellipse([300, 250, 720, 560], fill=(240, 200, 120))
od.text((40, 40), "DECORADA", fill=(255, 255, 255))
out.save(D / "decorada.png")

logo = Image.new("RGB", (300, 200), (255, 0, 0))
logo.save(D / "logo.jpg")
print("fixtures ok")
