# The films — what the eleven `.bik` files hold, and how they are decoded

The films under `Language/Streams` are RAD Game Tools' Bink. The reader is
[`src/lib/formats/bink.ts`](../../src/lib/formats/bink.ts), its parts in
[`src/lib/formats/bink/`](../../src/lib/formats/bink/); the specs are
`e2e/000/bink.spec.ts` over the install and `unit/bink.spec.ts`. Nothing plays
them yet.

## The files

- **Nine films and two placeholders** `[measured]` (`pigmap/films.md`,
  `pigmap/films.py`): every film is Bink 1 revision `f`, 320×240, 25 fps,
  video flags 0, one audio track at 44 100 Hz, 16-bit stereo, the RDFT coder.
  InfoLogo 150 frames (6.00 s), Sheff 88 (3.52 s), FMV 01 3031 (121.24 s),
  FMV 03 1150 (46.00 s), FMV 04 1695 (67.80 s), FMV 05 1218 (48.72 s),
  FMV 06 1273 (50.92 s), FMV 07 818 (32.72 s), FMV 08 2261 (90.44 s).
- **`FMV 02.bik` and `FMV 09.bik` are the one byte `#`**, and the exe plays them
  as nothing: BinkOpen gives no handle and the player returns before drawing
  `[exe]` (`pigmap/films.md`, 0x43EF22). The reader answers them with no film
  (`openFilm` gives null), never an error.
- **Seven of the nine open on black** `[measured]` (`pigmap/bink.md`,
  `pigmap/bink.py films`): frame 0 is Y 16, U 128, V 128 everywhere in FMV 01
  and FMV 03..08, until frame 251 in FMV 01 and frame 4 or 5 in the others.
  InfoLogo and Sheff open on a picture.
- **The audio is exactly the film's length** `[measured]` (`pigmap/bink.md`):
  each audio packet states how many bytes of 16-bit samples it decodes to,
  and over every film those add up to frames × 44 100 / 25 sample pairs. The
  coder itself yields whole blocks of 1 920 pairs; the last audio packet of a
  film states less than its blocks, and the reader cuts it to what it states.
- **Sound runs ahead of the pictures in the file**: each film's first frame
  carries 34 560 sample pairs (0.78 s), and the frames after carry 1 920 at a
  time, some none `[measured]` (`pigmap/bink.md`). A player queues it as one
  stream.

## The decoder

- **The format is the public description**, the one thing the exe cannot
  supply: MultimediaWiki's "Bink Container", "Bink Video" and "Bink Audio"
  pages, and the behaviour of FFmpeg's Bink demuxer and decoders, written in
  our own code. Only revision `f`, video flags 0 and RDFT 16-bit audio are
  built — all the install has; anything else is a `Refusal` by name.
- **Its constant tables are the install's own** `[measured]`
  (`pigmap/bink.md`, `pigmap/bink.py tables`): the Huffman trees, the fill
  patterns, the coefficient scan, the two dequantiser sets, the block-type and
  audio run lengths and the audio band edges are read at run time out of
  `binkw32.dll`, the player the exe imports (`bink/tables.ts`). Nothing of
  RAD's is in this tree. A DLL of another size, or whose tables fail the
  measurement's checks, is refused.
- **The output is FFmpeg's to the bit**: every frame of all nine films
  (11 684) has the MD5 FFmpeg 8.1.1 gives it, and the audio agrees with
  FFmpeg's to float precision (InfoLogo, Sheff and FMV 03 compared sample by
  sample) — the check that the description and the tables were read right
  `[measured]` (`pigmap/bink.md`).
- **A picture is YUV 4:2:0 as decoded**: a 320×240 luma plane and two
  160×120 chroma planes, the blue-difference one first. Turning it into
  colours is the player's, with the drawing.
