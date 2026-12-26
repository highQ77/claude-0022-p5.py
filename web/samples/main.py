from browser import document

class Counter:
    def __init__(self):
        self.count = 0
        self.button = document.createElement("button")
        self.button.addEventListener("click", self.on_click)
        document.body.append(self.button)
        self.render()

    def on_click(self, e):
        self.count += 1
        print("clicked", self.count)
        self.render()

    def render(self):
        self.button.textContent = f"Clicked {self.count} times"

Counter()
