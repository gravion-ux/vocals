"""Short DiffSinger inference test (Route 1 proof).

Renders Twinkle Twinkle first line in Chinese (Opencpop model is
Chinese-only) through openvpi/DiffSinger v1.7.0 + 0218 velocity model
+ NSF-HiFiGAN vocoder, CPU only. Run from code-v17/ with the venv:
  PYTHONPATH=. ../venv/bin/python ../test_infer.py
"""
import sys

sys.argv = [
    "test_infer.py",
    "--config", "checkpoints/0218_opencpop_ds1000_velocity/config.yaml",
    "--exp_name", "0218_opencpop_ds1000_velocity",
    "--hparams",
    "vocoder_ckpt=checkpoints/nsf_hifigan_44.1k_hop512_128bin_2024.02/model.ckpt",
]

from inference.ds_cascade import DiffSingerCascadeInfer  # noqa: E402

NOTE_FREQ = {"C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23,
             "G4": 392.00, "A4": 440.00, "rest": None}
_NOTES = "rest C4 C4 C4 C4 G4 G4 G4 G4 A4 A4 A4 A4 G4 G4 rest F4 F4 F4 F4 E4 E4 E4 E4 D4 D4 D4 D4 C4 C4".split()
_DURS = [float(x) for x in
         "1 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.375 0.375 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.375 0.375".split()]


def _f0_seq(timestep=0.01):
    """Manual F0 curve (Hz) from the note timeline.

    The 0218 model was trained with use_midi=false, so the diffusion
    frontend is ParameterEncoder and needs an explicit F0 curve —
    'automatic pitch' leaves it None and crashes.
    """
    vals, last = [], 261.63
    for note, dur in zip(_NOTES, _DURS):
        f = NOTE_FREQ[note]
        if f is not None:
            last = f
        n = max(1, int(round(dur / timestep)))
        vals += [f"{last:.2f}"] * n
    return " ".join(vals)


INP = {
    # Phoneme mode: ds_cascade word mode omits velocity/gender keys
    # (upstream bug) — phoneme mode sets them all.
    "text": "SP 一 闪 一 闪 亮 晶 晶 SP 满 天 都 是 小 星 星",
    "ph_seq": "SP y i sh an y i sh an l iang j ing j ing SP m an t ian d ou sh i x iao x ing x ing",
    "note_seq": "rest C4 C4 C4 C4 G4 G4 G4 G4 A4 A4 A4 A4 G4 G4 rest F4 F4 F4 F4 E4 E4 E4 E4 D4 D4 D4 D4 C4 C4",
    "note_dur_seq": "1 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.375 0.375 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.375 0.375",
    "is_slur_seq": "0 " * 29 + "0",
    "f0_timestep": 0.01,
    "f0_seq": _f0_seq(),
    "gender": None,
    "velocity": None,
    "ph_dur": "1 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.375 0.375 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.25 0.375 0.375",
    "input_type": "phoneme",
}

if __name__ == "__main__":
    import time

    t0 = time.time()
    DiffSingerCascadeInfer.example_run(
        INP, target="infer_out/twinkle_test_2026-12-11.wav"
    )
    print(f"| test render done in {time.time() - t0:.1f}s")
