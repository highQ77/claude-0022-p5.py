# Piano: click the picture first. White keys A S D F G H J K, black keys W E T Y U, or use the mouse.
from p5 import *

WHITE = [("a", "C4"), ("s", "D4"), ("d", "E4"), ("f", "F4"), ("g", "G4"), ("h", "A4"), ("j", "B4"), ("k", "C5")]
BLACK = [("w", "C#4", 1), ("e", "D#4", 2), ("t", "F#4", 4), ("y", "G#4", 5), ("u", "A#4", 6)]
KEY_WIDTH = 50

class Note:
    def __init__(self, letter, pitch, x, y, w, h, black):
        self.letter, self.black = letter, black
        self.x, self.y, self.w, self.h = x, y, w, h
        self.held = self.started = False
        # sound path: oscillator -> envelope (shapes the volume) -> speakers
        self.osc = Oscillator(440, "triangle")
        self.osc.freq(pitch)
        self.env = Envelope(0.01, 0.3, 0.4, 0.6)
        self.osc.disconnect()
        self.osc.connect(self.env)
        fft.setInput(self.env)

    def press(self):
        if not self.started:
            self.osc.start()
            self.started = True
        if not self.held:
            self.held = True
            self.env.triggerAttack()

    def release(self):
        if self.held:
            self.held = False
            self.env.triggerRelease()

    def contains(self, x, y):
        return self.x <= x < self.x + self.w and self.y <= y < self.y + self.h

    def show(self):
        stroke(40)
        if self.held:
            fill(255, 180, 80)
        else:
            fill(40 if self.black else 255)
        rect(self.x, self.y, self.w, self.h, 0, 0, 6, 6)
        noStroke()
        fill(255 if self.black else 120)
        text(self.letter.upper(), self.x + self.w / 2, self.y + self.h - 14)

notes: list[Note] = []

def setup():
    global fft
    createCanvas(400, 300)
    textAlign(CENTER, CENTER)
    fft = FFT()
    for i, (letter, pitch) in enumerate(WHITE):
        notes.append(Note(letter, pitch, i * KEY_WIDTH, 120, KEY_WIDTH, 180, False))
    for letter, pitch, i in BLACK:
        notes.append(Note(letter, pitch, i * KEY_WIDTH - 16, 120, 32, 110, True))

def draw():
    background(28, 30, 40)
    # the waveform of the current sound
    noFill()
    stroke(120, 220, 255)
    beginShape()
    wave = fft.waveform()
    for i in range(0, len(wave), 4):
        vertex(map(i, 0, len(wave), 0, width), 60 + wave[i] * 50)
    endShape()
    for note in notes:
        note.show()

async def keyPressed():
    await userStartAudio()
    for note in notes:
        if note.letter == key.lower():
            note.press()

def keyReleased():
    for note in notes:
        if note.letter == key.lower():
            note.release()

async def mousePressed():
    await userStartAudio()  # browsers allow sound only after a click or key press
    # black keys lie on top of white ones, so search from the end
    for note in reversed(notes):
        if note.contains(mouseX, mouseY):
            note.press()
            break

def mouseReleased():
    for note in notes:
        note.release()
