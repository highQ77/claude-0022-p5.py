import asyncio
from browser import document, Date

label = document.createElement("h1")
document.body.append(label)

async def tick():
    while True:
        now = Date()
        label.textContent = f"{now.getHours():02d}:{now.getMinutes():02d}:{now.getSeconds():02d}"
        await asyncio.sleep(1)

tick()
