"""Trains the small digit reader and writes ../lib/digit-model.bin.

You do NOT need this to use MarkScan. It is here so that anyone can check or
repeat how the reader was made.

    pip install torch numpy pillow
    python train.py mnist.npz

mnist.npz: https://storage.googleapis.com/tensorflow/tf-keras-datasets/mnist.npz
Printed digits are drawn with the .ttf fonts found in /usr/share/fonts.
"""
import glob
import random
import sys
import time
from multiprocessing import Pool

import numpy as np
import torch
import torch.nn as nn
from PIL import Image, ImageDraw, ImageFilter, ImageFont

COPIES_PER_DIGIT = 4      # each handwritten digit is used this often, bent differently
PRINTED_DIGITS = 16000
SECONDS = 150


def normalize(ink):
    """Same steps as normalizeDigit in digit-model.js: fit in 20x20, centre in 28x28."""
    ys, xs = np.where(ink)
    if len(ys) == 0:
        return np.zeros((28, 28), np.uint8)
    cut = ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    height, width = cut.shape
    scale = 20 / max(height, width)
    size = (max(1, round(width * scale)), max(1, round(height * scale)))
    small = np.asarray(Image.fromarray(cut.astype(np.uint8) * 255).resize(size, Image.BOX))
    rows, columns = np.indices(small.shape)
    total = max(1, small.sum(dtype=np.int64))
    top = int(np.clip(round(14 - (rows * small).sum() / total - 0.5), 0, 28 - size[1]))
    left = int(np.clip(round(14 - (columns * small).sum() / total - 0.5), 0, 28 - size[0]))
    result = np.zeros((28, 28), np.uint8)
    result[top:top + size[1], left:left + size[0]] = small
    return result


def bend(image, rng):
    """Turn, slant and stretch a digit a little, then change the pen thickness."""
    angle = rng.uniform(-0.22, 0.22)
    slant = rng.uniform(-0.3, 0.3)
    stretch = rng.uniform(0.8, 1.25)
    size = 84
    middle = image.width / 2
    k = image.width / size
    c, s = np.cos(angle) * k, np.sin(angle) * k
    a, b, d, e = c * stretch, (-s + slant * k), s * stretch, c
    half = size / 2
    big = image.transform(
        (size, size), Image.AFFINE,
        (a, b, middle - a * half - b * half, d, e, middle - d * half - e * half),
        Image.BICUBIC,
    )
    pen = rng.choice([0, 0, 0, 3, 5, -3])
    if pen > 0:
        big = big.filter(ImageFilter.MaxFilter(pen))
    ink = np.asarray(big) > rng.uniform(70, 150)
    if pen < 0:
        thin = np.asarray(big.filter(ImageFilter.MinFilter(-pen))) > 90
        if thin.sum() > 0.45 * ink.sum():
            ink = thin
    return normalize(ink)


def bend_many(job):
    digits, seed = job
    rng = random.Random(seed)
    return np.stack([bend(Image.fromarray(np.pad(d, 6)), rng) for d in digits])


def draw_printed(job):
    count, fonts, seed = job
    rng = random.Random(seed)
    images, labels = [], []
    for _ in range(count):
        digit = rng.randrange(10)
        font = ImageFont.truetype(rng.choice(fonts), 56)
        image = Image.new("L", (90, 90))
        ImageDraw.Draw(image).text((45, 45), str(digit), fill=255, font=font, anchor="mm")
        image = image.rotate(rng.uniform(-6, 6), Image.BICUBIC)
        images.append(normalize(np.asarray(image) > rng.uniform(70, 170)))
        labels.append(digit)
    return np.stack(images), np.array(labels)


def make_network():
    return nn.Sequential(
        nn.Conv2d(1, 12, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Conv2d(12, 24, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Flatten(), nn.Dropout(0.3),
        nn.Linear(24 * 7 * 7, 96), nn.ReLU(), nn.Dropout(0.3),
        nn.Linear(96, 10),
    )


def usable_fonts():
    wanted = ("Liberation", "DejaVu", "Carlito", "Caladea", "Inter", "JetBrains", "Free")
    # FreeSans is kept back, to test on a font the reader has never seen.
    return [f for f in glob.glob("/usr/share/fonts/**/*.ttf", recursive=True)
            if any(w in f for w in wanted) and "FreeSans" not in f]


def main():
    data = np.load(sys.argv[1])
    digits, labels = data["x_train"], data["y_train"].astype(np.int64)
    torch.manual_seed(1)

    with Pool(4) as pool:
        jobs = [(digits[i:i + 5000], copy * 100000 + i)
                for copy in range(COPIES_PER_DIGIT) for i in range(0, len(digits), 5000)]
        written = np.concatenate(pool.map(bend_many, jobs))
        fonts = usable_fonts()
        printed = pool.map(draw_printed, [(PRINTED_DIGITS // 8, fonts, s) for s in range(8)])
        test_images = np.concatenate(pool.map(bend_many_test, np.array_split(data["x_test"], 8)))
    print("samples:", len(written), "fonts:", len(fonts))

    images = np.concatenate([written] + [p[0] for p in printed])
    answers = np.concatenate([labels] * COPIES_PER_DIGIT + [p[1] for p in printed])
    images = torch.tensor(images)[:, None].float() / 255
    answers = torch.tensor(answers)

    network = make_network()
    optimizer = torch.optim.Adam(network.parameters(), 2e-3)
    start = time.time()
    progress = 0
    while progress < 1:
        progress = min(1, (time.time() - start) / SECONDS)
        for group in optimizer.param_groups:
            group["lr"] = 2e-3 * (1 - progress) + 2e-5
        pick = torch.randint(0, len(images), (256,))
        # Label smoothing keeps the reader modest, so its confidence means something.
        loss = nn.functional.cross_entropy(network(images[pick]), answers[pick], label_smoothing=0.05)
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()

    network.eval()
    with torch.no_grad():
        guess = network(torch.tensor(test_images)[:, None].float() / 255).argmax(1).numpy()
    print("unseen handwritten digits right:", (guess == data["y_test"]).mean())

    # The file is just all the numbers of the network, one after another.
    weights = [p.detach().numpy().astype("<f4").ravel() for p in network.parameters()]
    np.concatenate(weights).tofile("../lib/digit-model.bin")


def bend_many_test(digits):
    """Test digits are not bent, only resized."""
    big = [np.asarray(Image.fromarray(d).resize((84, 84), Image.BICUBIC)) > 100 for d in digits]
    return np.stack([normalize(d) for d in big])


if __name__ == "__main__":
    main()
