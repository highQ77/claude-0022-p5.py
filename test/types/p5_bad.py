# Every line marked `# !` must be reported by Pyright, and no other line.
from p5 import *
import p5
circel(1, 2, 3)  # !
p5.elipse(1, 2, 3)  # !
circle("a", 2, 3)  # !
createVector(1, 2).magnitude()  # !
rectMode("middle")  # !
Oscillator(440, "sin")  # !
Envelope().play(3)  # !
Oscillator().frequencey(3)  # !
