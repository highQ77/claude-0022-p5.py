import json
from typing import Any

from browser import (
    Event, HTMLElement, HTMLFormElement, HTMLInputElement, KeyboardEvent, SubmitEvent,
    console, document, localStorage, must_query, window,
)

KEY = "todos"


class TodoApp:
    def __init__(self, root: HTMLElement):
        self.root = root
        self.items: list[dict[str, Any]] = json.loads(localStorage.getItem(KEY) or "[]")
        self.input = must_query("input", HTMLInputElement, root)
        self.list = must_query("ul", root=root)
        self.left = must_query("p", root=root)
        must_query("form", HTMLFormElement, root).addEventListener("submit", self.on_submit)
        window.addEventListener("keydown", self.on_key)
        self.render()

    def on_submit(self, e: SubmitEvent):
        e.preventDefault()
        text = self.input.value.strip()
        if not text:
            return
        self.items.append({"text": text, "done": False})
        self.input.value = ""
        self.save()

    def on_key(self, e: KeyboardEvent):
        if e.key == "Escape":
            self.input.value = ""

    def toggle(self, item):
        item["done"] = not item["done"]
        self.save()

    def remove(self, item):
        self.items.remove(item)
        self.save()

    def save(self):
        localStorage.setItem(KEY, json.dumps(self.items))
        self.render()
        document.dispatchEvent(Event("saved", bubbles=True))

    def render(self):
        self.list.replaceChildren()
        for item in self.items:
            li = document.createElement("li")
            li.textContent = item["text"]
            li.classList.toggle("done", item["done"])
            li.addEventListener("click", lambda e, item=item: self.toggle(item))
            button = document.createElement("button")
            button.textContent = "刪除"
            button.addEventListener("click", lambda e, item=item: (e.stopPropagation(), self.remove(item)), once=True)
            li.append(button)
            self.list.append(li)
        left = len([i for i in self.items if not i["done"]])
        self.left.textContent = f"剩下 {left} / {len(self.items)} 項"


app = TodoApp(must_query("#app"))


async def show_status():
    res = await window.fetch("data.json", headers={"X-From": "python"})
    data = await res.json()
    must_query("#status").textContent = f"{res.status} {data['name']} {len(data['tags'])}"
    for key, value in data.items():
        console.log(key, value)


show_status()
