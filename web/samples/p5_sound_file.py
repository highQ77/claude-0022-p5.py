# Sound file: play, pause, loop, change the speed, and draw the spectrum.
# To use your own file: sound = await loadSound("https://.../music.mp3")
from p5 import *
from browser import btoa

def number(n, size):
    # an integer in a WAV file, low byte first
    return "".join(chr(n >> (8 * i) & 255) for i in range(size))

def make_wav():
    # no file needed: compute a short melody
    rate, length = 8000, 1600
    samples = []
    for pitch in [262, 330, 392, 523, 392, 330, 294, 392]:
        for i in range(length):
            fade = 1 - i / length
            samples.append(chr(int(128 + 100 * fade * sin(TAU * pitch * i / rate))))
    n = len(samples)
    head = "RIFF" + number(36 + n, 4) + "WAVEfmt " + number(16, 4) + number(1, 2) + number(1, 2)
    head += number(rate, 4) + number(rate, 4) + number(1, 2) + number(8, 2) + "data" + number(n, 4)
    return "data:audio/wav;base64," + btoa(head + "".join(samples))

async def setup():
    global sound, fft, speed, repeat
    createCanvas(400, 240)
    colorMode(HSB)
    sound = await loadSound(make_wav())
    fft = FFT(64)
    fft.setInput(sound)
    createButton("Play").mousePressed(play)
    createButton("Pause").mousePressed(lambda: sound.pause())
    createButton("Stop").mousePressed(lambda: sound.stop())
    repeat = createButton("Loop: off")
    repeat.mousePressed(toggle_loop)
    createP("Playback speed")
    speed = createSlider(0.5, 2, 1, 0.1)
    speed.input(lambda: sound.rate(float(speed.value())))

async def play():
    await userStartAudio()  # browsers allow sound only after a click or key press
    if not sound.isPlaying():
        sound.play()

def toggle_loop():
    sound.loop(not sound.isLooping())
    repeat.html("Loop: on" if sound.isLooping() else "Loop: off")

def draw():
    background(260, 40, 14)
    noStroke()
    bars = fft.analyze()
    w = width / len(bars)
    for i, level in enumerate(bars):
        fill(180 + i * 3, 70, 95)
        h = min(sqrt(level), 1) * (height - 50)
        rect(i * w, height - h, w - 1, h)
    fill(0, 0, 100)
    text(f"Length {sound.duration():.1f} s   {'playing' if sound.isPlaying() else 'stopped'}", 12, 24)
