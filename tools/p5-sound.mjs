// Signatures of p5.sound 0.4.2, written by hand: the library documents its types only loosely.
// gen-p5.mjs checks that this lists exactly the classes and methods the library has.
const wave = `Literal["sine", "triangle", "sawtooth", "square"]`, filter = `Literal["lowpass", "highpass", "bandpass", "lowshelf", "highshelf", "notch", "allpass", "peaking"]`, noise = `Literal["white", "pink", "brown"]`;
const node = "destination: SoundNode | Any", F = "_float";
/** name: { b: base, new: parameters, m: { method: [parameters, result] } }; amp() is listed where it works. */
export const classes = {
  SoundNode: { real: "p5soundNode", m: { connect: [node], disconnect: [""], setInput: ["source: SoundNode | Any"], getNode: ["", "Any"] } },
  SoundSource: { real: "p5soundSource", b: "SoundNode", props: { started: "_bool" }, m: { start: [""], stop: [""], amp: [`value: ${F} | SoundNode, rampTime: ${F} = 0.1`] } },
  SoundEffect: { real: "p5soundMixEffect", b: "SoundNode", m: { wet: [`amount: ${F} = ...`, "Any"] } },
  Oscillator: { b: "SoundSource", new: `frequency: ${F} = 440, type: ${wave} = "sine"`, m: { freq: [`f: ${F} | _str, rampTime: ${F} = 0`], phase: [`p: ${F}`], setType: [`t: ${wave}`] } },
  SinOsc: { b: "Oscillator", new: `frequency: ${F} = 440` }, TriOsc: { b: "Oscillator", new: `frequency: ${F} = 440` },
  SawOsc: { b: "Oscillator", new: `frequency: ${F} = 440` }, SqrOsc: { b: "Oscillator", new: `frequency: ${F} = 440` },
  Noise: { b: "SoundSource", new: `type: ${noise} = "white"`, m: { type: [`t: ${noise}`] } },
  Envelope: { b: "SoundNode", new: `attack: ${F} = 0.1, decay: ${F} = 0.12, sustain: ${F} = 0.1, release: ${F} = 0.2`, m: { play: [""], triggerAttack: [""], triggerRelease: [""], setADSR: [`attack: ${F}, decay: ${F}, sustain: ${F}, release: ${F}`], attackTime: [`value: ${F}`], releaseTime: [`value: ${F}`] } },
  SoundFile: { b: "SoundSource", new: "path: _str = ..., successCallback: Callable[[], _object] = ...", m: {
    playMode: [`mode: Literal["sustain", "restart", "untilDone"]`], start: [""], play: [""], stop: [""], pause: [""], loop: ["value: _bool = True"], loopPoints: [`startTime: ${F} = 0, duration: ${F} = ...`],
    setPath: ["path: _str, successCallback: Callable[[], _object] = ..."], rate: [`value: ${F} = 1`], duration: ["", F], sampleRate: ["", F], jump: [`value: ${F}`], isPlaying: ["", "_bool"], isLooping: ["", "_bool"], onended: ["callback: Callable[[], _object]"], frames: ["", "_int"], channels: ["", "_int"] } },
  AudioIn: { b: "SoundSource", new: "", m: { start: [""], stop: [""] } },
  FFT: { b: "SoundNode", new: "fftSize: _int = 32", m: { analyze: ["", "Sequence[_float]"], waveform: ["", "Sequence[_float]"] } },
  Amplitude: { b: "SoundNode", new: `smoothing: ${F} = 0`, m: { setInput: ["input: SoundNode | Any"], getLevel: ["", F], smooth: [`s: ${F}`] } },
  Gain: { b: "SoundNode", new: `decibels: ${F} = 1`, m: { amp: [`value: ${F}, rampTime: ${F} = 0.1`] } },
  Delay: { b: "SoundEffect", new: `delayTime: ${F} = 0.25, feedback: ${F} = 0.2`, m: { delayTime: [`value: ${F}, rampTime: ${F} = 0.1`], feedback: [`value: ${F}`], process: [`input: SoundNode | Any, delayTime: ${F} = ..., feedback: ${F} = ...`] } },
  Reverb: { b: "SoundEffect", new: `decayTime: ${F} = 10`, m: { set: [`t: ${F}`] } },
  Biquad: { b: "SoundNode", new: `cutoff: ${F} = 800, type: ${filter} = "lowpass"`, m: { res: [`r: ${F}`], gain: [`g: ${F}`], setType: [`t: ${filter}`], freq: [`f: ${F}`] } },
  LowPass: { b: "Biquad", new: `frequency: ${F} = 800` }, HighPass: { b: "Biquad", new: `frequency: ${F} = 800` }, BandPass: { b: "Biquad", new: `frequency: ${F} = 800` },
  PitchShifter: { b: "SoundNode", new: `semitones: ${F} = 1`, m: { shift: [`value: ${F}`] } },
  Panner: { b: "SoundNode", new: `amount: ${F} = 0`, m: { pan: [`amount: ${F} | SoundNode`] } },
  Panner3D: { b: "SoundNode", new: "", m: { process: ["input: SoundNode | Any"], set: [`x: ${F}, y: ${F}, z: ${F}`], setFalloff: [`rolloffFactor: ${F}, maxDistance: ${F}`], maxDist: [`d: ${F}`], rolloff: [`r: ${F}`], positionX: [`p: ${F}`], positionY: [`p: ${F}`], positionZ: [`p: ${F}`] } },
};
export const functions = {
  loadSound: ["path: _str", "Awaitable[SoundFile]", "Loads a sound file. Use it with await in async def setup()."],
  userStartAudio: ["", "Awaitable[None]", "Starts audio; browsers allow it only after a click or key press."],
  userStopAudio: ["", "Awaitable[None]", "Pauses all audio."],
  getAudioContext: ["", "Any", "The audio context that all sounds use."],
  setAudioContext: ["context: Any", "None", "Use another audio context."],
};
