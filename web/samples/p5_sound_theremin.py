# Theremin: hold the mouse to play. Left and right change the pitch, up and down the volume, with an echo.
from p5 import *

def setup():
    global osc, delay, fft
    createCanvas(400, 300)
    colorMode(HSB)
    osc = Oscillator(220, "sawtooth")
    osc.amp(0, 0)
    delay = Delay(0.3, 0.45)
    osc.connect(delay)
    fft = FFT(64)
    fft.setInput(osc)
    fft.setInput(delay)

def pitch():
    return map(mouseX, 0, width, 110, 880, True)

def draw():
    background(250, 40, 12)
    noStroke()
    bars = fft.analyze()
    w = width / len(bars)
    for i, level in enumerate(bars):
        fill(i * 5, 70, 95)
        h = min(sqrt(level), 1) * height * 0.8
        rect(i * w, height - h, w - 1, h)
    if mouseIsPressed:
        osc.freq(pitch(), 0.05)
        osc.amp(map(mouseY, height, 0, 0, 0.6, True), 0.05)
        fill(45, 80, 100)
        circle(mouseX, mouseY, 24)
    fill(0, 0, 100)
    text(f"Hold the mouse to play   {round(pitch())} Hz", 12, 24)

async def mousePressed():
    await userStartAudio()  # browsers allow sound only after a click or key press
    if not osc.started:
        osc.start()

def mouseReleased():
    osc.amp(0, 0.2)
