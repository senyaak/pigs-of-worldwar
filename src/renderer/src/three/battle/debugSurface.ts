// The window the e2e suite looks through (three/debug.ts).

import * as THREE from 'three'
import { fromExeFrames } from '../../../../lib/game/ballistics'
import { flingSpeed } from '../../../../lib/game/blast'
import { originY } from '../../../../lib/game/body'
import { die, hurtPig, isDead } from '../../../../lib/game/health'
import { DROPLET, lobOf } from '../../../../lib/game/grenade'
import { flingVelocity } from '../../../../lib/game/tumble'
import { colliderBox } from '../../../../lib/game/hullCollider'
import { setDownGround, setDownInPlace } from '../../../../lib/game/hullSetDown'
import { cellsOf } from '../../../../lib/game/mapCells'
import { AIM_UNITS } from '../../../../lib/game/aim'
import { barrelOfRecord } from '../../../../lib/game/barrel'
import { MODEL_SCALE } from '../../../../lib/game/scale'
import { exposeBattleDebug } from '../debug'
import { HEAD } from '../heldWeapon'
import { drawnBodies } from './bodies'
import type { SceneCore } from './core'
import { warp } from './jumps'
import { blips, eye } from './mapReadout'
import { plates, platesFade } from './plates'

/** How far over the ground the debug surface sows a fire-rain droplet, game
 * units: under a pig's height, so it lands at once. */
const SOW_HEIGHT = 200

/** Hang the battle's debug surface off the scene. */
export const exposeDebug = (core: SceneCore): void => {
  const {
    host,
    assets,
    query,
    game,
    sounds,
    sky,
    weather,
    props,
    squad,
    faces,
    link,
    engine,
    battle,
    scenery,
    swings,
    heals,
    shots,
    grenades,
    mines,
    root,
    effects,
    effectArt,
    colouredPuffArt,
    hoofPuffArt,
    hurtSmokeArt,
    trailArt,
    packSmokeArt,
    fuseArt,
    dropletFlameArt,
    targetMarkerArt,
    chimneySmokeArt,
    numberArt,
    airDrops,
    dropIn,
    grenadeArt,
    mineArt,
    markArt,
    mineGround,
    remainsArt,
    decoyArt,
    mountArt,
    weapons,
    state
  } = core
  exposeBattleDebug({
    game,
    query,
    squad,
    dropIn,
    props,
    // A grenade's own throw at the core unless a spec asks for another — the debug
    // shove is measured against the same weapon a spec would use (lib/game/blast.ts)
    // — and the blast's SPIN on top when one is asked for, through the same seam
    // a blast's own goes (lib/game/blast.ts, `BlastWorld.spin`).
    // Never a pig inside a building or a vehicle: a blast does not reach one there
    // (lib/game/blast.ts, `buildings`), so throwing it stages what no blast does, and
    // the walk home leaves a pig in a mount alone (lib/game/walkHome.ts, `riding`).
    flingOther: (speed = flingSpeed(lobOf(19)?.force ?? 0, 1), spin = 0) => {
      const sheltered = new Set(
        engine.snapshot().pigs.filter((one) => one.sheltered).map((one) => one.id)
      )
      const other = game.players
        .flatMap((player) => player.pigs)
        .find((pig) => pig !== game.currentPig && !isDead(pig) && !sheltered.has(pig.id))
      if (!other) return null
      const from = { pig: other.id, x: other.position.x, z: other.position.z }
      battle.fling(other, flingVelocity(speed, 0))
      battle.spin(other, spin)
      return from
    },
    standPig: (id, x, z) => {
      const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === id)
      if (!pig) throw new Error(`no pig ${id} to stand`)
      pig.position = { x, y: query.height(x, z), z }
    },
    // Set down as the build sets a hull down (lib/game/engine.ts), its body in the
    // collision world with it.
    parkHull: (id, x, z, turn) => {
      const hull = engine.indoors.all().find((one) => one.id === id)
      if (!hull) throw new Error(`no hull ${id} to park`)
      const everyone = game.players.flatMap((player) => player.pigs)
      engine.indoors.driveTo(hull, { ...hull.box, x, z, turn }, everyone)
      engine.indoors.driveTo(hull, setDownInPlace(hull, setDownGround(cellsOf(query))), everyone)
      engine.obstacles.moveTo(id, colliderBox(hull))
    },
    wakePiece: (id, velocity, spin) => {
      const body = engine.woken.wake(id)
      if (body === null) throw new Error(`the piece ${id} does not wake`)
      body.velocity = velocity
      body.spin = spin
    },
    // Dead with nobody's blow behind it, so the acting pig's turn is not spent
    // and its camera comes back: the one way to see the spot with the body gone
    // and the view as it was. What happens next is the ordinary `killed`
    // (lib/game/corpses.ts).
    fell: (id) => {
      const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === id)
      if (!pig) throw new Error(`no pig ${id} to fell`)
      die(pig)
      battle.announce({ kind: 'killed', pig: id })
      // …and marked there, as the turn-end pass would.
      engine.corpses.mark(pig)
    },
    // Hurt with no blow behind it, the fall's own shape (lib/game/falling.ts):
    // the `hurt` and the `damaged` the turn's end reads (lib/game/reaction.ts).
    wound: (id, points) => {
      const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === id)
      if (!pig) throw new Error(`no pig ${id} to wound`)
      const outcome = hurtPig(pig, points, engine.training, battle.announce)
      battle.announce({
        kind: 'damaged',
        at: { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z },
        amount: points,
        pig: id
      })
      if (outcome === 'gibbed') battle.announce({ kind: 'killed', pig: id, gibbed: true })
    },
    poison: (id) => {
      const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === id)
      if (!pig) throw new Error(`no pig ${id} to poison`)
      engine.poison.afflict(pig)
    },
    freeze: (id) => {
      const pig = game.players.flatMap((player) => player.pigs).find((one) => one.id === id)
      if (!pig) throw new Error(`no pig ${id} to freeze`)
      engine.freeze.afflict(pig)
    },
    // The touch, then the release a canister's end makes and the camera it
    // hands over (lib/game/gas.ts, `madLoose`).
    madden: (id) => {
      const everyone = game.players.flatMap((player) => player.pigs)
      const pig = everyone.find((one) => one.id === id)
      if (!pig) throw new Error(`no pig ${id} to madden`)
      engine.madness.afflict(pig)
      const held = engine.madness.release(everyone)
      if (held !== null) battle.announce({ kind: 'madLoose', pig: held.id })
    },
    plates: (width, height) => plates(core, width, height),
    hotseat: (on) => {
      link.hotseat = on ?? !link.hotseat
      console.info(
        link.hotseat
          ? 'pow: hotseat ON from the next turn — the enemy is on the keyboard until this battle ends'
          : 'pow: hotseat off — the machine plays the enemy again from the next turn'
      )
      return link.hotseat
    },
    objectCount: assets.objects.length,
    bodies: () => drawnBodies(core),
    camera: host.camera,
    drawThrough: host.drawThrough,
    canvas: host.canvas,
    // Measured against the eye as it stood at the end of the last frame,
    // which is what `follow` was given.
    sky: () => sky?.state(state.eyeInGame) ?? null,
    weather: () => weather?.state() ?? null,
    weatherDrawn: () => weather?.drawn() ?? [],
    paintWeather: (live) => weather?.paint(live),
    sounds: () => sounds.played(),
    heard: () => sounds.heard(),
    barks: () => sounds.spoken(),
    speakers: () => [...sounds.speakers()],
    platesUp: () => platesFade(core).level,
    missing: () => battle.view().missing,
    sargeSpeaking: () => battle.sargeSpeaking(),
    selecting: () => battle.situation().selecting,
    pregame: () => battle.view().pregame,
    strings: () => assets.strings,
    swinging: () => swings.running(),
    strike: () => swings.lastStrike(),
    // Why a heal did or did not land: the healing hands' own report, the same
    // rule the blade's is (lib/game/healing.ts).
    heal: () => heals.lastAttempt(),
    effects: () => effects.rings(),
    ringsAt: () =>
      effects.all().flatMap((effect) =>
        effect.rings.map(({ x, y, z, radius, width, colour }) => ({ x, y, z, radius, width, colour }))
      ),
    paintEffects: (live) => effectArt.draw(live ? state.now.effects : []),
    smoke: () => effects.smoke(),
    fire: () => effects.fire(),
    paintFireball: (live) => effectArt.paintFireball(live),
    fireball: () =>
      effectArt.fireball().map(({ at, colour, age }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, colour, age }
      }),
    jets: () =>
      effectArt.jets().map(({ at, child, type, colour, age, width }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, child, type, colour, age, width }
      }),
    paintJets: (types) => effectArt.paintJets(types),
    puffs: () =>
      effectArt.puffs().map(({ at, colour, age, width }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, colour, age, width }
      }),
    paintPuffs: (colours) => effectArt.paintPuffs(colours),
    paintRings: () => effectArt.paintRings(),
    paintStreamers: (live) => effectArt.paintStreamers(live),
    streamers: () =>
      effectArt.streamers().map(({ at, child, type, age, width }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, child, type, age, width }
      }),
    gasPuffs: () =>
      effectArt.gas().map(({ at, colour, age, width }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, colour, age, width }
      }),
    paintColouredPuffs: (live) => colouredPuffArt.draw(live ? state.now.effects : []),
    colouredPuffs: () =>
      colouredPuffArt.drawn().map(({ at, colour, age, width }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, colour, age, width }
      }),
    paintHoofPuffs: (live) => hoofPuffArt.draw(live ? state.now.effects : []),
    hoofPuffs: () =>
      hoofPuffArt.drawn().map(({ at, colour, age }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, colour, age }
      }),
    paintHurtSmoke: (live) => hurtSmokeArt.draw(live ? state.now.effects : []),
    hurtSmoke: () =>
      hurtSmokeArt.drawn().map(({ at, colour, age, width }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, colour, age, width }
      }),
    paintTargetMarker: (live) => targetMarkerArt.draw(live ? state.now.effects : []),
    targetMarker: () =>
      targetMarkerArt.drawn().map(({ at, age, width, colour }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, age, width, colour }
      }),
    paintChimneySmoke: (live) => chimneySmokeArt.draw(live ? state.now.effects : []),
    chimneySmoke: () =>
      chimneySmokeArt.drawn().map(({ at, age, width, colour }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, age, width, colour }
      }),
    paintNumbers: (live) => numberArt.draw(live ? state.now.effects : []),
    numbers: () =>
      numberArt.drawn().map(({ at, value, style, age }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, value, style, age }
      }),
    hearts: () =>
      numberArt.hearts().map(({ at, age, width, colour: [r, g, b] }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, age, width, colour: [r, g, b] }
      }),
    paintDropletFlame: (live) => dropletFlameArt.draw(live ? state.now.effects : []),
    dropletFlame: () =>
      dropletFlameArt.drawn().map(({ at, age, width, colour }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { x, y, z, age, width, colour }
      }),
    paintTrails: (live) => trailArt.draw(live ? state.now.effects : []),
    trails: () =>
      trailArt.drawn().map(({ effect, at, age, width, colour }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { effect, x, y, z, age, width, colour }
      }),
    // Up is −y in game space: sown its own height over the ground, it falls and
    // lies where it lands.
    sowDroplet: (x, z) => {
      const shot = grenades.drop(DROPLET, { x, y: query.height(x, z) - SOW_HEIGHT, z }, 0, 0, 0)
      return shot === null ? null : shot.id
    },
    letFall: (skill, x, z, up) => {
      const shot = grenades.drop(skill, { x, y: query.height(x, z) - up, z }, 0, 0, 0)
      return shot === null ? null : shot.id
    },
    smoking: () =>
      game.players
        .flatMap((player) => player.pigs)
        .map((pig) => ({ pig: pig.id, left: engine.hurtSmoke.left(pig) }))
        .filter((one) => one.left > 0),
    script: () => ({ absent: scenery.waiting(), falling: airDrops.falling() }),
    shots: () => shots.live().length,
    aim: () => battle.aim(),
    grenades: () => grenades.at(),
    charges: () => grenadeArt.charges(),
    burning: () => fuseArt.burning().length,
    fuseFlames: () =>
      fuseArt.burning().map((seat) => {
        const at = root.localToWorld(new THREE.Vector3(seat.x, seat.y, seat.z)).project(host.camera)
        return { x: at.x, y: at.y, z: at.z }
      }),
    lobMeshes: () =>
      grenadeArt.drawn().map(({ name, at, nose, side, box }) => {
        const world = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        const pointing = new THREE.Vector3(nose.x, nose.y, nose.z).transformDirection(root.matrixWorld)
        const across = new THREE.Vector3(side.x, side.y, side.z).transformDirection(root.matrixWorld)
        return {
          name,
          x: world.x,
          y: world.y,
          z: world.z,
          nose: { x: pointing.x, y: pointing.y, z: pointing.z },
          side: { x: across.x, y: across.y, z: across.z },
          box
        }
      }),
    paintLobs: (live) => grenadeArt.show(live),
    missile: () => engine.guided.state().missile,
    paintMissile: (live) => core.missileRocket.show(live),
    missileDrawn: () => {
      const [drawn] = core.missileRocket.drawn()
      if (drawn === undefined) return null
      const { x, y, z } = root.localToWorld(new THREE.Vector3(drawn.at.x, drawn.at.y, drawn.at.z))
      return { x, y, z }
    },
    rocketMeshes: () =>
      [...core.rocketArt.drawn(), ...core.missileRocket.drawn(), ...core.homingRocket.drawn()].map(({ name, at, nose, side, box }) => {
        const world = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        const pointing = new THREE.Vector3(nose.x, nose.y, nose.z).transformDirection(root.matrixWorld)
        const across = new THREE.Vector3(side.x, side.y, side.z).transformDirection(root.matrixWorld)
        return {
          name,
          x: world.x,
          y: world.y,
          z: world.z,
          nose: { x: pointing.x, y: pointing.y, z: pointing.z },
          side: { x: across.x, y: across.y, z: across.z },
          box
        }
      }),
    paintRockets: (live) => {
      core.rocketArt.show(live)
      core.missileRocket.show(live)
      core.homingRocket.show(live)
    },
    shotSpheres: () => core.bulletArt.drawn(),
    marks: () =>
      markArt.drawn().map(({ text, at }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { text, x, y, z }
      }),
    paintMarks: (live) => markArt.show(live),
    crosses: () =>
      core.crossArt.drawn().map(({ pig, at, colour }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { pig, x, y, z, colour }
      }),
    paintCrosses: (live) => core.crossArt.show(live),
    barrel: (id) => {
      const barrel = mountArt.barrelOf(id)
      if (!barrel || !barrel.parent) return null
      const carrier = barrel.parent
      const row = barrelOfRecord(carrier.name)
      if (!row) return null
      root.updateMatrixWorld(true)
      const world = (node: THREE.Object3D, at: THREE.Vector3): { x: number; y: number; z: number } => {
        const out = node.localToWorld(at)
        return { x: out.x, y: out.y, z: out.z }
      }
      const game = (at: { x: number; y: number; z: number }): { x: number; y: number; z: number } => {
        const out = root.worldToLocal(new THREE.Vector3(at.x, at.y, at.z))
        return { x: out.x, y: out.y, z: out.z }
      }
      // The tip is `tip` world units down the barrel's own +x, which inside the
      // carrier's MODEL_SCALE is that many over the scale (three/mountArt.ts).
      const tipWorld = world(barrel, new THREE.Vector3(row.tip / MODEL_SCALE, 0, 0))
      const hingeWorld = world(barrel, new THREE.Vector3(0, 0, 0))
      // The carrier's +x, read back in game space, is (cos turn, −sin turn).
      const centre = game(world(carrier, new THREE.Vector3(0, 0, 0)))
      const ahead = game(world(carrier, new THREE.Vector3(1, 0, 0)))
      return {
        turn: Math.atan2(-(ahead.z - centre.z), ahead.x - centre.x),
        tilt: (-barrel.rotation.z / (2 * Math.PI)) * AIM_UNITS,
        tip: game(tipWorld),
        tipWorld,
        hingeWorld
      }
    },
    paintBarrels: (live) => mountArt.show(live),
    hull: (id) => {
      const carrier = props.meshOf(id)
      if (!carrier) return null
      root.updateMatrixWorld(true)
      // The carrier's own axes, read back in game space: the difference of two
      // of its points, made a unit — its MODEL_SCALE is not the question.
      const game = (local: THREE.Vector3): THREE.Vector3 =>
        root.worldToLocal(carrier.localToWorld(local))
      const centre = game(new THREE.Vector3(0, 0, 0))
      const axis = (local: THREE.Vector3): { x: number; y: number; z: number } => {
        const d = game(local).sub(centre).normalize()
        return { x: d.x, y: d.y, z: d.z }
      }
      const world = carrier.localToWorld(new THREE.Vector3(0, 0, 0))
      const ahead = carrier.localToWorld(new THREE.Vector3(1, 0, 0)).sub(world).normalize()
      // Every corner of the hull's own geometry where it is drawn; a child —
      // its barrel — is another mesh and not read.
      if (!(carrier instanceof THREE.Mesh)) throw new Error(`record ${id}'s art is not one mesh (three/props.ts)`)
      const corners = carrier.geometry.getAttribute('position')
      const corner = new THREE.Vector3()
      const art = { top: Infinity, bottom: -Infinity }
      for (let i = 0; i < corners.count; i++) {
        const { y } = game(corner.fromBufferAttribute(corners, i))
        art.top = Math.min(art.top, y)
        art.bottom = Math.max(art.bottom, y)
      }
      return {
        along: axis(new THREE.Vector3(1, 0, 0)),
        across: axis(new THREE.Vector3(0, 0, 1)),
        centre: { x: centre.x, y: centre.y, z: centre.z },
        alongWorld: { x: ahead.x, y: ahead.y, z: ahead.z },
        centreWorld: { x: world.x, y: world.y, z: world.z },
        art
      }
    },
    seeThrough: (on) => {
      state.seeThrough = on
      if (!on) props.fade([])
    },
    paintLean: (live) => mountArt.showLean(live),
    paintHull: (id, live) => props.show(id, live),
    paintActing: (live) => {
      const soldier = squad.of(game.currentPig.id)
      if (soldier) soldier.node.visible = live
    },
    paintPigs: (live) => {
      for (const soldier of squad.members) soldier.node.visible = live
    },
    headAt: (id) => {
      const head = squad.of(id)?.mesh.bones[HEAD]
      if (!head) return null
      root.updateMatrixWorld(true)
      const { x, y, z } = head.getWorldPosition(new THREE.Vector3())
      return { x, y, z }
    },
    pinFaceRolls: (roll) => faces.pin(roll),
    paintFace: (id, eyes, mouth) => faces.paint(id, eyes, mouth),
    heldWeapon: () => {
      const soldier = squad.of(game.currentPig.id)
      if (!soldier) return null
      const mesh = weapons.inHand(soldier.mesh)
      if (!mesh) return null
      root.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(mesh).getBoundingSphere(new THREE.Sphere())
      const { x, y, z } = bounds.center
      const bone = soldier.mesh.bones.findIndex((one) => one === mesh.parent)
      return { name: mesh.name, x, y, z, radius: bounds.radius, bone }
    },
    paintHeld: (live) => weapons.paint(live),
    jetpackDrawn: () => {
      root.updateMatrixWorld(true)
      const drawn = core.jetpackArt.drawn(squad, game.currentPig.id)
      const sphereOf = (object: THREE.Object3D): THREE.Sphere =>
        new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere())
      const worn = drawn.worn === null ? null : { mesh: drawn.worn.mesh, bone: drawn.worn.bone, round: sphereOf(drawn.worn.mesh) }
      const pack = drawn.pack
      const packAt = pack === null ? null : root.localToWorld(new THREE.Vector3(pack.at.x, pack.at.y, pack.at.z))
      return {
        worn:
          worn === null
            ? null
            : { name: worn.mesh.name, x: worn.round.center.x, y: worn.round.center.y, z: worn.round.center.z, radius: worn.round.radius, bone: worn.bone },
        pack:
          pack === null || packAt === null
            ? null
            : {
                name: pack.name,
                x: packAt.x,
                y: packAt.y,
                z: packAt.z,
                radius: new THREE.Vector3(pack.box.max.x - pack.box.min.x, pack.box.max.y - pack.box.min.y, pack.box.max.z - pack.box.min.z).length() * MODEL_SCALE / 2
              }
      }
    },
    paintJetpack: (part, live) => core.jetpackArt.paint(part, live),
    paintPackSmoke: (live) => packSmokeArt.draw(live ? state.now.effects : []),
    packSmoke: () =>
      packSmokeArt.drawn().map(({ effect, at, age, width }) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { effect, x, y, z, age, width }
      }),
    jetpack: () => engine.jetpack.state().pack,
    airshipsDrawn: () => {
      root.updateMatrixWorld(true)
      return core.airshipArt.drawn().map((mesh) => {
        const round = new THREE.Box3().setFromObject(mesh).getBoundingSphere(new THREE.Sphere())
        const along = new THREE.Vector3(1, 0, 0).applyQuaternion(mesh.quaternion)
        return { name: mesh.name, x: round.center.x, y: round.center.y, z: round.center.z, radius: round.radius, along: { x: along.x, y: along.y, z: along.z } }
      })
    },
    paintAirships: (live) => core.airshipArt.paint(live),
    ambientDrawn: () => {
      root.updateMatrixWorld(true)
      return core.ambientArt.drawn().map((mesh) => {
        const round = new THREE.Box3().setFromObject(mesh).getBoundingSphere(new THREE.Sphere())
        const along = new THREE.Vector3(1, 0, 0).applyQuaternion(mesh.quaternion)
        const across = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion)
        return {
          name: mesh.name,
          x: round.center.x,
          y: round.center.y,
          z: round.center.z,
          radius: round.radius,
          along: { x: along.x, y: along.y, z: along.z },
          across: { x: across.x, y: across.y, z: across.z }
        }
      })
    },
    paintAmbient: (live) => core.ambientArt.paint(live),
    ambient: () => engine.ambient.view(),
    wokenCrates: () =>
      engine.wokenCrates.live().map(({ id, body: { x, y, z }, sinking }) => ({ id, x, y, z, sinking })),
    looseRound: (skill, at, aim) => shots.release(skill, at, 0, aim, undefined),
    animalsDrawn: () => {
      root.updateMatrixWorld(true)
      return core.animalArt.drawn().map((mesh) => {
        const round = new THREE.Box3().setFromObject(mesh).getBoundingSphere(new THREE.Sphere())
        return { name: mesh.name, x: round.center.x, y: round.center.y, z: round.center.z, radius: round.radius }
      })
    },
    paintAnimals: (live) => core.animalArt.paint(live),
    animals: () => engine.animals.all().map((one) => ({ ...one, target: { ...one.target } })),
    leapPoints: () => engine.animals.points().map((one) => ({ ...one })),
    mines: () => mines.at().map((one) => ({ x: one.x, y: one.y, z: one.z, fuse: fromExeFrames(one.left), sinking: one.sink !== null })),
    mineModels: () => mineArt.shown(),
    laidMines: () =>
      mineArt.laid().map(({ name, at, box }) => {
        const world = root.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
        return { name, x: world.x, y: world.y, z: world.z, box }
      }),
    paintLaid: (live) => mineArt.showLaid(live),
    shadows: () =>
      core.shadowArt.drawn().map(({ of, x, y, z, side }) => {
        const world = root.localToWorld(new THREE.Vector3(x, y, z))
        return { of, x: world.x, y: world.y, z: world.z, side }
      }),
    paintShadows: (live) => core.shadowArt.show(live),
    groundMarks: () =>
      core.groundMarkArt.drawn().map((mark) => {
        const { x, y, z } = root.localToWorld(new THREE.Vector3(mark.x, mark.y, mark.z))
        return { ...mark, x, y, z }
      }),
    paintGroundMarks: (live) => core.groundMarkArt.show(live),
    paintMap: (live) => {
      if (sky !== null) sky.show(live)
      core.terrain.show(live)
      core.waterGrid.show(live)
    },
    water: () => ({ drawn: core.waterGrid.mesh !== null, green: core.waterGrid.look.green }),
    paintWater: (live) => core.waterGrid.show(live),
    mineGround: () => mineGround.stamped(),
    tileOnScreen: (col, row) => {
      const corners = mineGround.corners(col, row)
      if (!corners) return null
      return corners.map((corner) => {
        const at = root
          .localToWorld(new THREE.Vector3(corner.x, corner.y, corner.z))
          .project(host.camera)
        return { x: at.x, y: at.y, z: at.z }
      })
    },
    groundOnScreen: (points) =>
      points.map((point) => {
        const at = root.localToWorld(new THREE.Vector3(point.x, point.y, point.z)).project(host.camera)
        return { x: at.x, y: at.y, z: at.z }
      }),
    asClass: (pigClass) => {
      game.currentPig.pigClass = pigClass
    },
    map: () => ({ eye: eye(core), blips: blips(core) }),
    minesTripped: () => mineArt.tripped(),
    // How many pairs of boots are DRAWN — the renderer's own count, not the
    // engine's `remains` event. It exists because the two disagreed silently:
    // the event fired and `spawn('BOOTS')` answered null (lib/game/ammo.ts).
    remains: () => remainsArt.standing(),
    decoys: () => decoyArt.standing(),
    charging: () => battle.charging(),
    mayAct: () => battle.view().mayAct,
    locked: () => battle.situation().locked,
    legs: () => {
      const { airborne, windUp, getUp, jumpReadyIn } = battle.view().loco
      return { airborne: airborne !== null, crouching: windUp > 0, gettingUp: getUp > 0, jumpReady: jumpReadyIn <= 0 }
    },
    firing: () => battle.view().firing?.phase ?? null,

    shelter: () => {
      const view = battle.view()
      const drawn = squad.of(game.currentPig.id)?.node.visible === true
      return { inside: view.inside?.id ?? null, doorway: view.doorway?.id ?? null, drawn }
    },
    frame: () => state.lastFrame,
    clock: () => {
      const { step, timeLeft } = engine.snapshot()
      return { step, timeLeft }
    },
    view: () => state.lastView,
    flownOnActing: () => state.flight?.now.watching === state.now.acting,
    brain: () => ({ remote: true, ...link.brainTally }),
    aftermath: () => battle.view().aftermath !== null,
    /**
     * The acting pig's POSE, from BOTH ends of the chain.
     *
     * Play: "реально не двигается у нас" — the body does not move while it walks,
     * and there is no way to tell by eye which half is at fault. `foot` is the
     * engine's own sampler (lib/game/bonePose.ts) reading the ankle relative to
     * the hip, so the pig's own travel is out of it; `drawn` is the quaternion
     * that same bone is actually WEARING on the skinned mesh. If `foot` moves and
     * `drawn` does not, it is the renderer; if neither moves, it is the clip.
     */
    pose: () => {
      const pig = game.currentPig
      const worn = state.now.pigs.find((one) => one.id === pig.id)
      const hip = engine.pose.boneToWorld(pig, 0, { x: 0, y: 0, z: 0 })
      const ankle = engine.pose.boneToWorld(pig, 11, { x: 0, y: 0, z: 0 })
      // …and EVERY bone the mesh is wearing, in HIR order, because "that part of
      // the body does not move at all" is a question about which bones are dead
      // and no summary answers it.
      const bones = squad.of(pig.id)?.mesh.bones ?? []
      const bone = bones[11]
      return {
        clip: worn?.clip ?? null,
        elapsed: worn?.clipElapsed ?? 0,
        // What the keyframe head is doing to the whole body — the bob, on the
        // root bone (lib/game/clipPose.ts).
        lift: bones[0]?.position.y ?? 0,
        bones: bones.map(
          (one) =>
            [one.quaternion.x, one.quaternion.y, one.quaternion.z, one.quaternion.w] as [
              number,
              number,
              number,
              number
            ]
        ),
        foot:
          hip && ankle
            ? ([ankle.x - hip.x, ankle.y - hip.y, ankle.z - hip.z] as [number, number, number])
            : null,
        drawn: bone
          ? ([bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w] as [
              number,
              number,
              number,
              number
            ])
          : null
      }
    },
    // ANY pig's clip as the snapshot carries it and the bones its MESH wears —
    // the renderer's own word on what is drawn, for a pig nobody is driving
    // (e2e/002/idle-stance.spec.ts).
    poseOf: (id) => {
      const worn = state.now.pigs.find((one) => one.id === id)
      const bones = squad.of(id)?.mesh.bones ?? []
      return {
        clip: worn?.clip ?? null,
        elapsed: worn?.clipElapsed ?? 0,
        bones: bones.map(
          (one) =>
            [one.quaternion.x, one.quaternion.y, one.quaternion.z, one.quaternion.w] as [
              number,
              number,
              number,
              number
            ]
        )
      }
    },
    walkAway: () => battle.view().walkAway,
    hurtWatch: () => battle.view().hurtWatch,
    sergeant: () => battle.view().sergeant,
    sargeSpoken: () => sounds.sargeSpoken(),
    ending: () => {
      const ending = battle.view().ending
      return ending === null
        ? null
        : { won: ending.won, watching: ending.watching, elapsed: ending.elapsed }
    },
    targetsLeft: () => engine.targetsLeft(),
    cutTurnBeat: () => battle.cutTurnBeat(),
    warp: (x, z, heading) => warp(core, x, z, heading)
  })
}
