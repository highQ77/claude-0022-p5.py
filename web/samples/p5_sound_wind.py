# Wind: noise through a low-pass filter. Click to start; move left and right for tone, up and down for volume.
from p5 import *

def setup():
    global wind, low
    createCanvas(400, 300)
    wind = Noise("pink")
    wind.amp(0, 0)
    low = LowPass(400)
    low.res(4)
    # sound path: noise -> filter -> speakers
    wind.disconnect()
    wind.connect(low)

def draw():
    background(24, 40, 56)
    cutoff = map(mouseX, 0, width, 150, 3000, True)
    volume = map(mouseY, height, 0, 0, 0.8, True)
    if wind.started:
        # noise() makes the wind rise and fall
        gust = noise(frameCount / 60)
        low.freq(cutoff * (0.5 + gust))
        wind.amp(volume * (0.4 + gust), 0.1)
    else:
        volume = 0.1
    noFill()
    for row in range(12):
        stroke(150, 200, 230, 60 + row * 14)
        beginShape()
        for x in range(0, width + 1, 10):
            wave = noise(x / (4000 / sqrt(cutoff)), row / 3, frameCount / 50) - 0.5
            vertex(x, 40 + row * 20 + wave * 160 * volume)
        endShape()
    noStroke()
    fill(255)
    text(f"Filter {round(cutoff)} Hz" if wind.started else "Click to start", 12, 24)

async def mousePressed():
    await userStartAudio()  # browsers allow sound only after a click or key press
    if wind.started:
        wind.stop()
    else:
        wind.start()
