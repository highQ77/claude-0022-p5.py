import p5
from p5 import *

WAV = "data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAosDW4uLWv6F/XD4oHR0qQF+Bo8HX4uLVvp99Wz0oHR4qQmCDpcLY4+HUvZ57WTwnHB4rQ2KFpsTZ4+HTu5x6WDsmHB4sRGSGqMXZ4+DSupt4VjklHB8tRmWIqsba4+DRuZl2VTglHB8uR2eKq8fb4+DQt5d1UzckHCAvSWiLrcjb49/PtpZzUjYjHCAwSmqNrsrc49/OtJRxUDUjHCExS2yPsMvd497Ns5JwTzQiHCEyTW2Qsczd497MsZFuTTMhHCIzTm+Sss3e493LsI9sTDIhHCI0UHGUtM7e49zKr41rSjEgHCM2UXKVtc/f49zJrYxpSTAgHCQ3U3SXt9Df49vIrIpnSC8fHCQ4VHaYuNHg49rGqohmRi4fHCU5VneautLg49rFqYdkRS0eHCY6V3mcu9Ph49nEp4ViQyweHCc8WXudvNTh49jDpYNhQiseHCc9WnyfvtXh4tfCpIJfQSodHSg+XH6gv9bi4tfAooBePykdHSk/XoCiwNbi4ta/oX5cPigdHSpBX4Gkwdfi4tW+n31bPScdHitCYYOlw9jj4dS8nntZPCccHixDYoWnxNnj4dO7nHlXOiYcHixFZIeoxdrj4NK6mnhWOSUcHy1GZoiqxtrj4NG4mXZUOCQcHy5HZ4qryNvj4NC3l3RTNyQcIC9JaYytydzj38+2lXNRNiMcIDBKao2uytzj3860lHFQNSIcITFMbI+wy93j3s2zkm9ONCIcITNNbpGxzN3j3cyxkG5NMiEcIjRPb5Kzzd7j3cuwj2xMMSEcIjVQcZS0zt/j3MqujWpKMCAcIzZRc5W2z9/j3Mmti2lJLyAcJDdTdJe30ODj28erimdHLh8cJDhUdpm40eDj2saqiGVGLR8cJTlWeJq60uDj2cWohmRFLB4cJjtYeZy70+Hj2cSnhWJDKx4cJzxZe5681OHj2MOlg2FCKx4dJz1bfZ++1eLi18GkgV9BKh0dKD5cfqG/1uLi1sCigF0/KR0dKUBegKLA1+Li1r+gflw+KB0dKkFfgqTC1+Lh1b2ffFo9JxweK0Jhg6bD2OPh1Lydew=="
heard = False

async def setup():
    global osc, fft, meter, sound
    createCanvas(200, 100)
    osc = p5.Oscillator(440, "square")
    fft = FFT(64)
    fft.setInput(osc)
    meter = Amplitude()
    meter.setInput(osc)
    sound = await loadSound(WAV)
    print("loaded", round(sound.duration(), 2), isinstance(sound, SoundFile))
    try:
        await loadSound("data:text/plain,nothing")
    except Exception as e:
        print("failed", str(e)[:21])
    print("silent", max(fft.analyze()) < 0.001, len(fft.waveform()))
    print("ready")

def draw():
    global heard
    if osc.started and not heard and max(fft.analyze()) > 0.01 and meter.getLevel() > 0.01 and max(fft.waveform()) > 0.01:
        heard = True
        print("heard", min(fft.waveform()) < 0)
        sound.onended(lambda: print("ended", sound.isPlaying()))
        sound.play()

async def mousePressed():
    await userStartAudio()
    osc.freq("A4")
    osc.start()
    osc.amp(0.2, 0.05)
    AudioIn().start()  # no microphone in the sandbox, but no crash either
