# SPEECH off: no spoken line is made

One flag of the sound engine, `[mgr+0x18]`: the pause's SPEECH, VOLUME CONTROL's
VOICES. Read in `speech/line-handle.md` § When no line starts and
`speech/sarge-builder.md`.

- **Whoever would speak is refused before anything of the line is made**, so
  SPEECH turned on again brings nothing: the sergeant (0x43B856), the training
  instructor (0x43B539), a pig (0x43AF9B; [pig-voices.md](pig-voices.md)).
  `play` in `audio/sarge.ts` and `audio/speech.ts`. `[exe]`

- **No line of the sergeant's is rolled for either.** His builder draws the line
  after that test (0x43B8EE), so a crate or a medal a map command makes, and
  medals taken back, take nothing off the battle's stream. The crate, the medal
  and the tally are the same. `sargeMute` in `lib/game/battle/sargeVoice.ts`, asked
  by `lib/game/scenery.ts`. In a network battle it goes by the acting machine's
  flag ([network-battle.md](network-battle.md) § The sound). `[exe]`

- **The instructor's words stay on the screen.** At each of his fifteen calls the
  bar is handed its text first, and neither the script nor the bar looks at the
  flag. Five steps, clips 1, 21, 26, 27 and 28, have a blank text: the bar does not
  open for them (0x45EB9B..0x45EBB0), so with SPEECH off they show and say nothing.
  `ui/battle/tutorial.ts`. `[exe]`

- **VOICES turned off on VOLUME CONTROL leaves the line in the air to its end**:
  that row writes the flag and nothing else (0x42B5B0). The pause's SPEECH cuts
  the line besides ([pause.md](pause.md)). `setSpeechOn` in `audio/mixer.ts`.
  `[exe]`

- Specs: `unit/sargeSpeechOff.spec.ts`; `unit/networkLink.spec.ts` for two machines
  whose settings differ; the pigs', `unit/speechOff.spec.ts`.
