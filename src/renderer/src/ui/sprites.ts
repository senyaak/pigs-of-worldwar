// The game's flat art, ready to blit.
//
// One call fetches a whole screen's worth — the frontend's out of FEBMP.MAD
// with the magenta key punched (lib/formats/alpha.ts for why the key is a
// colour and not an index), the battle's dashboard out of a TIM archive,
// where colour 0 already means see-through. Either way the archive is read
// once for the lot and each image becomes an ImageBitmap.

export interface Sprite {
  name: string
  width: number
  height: number
  image: ImageBitmap
}

/** A sprite with its picture's own bytes kept beside it, which is what `tinted`
 * paints. */
export interface PaintableSprite extends Sprite {
  /** Four bytes a pixel, the colour not multiplied by the alpha. */
  rgba: Uint8Array
}

export interface SpriteSet<S extends Sprite = Sprite> {
  /** By entry name without the extension: `fullmenu`, `chose1`. */
  get(name: string): S
  /** A numbered animation: `frames('chose', 1, 6)` is chose1..chose6. */
  frames(prefix: string, from: number, to: number, digits?: number): S[]
}

interface RawImage {
  name: string
  width: number
  height: number
  rgba: Uint8Array | Uint8ClampedArray
}

/** A decoded image as a blittable one. */
async function spriteOf({ name, width, height, rgba }: RawImage): Promise<Sprite> {
  const pixels = new ImageData(new Uint8ClampedArray(rgba), width, height)
  return { name, width, height, image: await createImageBitmap(pixels) }
}

/** Blittable images looked up by name. */
function setOf<S extends Sprite>(sprites: readonly S[]): SpriteSet<S> {
  const named = new Map(sprites.map((sprite) => [sprite.name.toLowerCase(), sprite]))

  const get = (name: string): S => {
    const sprite = named.get(name.toLowerCase())
    if (!sprite) throw new Error(`sprite ${name} was never loaded`)
    return sprite
  }
  return {
    get,
    frames(prefix, from, to, digits = 1) {
      const out: S[] = []
      for (let i = from; i <= to; i++) out.push(get(`${prefix}${String(i).padStart(digits, '0')}`))
      return out
    }
  }
}

/** Turn decoded images into blittable ones, looked up by name. */
const spriteSet = async (images: readonly RawImage[]): Promise<SpriteSet> =>
  setOf(await Promise.all(images.map(spriteOf)))

/**
 * The same sprite in a colour. Several pieces ship WHITE so the game can
 * paint them — the map markers, the angle fan — so this multiplies through,
 * keeping the shading and the alpha: the exe hands the colour over as the
 * polygon's diffuse, texel x diffuse / 255 (`pigmap/notes.md`, 0x100064A0).
 *
 * It works on the picture's bytes and never asks a canvas for them: the first
 * read of one waits for the graphics process, which held the page for 50 ms of
 * every battle's load (`docs/facts/loading-page.md` § What a load costs).
 */
export async function tinted(sprite: PaintableSprite, colour: [number, number, number]): Promise<Sprite> {
  const { name, width, height } = sprite
  const rgba = new Uint8ClampedArray(sprite.rgba)
  for (let i = 0; i < rgba.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) rgba[i + channel] = (rgba[i + channel] * colour[channel]) / 255
  }
  return spriteOf({ name, width, height, rgba })
}

/** Load the named FEBMP entries. Rejects if the archive has none of a name. */
export async function loadSprites(names: string[]): Promise<SpriteSet> {
  const result = await window.api.loadFrontendImages(names)
  if (!result.ok) throw new Error(result.error)
  return spriteSet(result.images)
}

/** Load every TIM in an archive — the dashboard, the message box. Every piece
 * the game paints comes this way, so these keep their bytes. */
export async function loadTims(relPath: string): Promise<SpriteSet<PaintableSprite>> {
  const result = await window.api.loadTims(relPath)
  if (!result.ok) throw new Error(result.error)
  return setOf(
    await Promise.all(result.images.map(async (image) => ({ ...(await spriteOf(image)), rgba: image.rgba })))
  )
}

/** Load every BMP in an archive — the skill menu's frame and its icons,
 * which ship as BMPs in a MAD rather than TIMs (main/assets.ts). */
export async function loadArchiveBmps(relPath: string): Promise<SpriteSet> {
  const result = await window.api.loadArchiveBmps(relPath)
  if (!result.ok) throw new Error(result.error)
  return spriteSet(result.images)
}

/** Load the DEBRIEF's loose BMPs — the one art folder that is not an
 * archive (Language/Tims/debrief, main/assets.ts). `blackKeyed` names sit
 * on a black field instead of magenta and are punched on that. */
export async function loadDebriefSprites(
  names: string[],
  blackKeyed: string[] = []
): Promise<SpriteSet> {
  const result = await window.api.loadDebriefImages(names, blackKeyed)
  if (!result.ok) throw new Error(result.error)
  return spriteSet(result.images)
}

/** Loose BMPs out of any other Language/Tims folder — the pig map's world
 * picture, the briefing pages — punching the `keyed` names on magenta and
 * the `cornerKeyed` ones on their own top-left texel's colour. */
export async function loadLanguageSprites(
  folder: string,
  names: string[],
  keyed: string[] = [],
  cornerKeyed: string[] = []
): Promise<SpriteSet> {
  const result = await window.api.loadLanguageImages(folder, names, keyed, cornerKeyed)
  if (!result.ok) throw new Error(result.error)
  return spriteSet(result.images)
}
