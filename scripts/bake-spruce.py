"""Render the game's 4 × 2 mipmapped crown and bough atlases.

Run from any directory with a C++17 compiler, NumPy, SciPy and Pillow.
"""
from pathlib import Path
from subprocess import run, Popen, PIPE
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

scripts = Path(__file__).resolve().parent
assets = scripts.parent/'public/assets'


def bake(stream, name, size):
    atlas = Image.new('RGBA', (4*size, 4*size))
    for i in range(8):
        raw = stream.read(1024*2048*4)
        tree = Image.frombytes('RGBA', (1024, 2048), raw)
        data = np.array(tree.resize((size, 2*size), Image.Resampling.LANCZOS))
        # Extend colour without alpha to keep fine tips green at smaller mips.
        dist, idx = distance_transform_edt(data[:, :, 3] < 39, return_indices=True)
        edge = (dist < 12) & (dist > 0)
        data[edge, :3] = data[idx[0, edge], idx[1, edge], :3]
        atlas.paste(Image.fromarray(data), (size*(i % 4), 2*size*(i//4)))
    target = assets/name
    atlas.save(target, quality=91, method=6, exact=True)
    print(target.name, target.stat().st_size)


with TemporaryDirectory() as build:
    exe = Path(build) / 'spruce'
    run(['c++', '-O3', '-std=c++17', scripts/'spruce.cpp', '-o', exe], check=True)
    with Popen([exe], stdout=PIPE) as p:
        bake(p.stdout, 'spruce.webp', 512)
        bake(p.stdout, 'boughs.webp', 256)
        if p.wait():
            raise RuntimeError('Spruce render failed')
