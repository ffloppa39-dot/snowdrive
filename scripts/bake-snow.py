"""Bake a tileable snow slope and relief map. Requires NumPy, SciPy, Pillow."""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

size = 1024
rng = np.random.default_rng(1037)
y, x = np.indices((size, size), dtype='f')


def field(scale, width=None):
    z = rng.standard_normal(x.shape, dtype='f')
    a = gaussian_filter(z, (scale, width or scale), mode='wrap')
    return (a-a.mean()) / a.std()


def sample(a, v, u):
    return map_coordinates(a, (v, u), order=1, mode='grid-wrap')


# Wind scours the leeward faces of long, overlapping waves. Warp the
# crests first, then add patches of older ice and freshly thrown clods.
u = x + 22*field(47) + 5*field(9)
v = y + 12*field(37) + 4*field(12) + 1.6*field(4)
gust = sample(field(13, 58) + .47*field(5, 16), v, u)
lip = np.exp(-abs(gust-.28)*3.4)
powder = np.clip(.61+.27*field(42)+.13*field(16), .04, 1)
h = .76*field(42) + .32*field(19) + .23*gust + .105*lip
h += .15*field(7) + .042*sample(field(2, 9), v, u)
h += powder*(.09*field(3.1) + .044*field(1.2) + .022*field(.42))
for s in [12, 6, 2.7, 1.1]:
    chips = np.maximum(0, field(s) + .14*field(.8) - 1.1)
    h += np.sqrt(chips) * (s**.78 * .092) * powder

# Derive slopes and broad occlusion from the same height. Store centred
# channels for linear mip filtering. WebGL samples this as data, not sRGB.
def blur(a, s):
    return gaussian_filter(a, s, mode='wrap')


coarse = blur(h, 3.9)
s = .49*h + .79*coarse + .62*blur(h, 11)
dy, dx = [np.roll(s, 1, i)-np.roll(s, -1, i) for i in range(2)]
relief = .29*(h-coarse) + .26*(h-blur(h, 15)) + .079*(h-blur(h, 55))
rgb = np.stack([dx*1.52, dy*1.52, relief*1.37], -1)
pixels = np.rint(np.clip(.5+rgb, 0, 1)*255).astype('uint8')
target = Path(__file__).resolve().parents[1] / 'public/assets/windpack.webp'
Image.fromarray(pixels).save(target, quality=91, method=6)
print(target.name, target.stat().st_size)
