# Phase 5 — Electrical Schematic (Proof of Concept)

This documents a PoC wiring plan for driving the real arm described in the
URDF: an ESP32 microcontroller (built-in Wi-Fi, satisfying "remotely
controlled over Wi-Fi") driving 7 servo motors — one per actuated joint,
including `stylus_pitch` (the URDF's 7th joint, beyond the base "6-DOF"
description — called out explicitly so it isn't mistaken for an error).

The Wokwi diagram — [`wokwi/diagram.json`](./wokwi/diagram.json), lints
clean with `wokwi-cli lint` — captures the **signal topology**: which GPIO
drives which servo. Wokwi doesn't model current draw or brownout, so it
can't validate the power stage; that part is reasoned through below instead
of simulated.

## 1. Why this topology

**Microcontroller: ESP32 dev board.** Needs Wi-Fi per the spec, has enough
PWM-capable GPIOs to drive all 7 joints without a separate PWM driver chip
(its LEDC peripheral supports up to 16 independent hardware PWM channels —
plenty of headroom, no software bit-banging jitter).

**No separate PCA9685 driver in this PoC.** A 16-channel I2C PWM driver is
the more common choice for a build with more actuators or where every GPIO
is already spoken for, but for 7 channels the ESP32's own hardware PWM is
simpler (fewer parts, one less I2C bus to debug) and entirely adequate.
Flagged here as the first upgrade if channel count grows.

**Servos are NOT powered from the ESP32 board's onboard regulator.** This
is the one non-negotiable part of the design. A single small hobby servo
can stall at 500mA–2.5A; seven of them under simultaneous load can spike
well past what the ESP32 dev board's onboard AMS1117/similar regulator (or
a USB port) is rated for. Powering servos from the board's 5V pin is the
single most common way to brown out an ESP32 mid-motion — the classic
symptom is the board silently resetting the instant multiple servos move
together. Servo power comes from a dedicated external supply instead.

## 2. Power architecture

```
                 ┌────────────────────────┐
  External       │   5–6V, 10A+ supply    │
  servo power ───┤  (bench PSU or 4x AA /  │
  rail            │   2S Li-ion + buck)    │
                 └───────────┬────────────┘
                              │ V+
              ┌───────────────┼────────────────┐
              │               │                │   ... (7 servos total)
           servo_j1        servo_j2         servo_j3
              │               │                │
              └───────────────┴────────────────┘
                              │ GND (common)
                              │
                        ┌─────┴─────┐
                        │   ESP32   │── USB / separate 5V-in for logic power
                        │  (GND tied │
                        │  to rail) │
                        └───────────┘
```

- **Servo power rail:** dedicated 5–6V supply, sized for worst case —
  budget ~1.5A continuous per servo under load, 7 servos ⇒ size the supply
  for ≥10A. A bench PSU is simplest for a PoC; a 2-cell Li-ion pack through
  a buck converter set to 6V is the portable equivalent.
- **Common ground is mandatory.** The servo rail's GND and the ESP32's GND
  must be tied together even though their positive rails are separate —
  without a shared ground reference, the PWM signal has no valid voltage
  reference at the servo and motion will be erratic or absent.
- **ESP32 logic power** comes from its own USB or a 5V input pin, kept
  independent of the high-current servo rail so a servo current spike can't
  brown out the microcontroller mid-command.
- **Decoupling:** a ≥1000µF electrolytic capacitor across the servo rail's
  V+/GND, placed close to the servo power distribution point, absorbs the
  current spikes from simultaneous servo starts that a PSU's own regulation
  loop is too slow to catch.
- **Recommended, not built here:** an inline switch or E-stop on the servo
  rail only (never on ESP32 logic power) so the arm can be de-energized
  without losing the Wi-Fi link or wiping controller state — useful during
  bring-up when a bad IK solution could otherwise slam a joint into a limit
  repeatedly.

## 3. Pin-mapping table

| Joint (URDF name) | Function | ESP32 GPIO | Servo pin | Notes |
|---|---|---|---|---|
| `joint_1` | base yaw | GPIO13 | PWM | hardware LEDC channel |
| `joint_2` | shoulder pitch | GPIO12 | PWM | strapping-safe, confirmed low at boot |
| `joint_3` | elbow pitch | GPIO14 | PWM | |
| `joint_4` | forearm roll | GPIO27 | PWM | |
| `joint_5` | wrist pitch | GPIO26 | PWM | |
| `joint_6` | tool roll | GPIO25 | PWM | |
| `stylus_pitch` | stylus pitch (7th joint) | GPIO33 | PWM | input-only pins (34–39) deliberately avoided |
| — | servo common ground | ESP32 GND ↔ external supply GND | GND | must be tied, see §2 |
| — | servo power | external 5–6V supply | V+ | never from ESP32 5V pin |

GPIOs 0, 2, 15 (boot-strapping), 1/3 (UART0, used by USB serial/programming),
and 6–11 (connected to the onboard SPI flash) are deliberately excluded from
the assignment above — using any of them for a servo signal risks an
unbootable board or corrupted flash access.

## 4. Connection list (as wired in `wokwi/diagram.json`)

```
esp32:13  -> servo_j1:PWM
esp32:12  -> servo_j2:PWM
esp32:14  -> servo_j3:PWM
esp32:27  -> servo_j4:PWM
esp32:26  -> servo_j5:PWM
esp32:25  -> servo_j6:PWM
esp32:33  -> servo_j7:PWM

esp32:GND.1 -> servo_j1:GND, servo_j2:GND, servo_j3:GND
esp32:GND.2 -> servo_j4:GND, servo_j5:GND, servo_j6:GND, servo_j7:GND

servo_j1:V+ -> servo_j2:V+ -> servo_j3:V+ -> servo_j4:V+ -> servo_j5:V+ -> servo_j6:V+ -> servo_j7:V+
  (this chain is the external servo power rail described in §2 — in the
  Wokwi diagram it's left open-ended rather than tied to the ESP32's 5V pin,
  because Wokwi has no external bench-PSU part; tying it there would
  misrepresent the real design this diagram is meant to communicate.)
```

## 5. Viewing the diagram

Open [wokwi.com](https://wokwi.com/), start a new ESP32 project, and paste
the contents of [`wokwi/diagram.json`](./wokwi/diagram.json) over the
generated one (or use `wokwi-cli lint docs/wokwi/diagram.json` locally,
which validates part types and pin names against Wokwi's simulator).
