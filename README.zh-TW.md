# p5.py

[English](README.md) | **繁體中文**

在瀏覽器裡用 Python 寫 p5.js 作品和網頁程式：左邊寫程式，右邊立刻看到結果，寫好後可發佈成一般的網頁。
沒有後端，也不需要伺服器，全部在瀏覽器裡執行。

- **編輯器**：版面仿照 VS Code，有程式碼提示、檔案總管、中英文介面與七個佈景主題。
- **轉譯器 py2js**：把 Python 轉成可讀的 JavaScript，可直接使用瀏覽器的 DOM/BOM API、p5.js 與 p5.sound。
  用 Rust 寫成，語法解析用 Ruff 的 `ruff_python_parser`，編成單一 `web/py2js.wasm`；也能在命令列使用。

## 開始使用

直接點開 `index.html`：播放 2 秒動畫後進入編輯器，點一下或按任意鍵可略過。也可以直接開 `web/index.html`。

只想放編輯器時，需要的檔案是 `web/` 裡的 `index.html`、`editor.css`、`editor.js`。

## 編輯器

介面預設英文，左下角的「文A」鈕切換中英文，調色盤鈕選佈景主題：石墨、晨光、深海、墨玉、暮紫、宣紙、高對比。
兩者都會記住；還沒選過主題時，依系統的深淺色決定。

| 按鍵 | 功能 |
|---|---|
| F1、Ctrl+P | 命令選擇區：開檔，以及所有命令 |
| Ctrl+Enter | 重新執行（修改後也會自動執行） |
| Ctrl+Shift+Enter | 預覽全螢幕；Esc 結束 |
| Ctrl+S | 下載目前的檔案 |
| Ctrl+B / Ctrl+J | 切換檔案總管 / 面板 |
| Ctrl+F | 尋找與取代 |

macOS 用 ⌘ 代替 Ctrl。

### 檔案

檔案存在瀏覽器的 localStorage，**清除網站資料就會消失**，重要的程式請下載備份。空間約 5 MB，不夠時會提示。
執行的是目前開啟的檔案，可以 `import` 檔案總管裡的其他檔案。

下表的按鈕在檔案總管上方；在檔案、資料夾、空白處或分頁上按右鍵，也有相關的功能。

| 要做的事 | 做法 |
|---|---|
| 載入範例 | 「載入範例」（Load Samples）把內建範例放進 `samples/`。已有的檔案不會被覆蓋，刪掉的再按一次會補回 |
| 新增檔案、資料夾 | 「新增檔案」（New File）、「新增資料夾」（New Folder） |
| 匯入 | 「匯入檔案」（Import Files，可複選）、「匯入資料夾」（Import Folder），或拖進視窗；資料夾不能放在右邊的預覽區 |
| 移動 | 拖到資料夾上，或按右鍵選「移動到資料夾」（Move to Folder）。別的檔案裡的 `import` 不會自動改寫 |
| 複選 | Ctrl 或 Shift 點選，再一起下載、移動或刪除 |
| 刪除 | 檔名右邊的 ×，或選取後按 Delete。通知裡的「復原」（Undo）可以救回，重新整理後就不行 |
| 下載 | 檔名與資料夾右邊的下載鈕；上方的下載鈕打包全部。多個檔案會成為 `.zip`，保留資料夾結構 |

匯入時只讀取 UTF-8 的 `.py`，略過 `.git`、`venv`、`node_modules`、`__pycache__` 等資料夾。
匯入的是複本，修改不會寫回原本的檔案。

### 全螢幕

預覽標題列右邊的按鈕。底色是黑的，畫布依原比例放到最大，滑桿等控制項留在畫布下方。
固定尺寸的畫布是直接放大；要完全填滿而且清晰，讓程式跟著視窗大小：

```python
def setup():
    createCanvas(windowWidth, windowHeight)

def windowResized():
    resizeCanvas(windowWidth, windowHeight)
```

### 發佈成網頁

預覽標題列的上傳鈕，或在檔案、分頁上按右鍵選「發佈成網頁」（Publish as a Web Page）。
`game.py` 會得到 `game.zip`，解壓縮後是：

```
game/
├── index.html
├── style.css          底色與文字顏色沿用當時的佈景主題
├── game.js            程式，連同它 import 的檔案
└── lib/
    ├── runtime.js     Python 語意的執行環境
    ├── fullscreen.js  有 canvas 時，右上角的全螢幕鈕
    ├── p5.js          用到 p5 才有
    └── p5.sound.js    用到聲音才有
```

直接點開 `index.html` 就能執行，也可以整個資料夾放到任何靜態網站。

- 圖片、音檔等要自己放進資料夾。直接從磁碟開啟時，瀏覽器可能不准讀取，這時請放到網站上。
- 兩個檔案用 `from … import …` 互相匯入時無法發佈，請把其中一個改成 `import 模組`。

## 使用瀏覽器 API

```python
from browser import document, window, WebSocket

async def load(e):
    res = await window.fetch("/api", method="POST")       # 關鍵字參數變成選項物件
    data = await res.json()
    document.querySelector("#out").textContent = data["name"]

document.querySelector("#btn").addEventListener("click", load, once=True)
ws = WebSocket("wss://example.com")                        # 大寫開頭的全域會自動加 new
```

- 從 `browser` 匯入不存在的名稱會在編譯時報錯並提示相近的名稱；頁面自行載入的函式庫用 `window.Chart` 取用。
- `must_query("#name", HTMLInputElement)` 取得元素，找不到或型別不符就丟出例外，省去檢查 `None`。
- `self.method` 當成 callback 時會自動綁定，而且每次取得的是同一個函式，可用於 `removeEventListener`。
- `to_js`／`from_js`（從 `browser` 匯入）在 dict 與 JS 物件之間轉換。原生函式的 dict 字面值引數會自動轉換。

## p5.js

```python
from p5 import *

def setup():
    createCanvas(400, 300)

def draw():
    background(220)
    circle(mouseX, mouseY, 40)
```

- `setup`、`draw`、`mousePressed`、`keyPressed` 等函式寫在主程式就會自動接上，名稱與 p5.js 相同。
- 使用 p5 2.x：沒有 `preload()`，改用 `async def setup():` 與 `img = await loadImage("a.png")`。
- `from p5 import *` 不會蓋掉 Python 內建的 `print`、`max`、`round`、`filter`、`set` 等；要用 p5 的版本時 `import p5` 後寫 `p5.filter(BLUR)`。
  `map` 兩種都能用：五個以上引數是 p5 的數值換算，否則是 Python 的 `map`。
- 向量可以用 `+`、`-`、`*`、`/` 運算，結果是新的向量；也可用 `import p5` 後的 `p5.Vector` 等類別。
- 聲音（p5.sound 0.4）不必另外匯入：`Oscillator`、`Envelope`、`Noise`、`FFT`、`Reverb`、`loadSound` 等都在 `p5` 裡，程式用到時才載入。
  瀏覽器規定使用者點過頁面才能發聲，所以在 `mousePressed` 裡先 `await userStartAudio()`。
  音檔用 `sound = await loadSound("a.mp3")`，找不到檔案會丟出例外。麥克風 `AudioIn` 在編輯器的預覽裡不能用，要放到自己的網頁（https 或 localhost）。
  舊版的 `MonoSynth`、`PolySynth`、`Part`、`SoundLoop` 等已被 p5.sound 移除。
- `web/p5.min.js`、`web/p5.sound.min.js` 是未修改的 p5.js 與 p5.sound，採 LGPL-2.1 授權（https://p5js.org）；`editor.js` 與發佈出來的網頁內也各包含一份，散布時請一併註明。

## 程式碼提示

型別由 `tools/gen-dom.mjs` 從 TypeScript 的 `lib.dom.d.ts` 產生，升級 `typescript` 後執行 `npm run gen` 即可更新。

- **VS Code**：安裝 Python 與 Pylance 擴充功能，打開這個資料夾即可（設定在 `pyrightconfig.json`）。
  用在其他專案時，複製 `typings/` 與 `pyrightconfig.json`。
- **網頁編輯器**：成員、事件名稱、標籤名稱、選項關鍵字的補全，自動加入 `from browser import`，滑鼠停留看說明。
  它只做輕量推導，不檢查型別錯誤；完整檢查請用 VS Code 或 `npm run check`。
- 名稱是 Python 關鍵字的成員（如 `from`）不在提示裡，用 `getattr(obj, "from")`。

## 命令列

```sh
node cli.mjs main.py -o dist
```

編譯 `main.py` 與它匯入的檔案，連同需要的執行環境（以及 p5.js、p5.sound）放進 `dist/`，並附上 source map。
輸出是 ES module，要由自己的網頁用 `<script type="module">` 載入，而且需要網頁伺服器；
要能直接點開的網頁，請用編輯器的「發佈成網頁」。範例見 `examples/todo/`、`examples/p5/`。

## 開發

```sh
npm install
npm run build           # 全部重建：型別資料、wasm、編輯器
npm run build:editor    # 只重建 web/editor.js
npm test                # 需要 python3 與 Playwright 的 Chromium；有裝 Chrome 時也會一起測
npm run check           # 用 Pyright 檢查型別（test/types/bad.py 是故意寫錯的）
npm run serve           # http://127.0.0.1:8022/ 編輯器，/examples/todo/ 待辦清單；只供開發時使用
```

重建 wasm 需要 Rust 的 `wasm32-unknown-unknown` target。若連結時出現 Xcode 授權訊息，
可同意授權，或改用 Command Line Tools：`export DEVELOPER_DIR=/Library/Developer/CommandLineTools`。

`web/editor.js` 是打包出來的，請勿手改。改了 `web/` 裡的 `*.js`、`publish/`、`samples/` 或型別資料後，執行 `npm run build:editor`；
`web/index.html` 與 `web/editor.css` 改了直接生效。

| 位置 | 內容 |
|---|---|
| `index.html` | 開場動畫。主題顏色是從 `web/editor.css` 複製的，測試會核對兩邊相同 |
| `web/index.html`、`web/editor.css` | 編輯器的版面（固定文字在 `data-en`、`data-zh`）與外觀（主題顏色在開頭） |
| `web/editor.src.js` | 編輯器的程式，其餘文字寫成 `T(英文, 中文)` |
| `web/complete.js` | 程式碼提示的型別推導 |
| `web/publish/` | 發佈成網頁；全螢幕的程式與預覽共用 |
| `web/samples/` | 內建範例 |
| `web/runtime.js` | Python 語意的執行環境 |
| `web/p5.js`、`web/p5.sound.js` | 把 p5.js 與 p5.sound 接到 Python 程式 |
| `web/py2js.js` | wasm 載入器 |
| `src/compiler.rs`、`src/scope.rs`、`src/lib.rs` | 語法樹 → JS、作用域與型別推導、wasm 介面 |
| `vendor/p5.sound/` | p5.sound 0.4.2 的原始檔；`tools/p5-sound.mjs` 是手寫的型別，產生時會與它核對 |
| `test/cases/` | 同一份程式在 CPython 與 JS 各跑一次，輸出必須相同 |

以下是自動產生的，請勿手改：`typings/browser/__init__.pyi`、`web/dom.json`、`src/browser_names.txt`（`tools/gen-dom.mjs`），
以及 `typings/p5/__init__.pyi`、`web/p5.json`、`src/p5_names.txt`（`tools/gen-p5.mjs`）。

## 與 Python 不同之處

- JS 不分 `2.0` 與 `2`：`print(4 / 2)` 印出 `2`，`isinstance(2.0, int)` 為真。
- 整數只在 2**53 以內精確；加減乘超過時不會報錯。
- 讀取不存在的屬性得到 `undefined`（視同 `None`），不會丟 `AttributeError`。
- 少傳必要參數不會報錯。
- 字串長度與索引以 UTF-16 計，emoji 算 2。
- 型別標註會被採信，用來產生較簡潔的程式；標錯可能得到錯誤結果。
- 呼叫 `async` 函式會立即開始執行；`asyncio.run` 只回傳 Promise。
- 執行期例外的訊息文字不一定與 CPython 相同。

## 不支援（編譯時報錯）

多重繼承、metaclass、繼承內建型別（`list`、`dict` 等）、`bytes`、複數、`except*`、`from p5` 以外的 `import *`、
方法上的自訂 decorator、巢狀函式內的 `super()`、表列以外的標準函式庫。

標準函式庫目前有部分的 `math`、`json`、`random`、`time`、`asyncio`、`functools`、`collections`、`dataclasses`、`typing`。
