# Snake: click the picture, then steer with the arrow keys. Press space to play again.
from p5 import *

CELL = 20
COLS, ROWS = 20, 15
MOVES = {"ArrowUp": (0, -1), "ArrowDown": (0, 1), "ArrowLeft": (-1, 0), "ArrowRight": (1, 0)}

class Game:
    def __init__(self):
        self.snake = [(5, 7), (4, 7), (3, 7)]
        self.move = self.next_move = (1, 0)
        self.over = False
        self.place_food()

    def place_food(self):
        free = [(x, y) for x in range(COLS) for y in range(ROWS) if (x, y) not in self.snake]
        self.food = random(free)

    def turn(self, move):
        # no turning straight back
        if move != (-self.move[0], -self.move[1]):
            self.next_move = move

    def step(self):
        self.move = self.next_move
        x, y = self.snake[0]
        head = (x + self.move[0], y + self.move[1])
        if head in self.snake[:-1] or not (0 <= head[0] < COLS and 0 <= head[1] < ROWS):
            self.over = True
            return
        self.snake.insert(0, head)
        if head == self.food:
            self.place_food()
        else:
            self.snake.pop()

    def show(self):
        background(24, 28, 36)
        noStroke()
        fill(255, 95, 86)
        circle((self.food[0] + 0.5) * CELL, (self.food[1] + 0.5) * CELL, CELL * 0.8)
        for i, (x, y) in enumerate(self.snake):
            fill(120, 230 - min(i * 6, 120), 120)
            rect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2, 5)
        fill(255)
        textSize(14)
        textAlign(LEFT, TOP)
        text(f"Score {len(self.snake) - 3}", 10, 10)
        if self.over:
            textAlign(CENTER, CENTER)
            textSize(24)
            text("Game over. Press space to play again", width / 2, height / 2)

game = Game()

def setup():
    createCanvas(COLS * CELL, ROWS * CELL)

def draw():
    if frameCount % 8 == 0 and not game.over:
        game.step()
    game.show()

def keyPressed():
    global game
    if key in MOVES:
        game.turn(MOVES[key])
    elif key == " " and game.over:
        game = Game()
    return False  # keep the arrow keys from scrolling the page
