# Study for five agentic phones and distributed inference — architecture overview

Project: `agentic-smart-phone-choir` (code not public)

## Purpose

*Study for five agentic phones and distributed inference* is a live electronic performance for five repurposed Android phones. Each phone
is at once a singer and an instrument: an AI voice that writes and sings its own lines, and a small
synthesizer that plays drums, basses, drones and songs. A performer conducts the ensemble live from a MIDI
controller, moving between *palettes* — sections that each define how the choir sounds, speaks and looks.

Everything runs locally: the language model and speech recognition run on one laptop, the phones synthesize
their own audio, and no cloud service is involved. Three Raspberry Pi screens from the
[Technocompost](technocompost_architecture_en.html) installation mirror the choir's colours, glitches and
game.

## Hardware

| Component | Role |
|---|---|
| 5× Android phones (`choir-00` … `choir-04`), rooted, running Termux | One voice and one instrument each, with their own speaker, screen and microphone |
| Laptop | Runs the conductor programs, the local language model (LM Studio) and speech recognition (Whisper) |
| Korg nanoKONTROL2 | The performer's controller: 8 strips of fader, knob and S/M/R buttons, plus transport buttons |
| 3× Raspberry Pi 4 screens | The Technocompost displays, listening to the choir's messages |
| A local router | One LAN for everything; all messages are UDP broadcasts |

## Overall architecture

All devices share one message bus: **OSC over UDP broadcast**. Nothing is addressed to a single machine; every
program hears every message and keeps what concerns it.

- **The laptop** sends the shared clock (beats), the current palette, the controller's moves, and a
  **heartbeat every 4 s** that repeats the whole state, so a phone that restarts mid-show catches up within
  seconds.
- **The phones** announce what they sing, their status and their glitches; the other phones, the board and the
  Pi screens react to it.
- **The Pi screens** only listen: palette colours, glitch geometry, the game arena, the "HAL" eye.

```
nanoKONTROL2 → [laptop: midi.py, LM Studio, listener, board, spacewar]
                         ↕  OSC over UDP broadcast (clock, palettes, controls, heartbeat)
     [choir-00] [choir-01] [choir-02] [choir-03] [choir-04]      → Pi screens listen
```

## On the laptop

`show.sh` starts everything in one tmux session and keeps each program running (one Ctrl-C restarts a
program, two stop it).

| Program | Role |
|---|---|
| `midi.py` | Reads the nanoKONTROL2, runs the shared clock, sends palettes and controls, the heartbeat, a controller looper, and the drum lab |
| LM Studio | A small local language model (Qwen 3.5, 4B) that writes every sung line and verse |
| `listener.py` | Hears the room through the phones' microphones and transcribes it with Whisper, so the choir can answer people |
| `board.py` | Every phone's face side by side, for a projector |
| `monitor.py` | The bus as text; the operator can type to the choir |
| `spacewar.py` | The referee of the Spacewar! palette, where the phones pilot ships |

## On each phone

Four programs run in Termux, each in its own restarting loop:

| Program | Role |
|---|---|
| `synth.py` | The instrument: a synthesizer written with numpy/scipy, streamed to the speaker in 11.6 ms blocks. Drum machine with six kits, a glitch engine (BREAK), songs, drones. Sounds are built in a background thread, never in the audio path, and the audio runs on the phone's fast CPU cores |
| `agent.py` | The voice: asks the laptop's model for a line in its persona's voice, checks it (repeats, refusals, a private word filter), renders it with eSpeak and hands it to the synth |
| `face.py` | The screen: the palette's colours, breathing, karaoke of the sung words, text-mangling glitches, Spacewar! cockpits |
| `ear.py` | The microphone, streamed to the laptop only in palettes that listen |

### One sung turn

1. **Context:** the palette, the clock and what the other phones just sang arrive on the bus.
2. **Ask:** `agent.py` asks LM Studio for one short line in its persona's voice. The call runs aside, so the
   phone keeps obeying the controller while the model thinks; a late answer is dropped.
3. **Check:** repeats, refusals, overlong text and filtered words are rejected.
4. **Render:** eSpeak turns the line into audio in the persona's voice.
5. **Play:** `synth.py` sings it on the beat, coloured by the palette, while `face.py` shows the words. The
   other phones hear it, and the next turn begins.

## Palettes

A palette is one entry of `score.json`: the drums or drones, the voices' behaviour, the colours, the phrases.
The performer steps through them on the controller.

| Palette | Character |
|---|---|
| Tuning | Sweeping sines; also the **drum lab** (below) |
| Midnight, Daisy | Songs sung by the five phones; Daisy has written verses, hostile verses and a "HAL" mode |
| Vampire | A drum machine with 13 colour moods |
| Ceremony | Polyrhythmic drums and basslines |
| Spacewar! | A game: the phones pilot ships, the laptop referees, the Pi screens show the arena |

Experimental palettes are kept alongside (conversation, chant, karaoke, ringtones…).

## The drum lab

Every drum sound is described as data: an engine (kick, floor tom, FM bass, cowbell, clap, hi-hat… 22 in all)
with up to eight parameters. In the Tuning palette, pressing S on a strip opens that phone's drum voice: knob 1
picks the engine, the eight faders shape it, R plays it, and a 2-second hold saves it to a kit file that every
phone loads. The same menu chooses what each voice's fader does in performance (pitch, decay, tone, rhythm…)
and a scale for the kit, among 57 scales from many traditions: Western modes, pentatonics, Chinese, Japanese,
Indian thaats, Arabic maqam with quarter tones, gamelan, Ethiopian qenet, and more — traditional tunings
labelled as approximations, with their sources.

## Reliability

A live show leaves no room for a restart, so the system is built to keep playing:

- Every program survives a malformed message, a network drop or an odd model reply.
- Restarted phones and controller programs recover the full state from the heartbeat.
- About thirty offline test files run before every deploy: drum fingerprints that prove a refactor changed no
  sample, fuzzed messages, simulated network drops, accelerated hours-long memory soaks.
- Each phone logs its slowest audio block every 10 seconds; logs are capped in size.

## Typical usage

```bash
scripts/host/show.sh                # start the laptop side (tmux session) and show the monitor
scripts/host/deploy-phones.sh       # tests, then copy to the five phones, restart and check each one
tests/run.sh quick                  # the offline tests (full: tests/run.sh)
```

A new phone is set up with `scripts/host/provision-phone.sh` (from the laptop) and
`scripts/phone/setup-termux.sh` (on the phone).
