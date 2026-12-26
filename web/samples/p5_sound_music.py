# Generative music: random notes from a pentatonic scale, with delay and reverb. Click to start or stop.
from p5 import *

SCALE = ["C4", "D4", "E4", "G4", "A4", "C5", "D5", "E5", "G5", "A5"]
BASS = ["C2", "A2", "F2", "G2"]

class Voice:
    def __init__(self, wave, attack, decay, sustain, release):
        self.osc = Oscillator(440, wave)
        self.env = Envelope(attack, decay, sustain, release)
        self.osc.disconnect()
        self.osc.connect(self.env)

    def play(self, pitch):
        if not self.osc.started:
            self.osc.start()
        self.osc.freq(pitch)
        self.env.play()

playing = False
beat = 0
next_time = 0
position = 4
ripples = []

def setup():
    global lead, bass
    createCanvas(400, 300)
    colorMode(HSB)
    lead = Voice("triangle", 0.01, 0.2, 0.15, 0.5)
    bass = Voice("sine", 0.02, 0.4, 0.3, 0.6)
    delay = Delay(0.33, 0.4)
    reverb = Reverb(4)
    lead.env.connect(delay)
    lead.env.connect(reverb)

def play_beat():
    global beat, position
    if beat % 8 == 0:
        bass.play(BASS[beat // 8 % len(BASS)])
    if random() < 0.75:
        # the next note stays near this one, so that it sounds like a melody
        position = int(constrain(position + random([-2, -1, 1, 2]), 0, len(SCALE) - 1))
        lead.play(SCALE[position])
        x = map(position, 0, len(SCALE) - 1, 40, width - 40)
        ripples.append({"x": x, "y": random(80, height - 40), "size": 10, "hue": position * 36})
    beat += 1

def draw():
    global next_time
    if playing and millis() >= next_time:
        next_time = millis() + 220
        play_beat()
    background(240, 50, 12)
    noFill()
    strokeWeight(3)
    for r in ripples:
        r["size"] += 2
        stroke(r["hue"], 70, 100, 1 - r["size"] / 160)
        circle(r["x"], r["y"], r["size"])
    while ripples and ripples[0]["size"] > 158:
        ripples.pop(0)
    noStroke()
    fill(0, 0, 100)
    text("Click to stop" if playing else "Click to start", 12, 24)

async def mousePressed():
    global playing
    await userStartAudio()  # browsers allow sound only after a click or key press
    playing = not playing
