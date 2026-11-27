"""Offline voice generator: Piper TTS + ffmpeg character processing -> src/assets/voice/<lang>/<id>.mp3
usage: python3 tools/gen_voice.py [only-id ...]
Needs: pip install piper-tts imageio-ffmpeg ; voices in /tmp/models (python3 -m piper.download_voices)."""
import json, re, subprocess, sys, wave, os
from piper import PiperVoice, SynthesisConfig
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
M = "/tmp/models/"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
lines = json.load(open("/tmp/gen/old.json"))
lines.update({k: v for k, v in json.load(open(ROOT + "/src/game/flashbackLines.json")).items()})

def pitch(semi):  # keep duration, shift pitch
    f = 2 ** (semi / 12)
    return f"asetrate=SR*{f:.4f},aresample=SR,atempo={1/f:.4f}"

# role -> (voice per language, tts length_scale, ffmpeg chain, noise amount)
ROLES = {
  "narr":  ({"ru": "ru_RU-denis-medium", "en": "en_US-ryan-high"}, 1.08,
            "highpass=f=70,equalizer=f=200:t=q:w=1:g=2.5,acompressor=threshold=-20dB:ratio=3,aecho=0.8:0.85:70:0.14", 0),
  "news":  ({"ru": "ru_RU-dmitri-medium", "en": "en_GB-alan-medium"}, 1.0,
            "highpass=f=350,lowpass=f=3600,acompressor=threshold=-18dB:ratio=4,acrusher=bits=11:mode=lin:mix=0.25,aecho=0.7:0.6:25:0.2", 0.006),
  "pa":    ({"ru": "ru_RU-irina-medium", "en": "en_US-amy-medium"}, 1.0,
            "highpass=f=500,lowpass=f=3000,asoftclip=type=tanh,aecho=0.7:0.6:160|330:0.4|0.22,acrusher=bits=10:mode=lin:mix=0.2", 0.01),
  "tommy": ({"ru": "ru_RU-irina-medium", "en": "en_US-lessac-high"}, 0.93,
            "PITCH5,highpass=f=200,acompressor=threshold=-20dB:ratio=3", 0),
  "tommy_muffled": ({"ru": "ru_RU-irina-medium", "en": "en_US-lessac-high"}, 0.85,
            "PITCH5,lowpass=f=1100,aecho=0.8:0.8:25|50:0.5|0.3,acrusher=bits=10:mix=0.2", 0.004),
  "mitch": ({"ru": "ru_RU-ruslan-medium", "en": "en_US-joe-medium"}, 1.0,
            "highpass=f=80,equalizer=f=160:t=q:w=1:g=3,acompressor=threshold=-18dB:ratio=3,aecho=0.8:0.85:55:0.15", 0),
  "ghost": ({"ru": "ru_RU-ruslan-medium", "en": "en_US-joe-medium"}, 1.2,
            "PITCHm1,highpass=f=110,tremolo=f=4.5:d=0.12,aecho=0.8:0.9:130|260|420:0.45|0.3|0.2,lowpass=f=6000", 0.003),
  "phone": ({"ru": "ru_RU-ruslan-medium", "en": "en_US-joe-medium"}, 1.15,
            "highpass=f=380,lowpass=f=3000,acrusher=bits=8:mode=lin:mix=0.5,vibrato=f=0.7:d=0.05,aecho=0.8:0.7:35:0.2", 0.02),
  "tape":  ({"ru": "ru_RU-ruslan-medium", "en": "en_US-joe-medium"}, 1.12,
            "highpass=f=300,lowpass=f=3400,acrusher=bits=8:mode=lin:mix=0.55,vibrato=f=0.9:d=0.09,tremolo=f=0.4:d=0.2", 0.03),
  "bear":  ({"ru": "ru_RU-dmitri-medium", "en": "en_GB-alan-medium"}, 1.22,
            "PITCHm4,acrusher=bits=9:mode=lin:mix=0.45,vibrato=f=5.5:d=0.12,aecho=0.85:0.85:30|70:0.5|0.3,highpass=f=90,acompressor=threshold=-18dB:ratio=4", 0.004),
  "bearday": ({"ru": "ru_RU-dmitri-medium", "en": "en_GB-alan-medium"}, 1.0,
            "PITCHm2,highpass=f=100,equalizer=f=2500:t=q:w=1:g=2,aecho=0.8:0.8:45:0.12", 0),
}

voices = {}
def voice(name):
    if name not in voices: voices[name] = PiperVoice.load(M + name + ".onnx")
    return voices[name]

def clean(t):
    t = re.sub(r"\*[^*]*\*", " … ", t)
    return t.replace("…", "...").strip()

def dur(path):
    with wave.open(path) as w: return w.getnframes() / w.getframerate()

only = set(sys.argv[1:])
for id, l in lines.items():
    if only and id not in only: continue
    role = ROLES[l["who"]]
    for lang in ("ru", "en"):
        name, ls, chain, noise = role[0][lang], role[1], role[2], role[3]
        wav = f"/tmp/gen/{lang}_{id}.wav"
        v = voice(name)
        with wave.open(wav, "wb") as w:
            v.synthesize_wav(clean(l[lang]), w, syn_config=SynthesisConfig(length_scale=ls, noise_scale=0.75, noise_w_scale=0.9))
        sr = v.config.sample_rate
        chain = chain.replace("PITCH5", pitch(5.5)).replace("PITCHm1", pitch(-1.5)).replace("PITCHm4", pitch(-4)).replace("PITCHm2", pitch(-2)).replace("SR", str(sr))
        d = dur(wav) + 0.6
        out = f"{ROOT}/src/assets/voice/{lang}/{id}.mp3"
        fc = f"[0:a]apad=pad_dur=0.5,{chain}[v]"
        if noise:
            fc += f";anoisesrc=color=pink:amplitude={noise}:duration={d:.2f}:sample_rate={sr}[n];[v][n]amix=inputs=2:duration=first:normalize=0[m]"
            last = "m"
        else: last = "v"
        fc += f";[{last}]loudnorm=I=-15:TP=-1.5:LRA=9,alimiter=limit=0.95[o]"
        r = subprocess.run([FF, "-y", "-loglevel", "error", "-i", wav, "-filter_complex", fc, "-map", "[o]", "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "36k", out])
        if r.returncode: print("FAIL", lang, id)
        os.remove(wav)
    print("ok", id, flush=True)
