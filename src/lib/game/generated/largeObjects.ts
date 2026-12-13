// A generated level's object list: one copied template record per large site.
//
// `[exe]` `objects/gen-objects.md` § The object list: `Map::Load` walks the
// list 0x454150 builds instead of the POG's records (0x4A5889..0x4A589E), and
// 0x452D30 (read whole to 0x452E86) fills it, after the tile pass, from the
// same stream. Per site, in the order the siting found them:
//
// - the name, drawn from the `.GEN`'s `LARGE` list, `rand % N + 1`
//   (0x452C10 → 0x452B60, 0x452B65..0x452B73);
// - the template POG's first record of that name, or its last when none has it
//   (0x452C40, read whole to 0x452CBF), copied whole (0x452DBB..0x452DC6);
// - x = (col − 32)·512 (0x452DD7..0x452DF4), y = the site vertex's height word
//   plus 32 × the record's field 9, a 16-bit sum (0x452DF8..0x452E29),
//   z = (32 − row)·512 (0x452E2D..0x452E45);
// - the yaw, field 5, `rand & 0xFFF` (0x452E49..0x452E6A).
//
// Every other field is the template's: on GENMUD the four large names carry a
// health of 25 (field 12), 255 elsewhere (`objects/vehicle-wreck.md`). The
// `SMALL` arm never runs, so a generated level has no props (§ Props).
//
// Pure: the ground, its settings and the template in, the records out.

import { objectFromFields } from '../../formats/pog'
import type { MapObject } from '../../formats/pog'
import type { GenSettings } from './genFile'
import type { GeneratedGround } from './ground'

/** A large site's x or z from its column or row: `((v − 32) << 15) / 64` (0x452DE5..0x452DF1). */
const TILE = 512
/** World 0 is column and row 32. */
const MIDDLE = 32

/** 0x452C40: the template's first record named `name`, or its last record. */
function templateRecord(template: readonly MapObject[], name: MapObject['name']): MapObject {
  const found = template.find((record) => record.name === name)
  if (found !== undefined) return found
  if (template.length === 0) throw new Error(`a template POG with no records for ${name}`)
  return template[template.length - 1]
}

/**
 * The records 0x452D30 puts on the ground's large sites, drawing on from
 * `ground.rand` where the tile pass left it.
 */
export function largeObjects(ground: GeneratedGround, settings: GenSettings, template: readonly MapObject[]): MapObject[] {
  return ground.sites.map((site) => {
    const name = settings.large[ground.rand.below(settings.large.length)]
    const record = templateRecord(template, name)
    const fields = record.fields.slice()
    fields[0] = (site.col - MIDDLE) * TILE
    // The height grid's word and field 9 shifted 5, added in 16 bits (0x452E12..0x452E29).
    fields[1] = (ground.work.height(site.col, site.row) & 0xffff) + (fields[9] << 5)
    fields[2] = (MIDDLE - site.row) * TILE
    fields[5] = ground.rand.next() & 0xfff
    return objectFromFields(record.name, fields)
  })
}
