export const number = (n) => n.toLocaleString('en-US')
export const street = 9.5
const palette = [
  '#28daff',
  '#ff58c0',
  '#428dff',
  '#22eeb1',
  '#b879ff',
  '#ff744c',
  '#ffe16b',
  '#abed63',
  '#ff9f4b',
  '#f470ff',
  '#52f7df',
  '#8683ff',
]
const names = ['src', 'tests', 'docs', 'platform', 'scripts', 'deploy', '/', '.github']
const anchors = [
  [-0.1, -0.22],
  [0.67, -0.44],
  [-0.72, -0.39],
  [0.62, 0.45],
  [-0.32, 0.54],
  [-0.13, 0.88],
  [0.26, 0.22],
  [0.88, -0.39],
]
const lots = [
  [0, 0],
  [-1, 0],
  [0, 1],
  [1, -1],
  [-1, 1],
  [0, -1],
  [1, 0],
  [-1, -1],
  [1, 1],
]

export function hash(n) {
  const r = Math.sin(n * 12.9898 + 3.17) * 43758.5453
  return r - Math.floor(r)
}

export function timeline(data) {
  const districts = [...new Set(data.files.map((path) => (path.includes('/') ? path.split('/')[0] : '/')))]
  const available = palette.filter((_, i) => !districts.includes(names[i]))
  const styles = new Map()
  let next = 0
  districts.forEach((d, i) => {
    const known = names.indexOf(d)
    const sector = known < 0 ? i + names.length : known
    const color = known < 0 ? available[next++ % available.length] : palette[known]
    styles.set(d, { sector, color })
  })
  const files = data.files.map((path, id) => {
    const district = path.includes('/') ? path.split('/')[0] : '/'
    const end = path.indexOf('/', district.length + 1)
    let key = 0
    for (let i = 0; i < end; i++) key = (key * 31 + path.charCodeAt(i)) | 0
    const tone = end < 0 ? 0 : (hash(key) - 0.5) * 0.19
    return { id, path, district, ...styles.get(district), tone }
  })
  const changes = new Map(),
    residents = new Map(),
    links = new Map(),
    debt = new Map()
  const activity = new Map()
  let city = newCity()
  let cursor = -1

  return function snapshot(index) {
    if (index < cursor) {
      city = newCity()
      changes.clear()
      activity.clear()
      residents.clear()
      links.clear()
      debt.clear()
      cursor = -1
    }
    while (cursor < index) {
      const c = data.commits[++cursor]
      residents.set(c.author, (residents.get(c.author) || 0) + 1)
      for (const [a, b, kind, on] of c.edges || []) {
        const key = [a, b, kind].join(':')
        if (on) links.set(key, [a, b, kind])
        else links.delete(key)
      }
      for (const [id, n] of c.marks || []) debt.set(id, n)
      for (const id of c.edited ?? c.changes.map(([id]) => id)) {
        activity.set(id, { last: cursor, edits: (activity.get(id)?.edits || 0) + 1 })
      }
      for (const [id, lines] of c.changes) {
        if (lines < 0) {
          city.free(changes.get(id).lot)
          changes.delete(id)
        } else {
          const lot = changes.get(id)?.lot || city.allocate(files[id])
          changes.set(id, { lines, lot })
        }
      }
    }
    const tip = index === data.commits.length - 1
    const groups = new Map(),
      buildings = new Map()
    const fixing = /\b(?:fix(?:ed|es|ing)?|bugs?|debug|hotfix|regression)\b|修复|修正|缺陷/i.test(
      data.commits[index].message,
    )
    let total = 0
    for (const [id, { lines, lot }] of changes) {
      const f = { ...files[id], lines, ...activity.get(id), ...lot }
      total += f.lines
      const b = {
        ...f,
        height: 0.6 + 0.38 * Math.min(f.lines, 2400) ** 0.56 + 3 * Math.log(Math.max(1, f.lines / 2400)),
        debt: debt.get(id) || 0,
        fire: fixing && f.last === index,
      }
      buildings.set(id, b)
      if (!groups.has(f.district))
        groups.set(f.district, { name: f.district, sector: f.sector, color: f.color, files: [], lines: 0 })
      const group = groups.get(f.district)
      group.files.push(b)
      group.lines += f.lines
    }
    const districts = [...groups.values()].sort((a, b) => b.files.length - a.files.length)
    const blocks = layout(districts)
    return {
      index,
      tip,
      buildings,
      districts,
      blocks,
      total,
      residents: [...residents],
      links: [...links.values()],
    }
  }
}

// Keep a file on the same lot until it is deleted, including when seeking backwards.
function newCity() {
  const occupied = new Map(),
    districts = new Map()
  const open = new Map([[0, [0, 0]]])
  const neighbours = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ]
  function allocate({ district, sector }) {
    if (!districts.has(district)) districts.set(district, new Set())
    const free = districts.get(district)
    if (!free.size) {
      const r = Math.sqrt(occupied.size / Math.PI)
      const [ax, az] = anchors[sector] || [Math.cos(2.4 * sector) * 0.7, Math.sin(2.4 * sector) * 0.7]
      let best = Infinity,
        block
      for (const [key, [x, z]] of open) {
        const u = 0.8 * x - 0.6 * z,
          v = 0.6 * x + 0.8 * z
        let score = 0.62 * u * u + 1.5 * v * v - 1.25 * (x * ax + z * az) * r + hash(key) * 0.2
        for (const [i, j] of neighbours) {
          if (occupied.get(key + 10000 * i + j)?.district === district) score -= 2.4
        }
        if (score < best) {
          best = score
          block = { key, x: x * street, z: z * street, district, count: 0 }
        }
      }
      open.delete(block.key)
      for (const [i, j] of neighbours) {
        const key = block.key + 10000 * i + j
        if (!occupied.has(key)) open.set(key, [block.x / street + i, block.z / street + j])
      }
      occupied.set(block.key, block)
      block.lots = lots.map(([x, z]) => ({ block, x: block.x + x * 2.65, z: block.z + z * 2.65 }))
      for (const lot of block.lots) free.add(lot)
    }
    const lot = free.values().next().value
    free.delete(lot)
    lot.block.count++
    return lot
  }
  function free(lot) {
    const block = lot.block
    const slots = districts.get(block.district)
    slots.add(lot)
    if (--block.count === 0) {
      occupied.delete(block.key)
      open.set(block.key, [block.x / street, block.z / street])
      for (const l of block.lots) slots.delete(l)
    }
  }
  return { allocate, free }
}

function layout(districts) {
  const blocks = new Map()
  for (const d of districts) {
    for (const b of d.files) {
      const block = b.block
      if (!blocks.has(block.key))
        blocks.set(block.key, { x: block.x, z: block.z, district: d, tone: (hash(block.key) - 0.5) * 0.11 })
      b.block = blocks.get(block.key)
      b.w = (1.45 + hash(b.id * 4) * 0.68) * (b.height > 10 ? 1.12 : 1)
      b.d = (1.49 + hash(b.id * 3 + 1) * 0.7) * (b.height > 10 ? 1.1 : 1)
    }
    d.peak = d.files.reduce((a, b) => (a.height > b.height ? a : b))
    d.x = d.files.reduce((s, b) => s + b.x, 0) / d.files.length
    d.z = d.files.reduce((s, b) => s + b.z, 0) / d.files.length
  }
  return [...blocks.values()]
}
