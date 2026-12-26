# Every line marked `# !` must be reported by Pyright, and no other line.
from browser import document, window, fetch, must_query, HTMLInputElement, KeyboardEvent
from browser import docment  # !

document.querySelector("#x").remove()  # !
document.titel = "x"  # !
window.docment  # !
document.body.clientWidth = 3  # !
document.createElement("div").value  # !
document.createElement(3)  # !
document.body.scrollIntoView(behavior="fast")  # !
fetch("/x", methd="POST")  # !
must_query("#x").checked  # !
must_query("#x", HTMLInputElement).value = 3  # !
def on_key(e: KeyboardEvent): ...
document.body.addEventListener("click", on_key)  # !
document.body.addEventListener("click", on_key, onec=True)  # !
document.body.setAttribute(name="a", value="b")  # !
