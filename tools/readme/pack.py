"""Turns graphics.mjs's PNGs (argument 1) into the WebP files the README uses, and the request frames into an animation."""
import glob, sys
from PIL import Image
src, out = sys.argv[1], "docs/images"
for n in ("phones", "desktop", "themes", "how"):
    Image.open(f"{src}/{n}.png").save(f"{out}/{n}.webp", lossless=True, quality=100, method=6)  # lossy WebP leaves bands in the dark gradients
frames = [Image.open(f).convert("RGBA") for f in sorted(glob.glob(f"{src}/rec-*.png"))]
frames[0].save(f"{out}/request.webp", save_all=True, append_images=frames[1:], duration=[2200, 1800, 1800] + [550] * (len(frames) - 4) + [1600], loop=0, quality=90, method=6)
