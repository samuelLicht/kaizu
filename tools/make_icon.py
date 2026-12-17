import sys
from PIL import Image, ImageDraw
S = 1024 * 4
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
pad = int(S * 0.06); r = int(S * 0.2)
d.rounded_rectangle([pad, pad, S - pad, S - pad], r, fill="#0E0B1F")
# Hoja de papel a la derecha, como un libro abierto.
mid = S // 2
d.rounded_rectangle([mid + int(S*0.02), int(S*0.24), S - int(S*0.2), S - int(S*0.24)], int(S*0.03), fill="#FAF8F3")
for i, y in enumerate(range(int(S*0.34), int(S*0.70), int(S*0.075))):
    w = int(S*0.20) if i % 3 != 2 else int(S*0.13)
    d.rounded_rectangle([mid + int(S*0.08), y, mid + int(S*0.08) + w, y + int(S*0.022)], int(S*0.011), fill="#B9A6FF" if i == 1 else "#C9C2DA")
# Estrella de cuatro puntas a la izquierda, enlazada al renglón resaltado.
cx, cy = int(S*0.32), int(S*0.42); a, b = int(S*0.11), int(S*0.03)
d.polygon([(cx, cy-a), (cx+b, cy-b), (cx+a, cy), (cx+b, cy+b), (cx, cy+a), (cx-b, cy+b), (cx-a, cy), (cx-b, cy-b)], fill="#B9A6FF")
for (x, y, rr) in [(0.24, 0.66, 0.018), (0.38, 0.72, 0.012), (0.2, 0.3, 0.01)]:
    d.ellipse([int(S*(x-rr)), int(S*(y-rr)), int(S*(x+rr)), int(S*(y+rr))], fill="#E6E1FA")
img.resize((1024, 1024), Image.LANCZOS).save(sys.argv[1])
