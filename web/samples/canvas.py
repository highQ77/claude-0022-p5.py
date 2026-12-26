import math
from browser import document, requestAnimationFrame

canvas = document.createElement("canvas")
canvas.width, canvas.height = 320, 200
document.body.append(canvas)
ctx = canvas.getContext("2d")

def draw(time):
    assert ctx
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for i in range(24):
        angle = time / 900 + i * math.tau / 24
        ctx.fillStyle = f"hsl({i * 15} 80% 55%)"
        ctx.beginPath()
        ctx.arc(160 + 70 * math.cos(angle), 100 + 70 * math.sin(angle * 2), 7, 0, math.tau)
        ctx.fill()
    requestAnimationFrame(draw)

requestAnimationFrame(draw)
