// p5.sound for compiled Python. p5.sound.min.js is the unmodified library (LGPL-2.1, includes Tone.js, MIT).
// It is a classic script that adds to a global p5.
import { $p5, P5 } from "./p5.js";

globalThis.p5 = P5;
globalThis.TONE_SILENCE_LOGGING = true; // no version banner in the console
await import("./p5.sound.min.js");
globalThis.userStartAudio ??= P5.prototype.userStartAudio; // AudioIn expects it to be global
// The library's own version never settles when a file cannot be loaded.
P5.prototype.loadSound = async function (path) {
  const sound = new P5.SoundFile();
  try { await sound.node.load(encodeURI(path)); } catch (e) { throw new Error(`loadSound: cannot load '${String(path).slice(0, 100)}' (${e?.message || "unknown format"})`); }
  return sound;
};
$p5.$adopt();
