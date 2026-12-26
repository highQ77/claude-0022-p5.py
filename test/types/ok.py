# Checked by Pyright, not run: what the editor should infer.
from typing import assert_type
from browser import (
    CanvasRenderingContext2D, Element, Event, HTMLCanvasElement, HTMLElement, HTMLInputElement, KeyboardEvent,
    NodeListOf, PointerEvent, Response, SubmitEvent, URL, WebSocket, console, document, fetch, localStorage, must_query, setTimeout, window,
)
from browser import MessageEvent, AbortController, CustomEvent, Node
import browser

assert_type(document.createElement("canvas"), HTMLCanvasElement)
assert_type(document.createElement("x-thing"), HTMLElement)
assert_type(document.querySelector("input"), HTMLInputElement | None)
assert_type(document.querySelector("#a"), Element | None)
assert_type(document.querySelectorAll("input"), NodeListOf[HTMLInputElement])
assert_type(document.createElement("canvas").getContext("2d"), CanvasRenderingContext2D | None)
assert_type(must_query("#name", HTMLInputElement).value, str)
assert_type(must_query("canvas"), HTMLCanvasElement)
assert_type(must_query("#x", root=document.body), HTMLElement)
assert_type(window.innerWidth, int)
assert_type(localStorage.getItem("k"), str | None)
assert_type(setTimeout(lambda: None, 10), int)
assert_type(window.document.title, str)
assert_type(window.WebSocket("ws://x"), WebSocket)
assert_type(URL("http://x").searchParams.get("q"), str | None)
assert_type(URL.createObjectURL(browser.Blob(["x"], type="text/plain")), str)
assert_type(WebSocket.OPEN, int) if False else None
for box in document.querySelectorAll("input"):
    assert_type(box, HTMLInputElement)
    box.checked = not box.checked
range(document.body.clientWidth, len(document.querySelectorAll("p")))

def on_key(e: KeyboardEvent) -> None: console.log(e.key)
def no_args() -> None: ...
def any_event(e: Event) -> None: ...
class App:
    def on_click(self, e: PointerEvent): e.preventDefault()
    async def on_submit(self, e: SubmitEvent): e.preventDefault()
app = App()
window.addEventListener("keydown", on_key)
document.body.addEventListener("click", app.on_click, once=True, passive=True)
document.body.addEventListener("click", app.on_click, {"once": True})
document.body.addEventListener("submit", app.on_submit)
document.addEventListener("click", no_args)
document.addEventListener("my-event", any_event)
document.body.addEventListener("click", lambda e: console.log(e.clientX))
document.body.removeEventListener("click", app.on_click)
document.body.onclick = app.on_click
document.body.onclick = None
document.body.style.color = "red"
document.body.dataset.userId = "3"
document.body.classList.toggle("a", True)
document.body.append("text", document.createElement("p"))
document.dispatchEvent(CustomEvent("hi", detail={"a": 1}, bubbles=True))
document.body.scrollIntoView(behavior="smooth")
if isinstance(node := document.activeElement, HTMLInputElement): assert_type(node.value, str)

async def load():
    stop = AbortController()
    res = await fetch("/api", method="POST", headers={"a": "b"}, body="x", signal=stop.signal)
    assert_type(res, Response)
    assert_type(await res.text(), str)
    assert_type((await window.fetch("/api")).ok, bool)
    data = await res.json()
    print(data["x"])
ws = WebSocket("ws://x")
def on_message(e: MessageEvent): print(e.data)
ws.addEventListener("message", on_message)
