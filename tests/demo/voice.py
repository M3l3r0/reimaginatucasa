"""Genera la locución del vídeo demo con Kokoro (TTS neuronal local) y una música de fondo suave.

Uso: python voice.py <carpeta_salida> <kokoro.onnx> <voices.bin> [voz]
Crea <salida>/<escena>.wav, <salida>/music.wav y <salida>/voice.json con las duraciones.
"""
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

# Grafías fonéticas: "Re-imagina" (sin diptongo) y "yapandi" (no "xapandi").
LINES = {
    "intro_a": "¿Te encanta un piso… pero no cómo está decorado?",
    "intro_b": "Te presentamos: Re-imagina tu casa.",
    "auto": "Navega por Idealista como siempre. La inteligencia artificial redecora cada foto al instante, respetando paredes, ventanas y luz.",
    "compare": "Desliza, y compara el antes y el después.",
    "style": "¿Nórdico, yapandi, mediterráneo? Elige tu estilo, y toda la casa se transforma.",
    "toggle": "Original, o decorada. Con un solo clic.",
    "end": "Re-imagina tu casa. Imagina tu próxima casa antes de visitarla. Pruébala hoy.",
}

SR = 24000


def music(seconds: float, sr: int = 44100) -> np.ndarray:
    """Pad cálido de acordes (Cmaj7 · Am7 · Fmaj7 · G6) con un arpegio suave."""
    t = np.arange(int(seconds * sr)) / sr
    out = np.zeros((len(t), 2))
    chords = [[48, 55, 64, 71], [45, 52, 60, 67], [41, 48, 57, 64], [43, 50, 59, 64]]
    bar = 2.4  # segundos por acorde
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    for i in range(int(seconds / bar) + 1):
        start = int(i * bar * sr)
        n = min(int(bar * 1.25 * sr), len(t) - start)
        if n <= 0:
            break
        tt = np.arange(n) / sr
        env = np.minimum(1, tt / 0.6) * np.minimum(1, (bar * 1.25 - tt) / 0.7)
        notes = chords[i % 4]
        for j, m in enumerate(notes):
            f = hz(m)
            tone = 0.6 * np.sin(2 * np.pi * f * tt) + 0.25 * np.sin(2 * np.pi * 2 * f * tt + 0.3) + 0.1 * np.sin(2 * np.pi * 3 * f * tt)
            tone *= 1 + 0.004 * np.sin(2 * np.pi * 0.3 * tt + j)  # leve vibrato
            pan = 0.35 + 0.1 * j
            out[start:start + n, 0] += tone * env * (1 - pan) * 0.12
            out[start:start + n, 1] += tone * env * pan * 0.12
        # arpegio: corcheas
        step = bar / 8
        for k in range(8):
            s = start + int(k * step * sr)
            m = notes[[0, 2, 1, 3, 2, 3, 1, 2][k]] + 12
            ln = min(int(0.9 * sr), len(t) - s)
            if ln <= 0:
                continue
            tt2 = np.arange(ln) / sr
            pl = np.sin(2 * np.pi * hz(m) * tt2) * np.exp(-tt2 * 5) * 0.07
            out[s:s + ln, 0] += pl * (0.7 if k % 2 else 0.3)
            out[s:s + ln, 1] += pl * (0.3 if k % 2 else 0.7)
    # filtro paso bajo simple + normalización + fundidos
    a = 0.18
    for ch in range(2):
        y = out[:, ch]
        z = np.empty_like(y)
        acc = 0.0
        for idx in range(len(y)):
            acc += a * (y[idx] - acc)
            z[idx] = acc
        out[:, ch] = z
    out /= np.max(np.abs(out)) + 1e-9
    fade_in, fade_out = int(0.8 * sr), int(2.0 * sr)
    out[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
    out[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None]
    return (out * 0.7).astype(np.float32)


def main():
    out_dir, model, voices = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    voice = sys.argv[4] if len(sys.argv) > 4 else "ef_dora"
    out_dir.mkdir(parents=True, exist_ok=True)
    k = Kokoro(model, voices)
    durations = {}
    for name, text in LINES.items():
        samples, sr = k.create(text, voice=voice, speed=1.06, lang="es")
        # recorta silencios de los extremos y deja 60 ms de margen
        idx = np.where(np.abs(samples) > 0.01)[0]
        if len(idx):
            samples = samples[max(0, idx[0] - int(0.06 * sr)): idx[-1] + int(0.06 * sr)]
        sf.write(out_dir / f"{name}.wav", samples, sr)
        durations[name] = round(len(samples) / sr, 3)
        print(f"{name}: {durations[name]} s")
    (out_dir / "voice.json").write_text(json.dumps({"voice": voice, "durations": durations, "lines": LINES}, ensure_ascii=False, indent=2))
    if len(sys.argv) > 5:
        sf.write(out_dir / "music.wav", music(float(sys.argv[5])), 44100)


if __name__ == "__main__":
    main()
