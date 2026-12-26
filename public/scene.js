import * as T from './vendor/three.js'
import { street, hash } from './model.js'

const V = T.Vector3
const rgb = (color) => new T.Color(color).convertLinearToSRGB()
const shade = (vertexShader, fragmentShader, uniforms = {}) =>
  new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms })
const noise = `
float r(vec2 p) {
  vec3 p3 = fract(p.xyx * vec3(.1031,.1030,.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`

const boxVertex = `
attribute vec4 meta;
varying vec2 vUv;
varying vec4 attr;
varying vec3 side, hue, world;
void main() {
  vUv = uv;
  attr = meta;
  hue = instanceColor;
  side = normal;
  world = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
}`

const facade = `
varying vec2 vUv;
varying vec4 attr;
varying vec3 side, hue, world;
uniform float hover, pulse;
${noise}
void main() {
  float floors = attr.x;
  float idx = attr.y;
  float style = fract(idx*.61803);
  float focus = attr.z;
  float debt = attr.w;
  vec3 c = hue;
  vec2 edge = min(vUv,1.-vUv);
  float bright = float(abs(idx-hover)<.25);
  float light = side.z*.12+side.x*-.14;
  vec3 white = mix(c,vec3(.9,1.,1.),.37);
  vec3 gold = vec3(1.,.72,.34);
  vec3 ink = vec3(.014,.032,.088);
  float y = vUv.y;
  float x = vUv.x;
  vec3 col;
  if(side.y>.5){
    float margin = min(edge.x,edge.y);
    col = ink + c*(.22+.36*style);
    col += c*(1.-smoothstep(.00,.11,margin))*.58;
    col = mix(col,white,.85*(1.-smoothstep(.012,.033,margin)));
    if(margin>.18 && style<.66) col*=.55;
    if(abs(margin-.2)<.022 && style<.66) col+=c*.4;
    if(margin>.32 && style<.39) col+=c*.33;
  }else{
    float columns = 4.+floor(style*5.);
    vec2 lattice = vec2(x*columns,y*floors);
    vec2 cell = floor(lattice);
    vec2 f = fract(lattice);
    float row = r(vec2(cell.y,idx));
    float lum = r(cell+vec2(idx,12.3));
    float pane = smoothstep(.06,.17,f.x)*(1.-smoothstep(.80,.93,f.x))*
      smoothstep(.09,.22,f.y)*(1.-smoothstep(.63,.78,f.y));
    if (style>.67) pane = smoothstep(.08,.15,f.y)*(1.-smoothstep(.43,.61,f.y))*step(.04,edge.x);
    float band = step(.75,row);
    float glow = .018+.14*lum + step(.68,lum)*.65 + band*.14;
    if(style>.67) glow = .08+.43*row+.30*band;
    if (style<.25) glow*=.6+.55*step(.37,r(vec2(cell.x,idx)));
    col = ink + c*(.14+light*.49+.12*y);
    col+=c*.06*(1.-smoothstep(.05,.48,edge.x));
    vec3 lamp = mix(c,white,lum*.36);
    if (lum>.94 || row>.92) lamp = gold;
    col+=lamp * glow*pane*(.97+light);
    if(f.y<.09) col*=.68;
    if (edge.x<.025 || y>.983 || y<.018) col = c*(.64+light)+.04;
    if (style<.3 && abs(x-.086)<.021) col = white;
    if (style>.32 && style<.53 && mod(cell.y,6.)<1. && f.y<.55) col = c*.87;
    if ((1.-y)*floors<.32) col = white;
    col *= .43+.54*pow(y,.45);
    col += c*.23*exp(-edge.x*27.);
    if(debt>.0) {
      col = mix(col,vec3(.46,.27,.14)*(.25+lum),.86);
      if(r(cell+idx)>.6) col*=.2;
    }
  }
  if(debt<0. && pulse<1.) {
    col+=mix(c,white,.82)*(1.-pulse)*(.38+.53*exp(-abs(y-pulse)*9.));
  }
  col = mix(col,white,bright*.44);
  col *= focus;
  gl_FragColor = vec4(col,1.);
}`

const podium = `
varying vec2 vUv;
varying vec4 attr;
varying vec3 side,hue,world;
void main(){
  vec2 p = (vUv-.5);
  vec2 edge = .5-abs(p);
  float rim = min(edge.x, edge.y);
  vec2 tile = abs(fract(p*3.+.5)-.5);
  float gutter = max(tile.x,tile.y);
  vec3 c = hue * attr.z;
  vec3 col = vec3(.021,.043,.094) + c*.064;
  if(side.y>.5) {
    col += c*(.08*gutter + .13*smoothstep(.28,.48,gutter));
    if(gutter>.46) col*=.4;
    if(rim<.05) col += c*.18;
    if(abs(rim-.026)<.006) col += c*.36;
    if(rim<.009) col = c*.93;
  } else {
    col += c*.12;
    if(vUv.y>.76) col = c*.82;
  }
  gl_FragColor=vec4(col,1.);
}`

const groundVertex = `
varying vec3 world;
void main(){
  world = (modelMatrix*vec4(position,1.)).xyz;
  gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
}`
const ground = `
uniform float radius;
varying vec3 world;
${noise}
void main(){
  vec2 v = world.xz/9.5;
  vec2 f = abs(fract(v)-.5);
  float rho = length(v*vec2(.98,1.04))*9.5;
  float dist = length(cameraPosition-world);
  float outskirts = smoothstep(radius*.78,radius*1.48,rho);
  vec3 sky = vec3(.019,.032,.084);
  vec3 col = vec3(.013,.029,.066) + vec3(.015,.040,.11)*(1.-outskirts);
  float crossroad = min(f.x,f.y);
  float grid = 1.-smoothstep(.000,.006+dist*.00006,crossroad);
  float minor = min(abs(fract(v.x*4.)-.5),abs(fract(v.y*4.)-.5));
  col += vec3(.018,.042,.092)*(1.-smoothstep(.00,.018,minor))*.5;
  col += vec3(.042,.11,.23)*grid*(.46+.5*outskirts);
  col += vec3(.12,.22,.44)*(1.-smoothstep(.006,.016,max(f.x,f.y)));
  float t = (f.x<f.y?v.y:v.x);
  float lanes = smoothstep(.06,.10,max(f.x,f.y))*(1.-outskirts);
  col += vec3(.23,.4,.54)*(1.-smoothstep(.002,.006,crossroad))*step(.5,fract(t*10.))*lanes;
  col += vec3(.048,.16,.32)*(1.-smoothstep(.00,.006,abs(crossroad-.048)))*lanes;
  if (max(f.x,f.y)>.067 && max(f.x,f.y)<.092 && crossroad<.043 && fract(crossroad*96.)>.48)
    col+=vec3(.27,.38,.55)*(1.-outskirts);
  float local = r(floor(v*2.));
  col += vec3(.016,.026,.050)*local*outskirts;
  col = mix(col,sky,smoothstep(radius*1.2+8.,radius*2.8+28.,rho));
  gl_FragColor=vec4(col,1.);
}`

const background = `
varying vec2 vUv;
varying vec3 world,side,hue;
uniform float radius;
${noise}
void main() {
  float fade = 1.-smoothstep(radius*1.04+6.,radius*2.05+18.,length(world.xz));
  float inner = 1.-smoothstep(0.,.04,min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y)));
  vec2 cell = vUv*vec2(5.,10.);
  float lit = step(.87,r(floor(cell)+hue.xy))*step(.4,fract(cell.x))*step(.57,fract(cell.y));
  vec3 c = vec3(.015,.04,.088)+vec3(.023,.067,.146)*(side.y+.42*side.z+.5+inner*.45+lit*2.);
  gl_FragColor=vec4(mix(vec3(.019,.032,.084),c,fade*.49),1.);
}`

function cubes(group, material, amount) {
  const geometry = new T.BoxGeometry()
  const meta = new T.InstancedBufferAttribute(new Float32Array(amount * 4), 4)
  geometry.setAttribute('meta', meta)
  const mesh = new T.InstancedMesh(geometry, material, amount)
  const obj = new T.Object3D()
  mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3 * amount), 3)
  mesh.count = 0
  mesh.frustumCulled = false
  group.add(mesh)
  function add(x, y, z, w, h, d, color, a = 0, id = 0, focus = 1, debt = 0) {
    const i = mesh.count++
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    obj.updateMatrix()
    mesh.setMatrixAt(i, obj.matrix)
    mesh.setColorAt(i, color)
    meta.setXYZW(i, a, id, focus, debt)
    return i
  }
  return { mesh, add }
}

function lineBatch(group, coords, colors, opacity = 1) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(coords), 3))
  g.setAttribute('color', new T.BufferAttribute(new Float32Array(colors), 3))
  const m = new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false })
  group.add(new T.LineSegments(g, m))
}

function dots(group, cap, size, haze = false) {
  const g = new T.BufferGeometry()
  const points = new T.BufferAttribute(new Float32Array(cap * 3), 3)
  const colors = new T.BufferAttribute(new Float32Array(cap * 3), 3)
  g.setAttribute('position', points)
  g.setAttribute('color', colors)
  const m = shade(
    `
    varying vec3 hue;
    uniform float size;
    attribute vec3 color;
    void main(){
      vec4 p = modelViewMatrix*vec4(position,1.);
      gl_PointSize = clamp(size/max(2.,-p.z),2.,240.);
      gl_Position = projectionMatrix*p;
      hue=color;
    }`,
    `
    varying vec3 hue;
    void main(){
      float x=length(gl_PointCoord-.5)*2.;
      float a=pow(max(0.,1.-x),3.);
      gl_FragColor=vec4(hue,${haze ? 'a*.60' : 'a+.84*(1.-smoothstep(.03,.18,x))'});
    }`,
    { size: { value: size } },
  )
  m.transparent = true
  m.depthWrite = false
  m.blending = T.AdditiveBlending
  const p = new T.Points(g, m)
  p.frustumCulled = false
  group.add(p)
  let i = 0
  return {
    put(x, y, z, c) {
      points.setXYZ(i, x, y, z)
      colors.setXYZ(i++, c.r, c.g, c.b)
    },
    update() {
      g.setDrawRange(0, i)
      points.needsUpdate = colors.needsUpdate = true
      i = 0
    },
  }
}

function clearGroup(g) {
  g.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
    if (o.isInstancedMesh) o.dispose()
  })
  g.clear()
}

export function cityScene(canvas, onPick, onHover, onMove) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0x050815)
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(36, 1, 0.2, 1700)
  const controls = new T.OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.11
  controls.maxPolarAngle = Math.PI * 0.481
  controls.minDistance = 4
  controls.maxDistance = 480
  controls.zoomSpeed = 1.05
  controls.screenSpacePanning = false
  const city = new T.Group(),
    backdrop = new T.Group(),
    roads = new T.Group()
  scene.add(city, backdrop, roads)
  const plane = new T.Mesh(
    new T.PlaneGeometry(2200, 2200),
    shade(groundVertex, ground, { radius: { value: 40 } }),
  )
  plane.rotation.x = -Math.PI / 2
  plane.position.y = -0.32
  scene.add(plane)
  let state,
    selected,
    layers,
    sceneRadius = 0,
    fly,
    towers,
    podiums,
    pins,
    lights,
    traffic,
    cars,
    paths,
    residents
  let citizens,
    flames,
    stamp = 0,
    elapsed = 0
  let towerIds = [],
    growth = [],
    hover = -1,
    start,
    pointer,
    lastDynamic = 0
  const ray = new T.Raycaster()
  const mouse = new T.Vector2()

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    renderer.setPixelRatio(Math.min(1.7, Math.max(1.22, window.devicePixelRatio)))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    if (state) home(true)
  }
  resize()
  new ResizeObserver(resize).observe(canvas)

  function nearbyCity(radius) {
    if (sceneRadius === radius) return
    sceneRadius = radius
    plane.material.uniforms.radius.value = radius
    clearGroup(backdrop)
    const boxes = cubes(backdrop, shade(boxVertex, background, { radius: { value: radius } }), 2200)
    const glow = dots(backdrop, 1200, 420)
    for (let i = 0; i < 2200; i++) {
      const a = 6.283 * hash(i + 34)
      const r = radius + 6 + hash(i * 2) * (0.99 * radius + 20)
      const x = Math.round((r * Math.cos(a)) / 2.8) * 2.8,
        z = Math.round((r * Math.sin(a)) / 2.8) * 2.8
      const h = 0.45 + Math.pow(hash(i * 3), 4) * Math.min(13, r * 0.16)
      boxes.add(
        x,
        h * 0.5 - 0.32,
        z,
        1.2 + hash(i),
        h,
        1.2 + hash(i * 5),
        new T.Color(hash(i), hash(i + 423), 0),
      )
      if (i % 2 === 0) glow.put(x, h - 0.16, z, rgb(i % 7 ? '#387fd5' : '#9082ff').multiplyScalar(0.26))
    }
    glow.update()
  }

  function draw(frame, config, immediate = false, duration = 300) {
    const old = state
    state = frame
    layers = config.layers
    selected = config.selected
    const focus = config.district
    const length = frame.buildings.size
    const radius = Math.ceil(Math.sqrt(frame.blocks.length / Math.PI) * street * 1.17 + 3)
    nearbyCity(radius)
    clearGroup(city)
    const material = shade(boxVertex, facade, { hover: { value: -1 }, pulse: { value: 1 } })
    stamp = performance.now()
    elapsed = immediate ? 0 : duration * 1.27
    towers = cubes(city, material, length)
    podiums = cubes(city, shade(boxVertex, podium), frame.blocks.length)
    pins = cubes(city, shade(boxVertex, podium), length * 4)
    lights = dots(city, length * 4 + frame.blocks.length * 4 + 8, 1820)
    const haze = dots(city, length + frame.blocks.length, 15900, true)
    residents = []
    traffic = dots(city, 420 + length * 10, 870)
    cars = []
    towerIds = []
    growth = []
    const highlight = (b) => !focus || focus === b.district || selected === b.id
    for (const block of frame.blocks) {
      const col = rgb(block.district.color)
      const lit = !focus || focus === block.district.name ? 1 : 0.16
      podiums.add(block.x, -0.16, block.z, 8.28, 0.32, 8.28, col, 0, 0, lit)
      if (lit === 1 && length < 3000) {
        for (const dx of [-4, 4])
          for (const dz of [-4, 4])
            lights.put(block.x + dx, 0.09, block.z + dz, col.clone().multiplyScalar(0.82))
        haze.put(block.x, 4, block.z, col.clone().multiplyScalar(0.15))
      }
      if (lit === 1 && cars.length < 250)
        for (let i = 0; i < 3; i++) {
          const n = cars.length
          cars.push({
            x: block.x,
            z: block.z,
            axis: i % 2,
            offset: hash(n),
            speed: hash(n + 22) * 0.18 + 0.09,
            color: rgb(n % 3 ? '#a9e5ff' : '#ff8f61'),
          })
        }
    }
    const now = performance.now()
    for (const b of frame.buildings.values()) {
      const c = rgb(b.color).offsetHSL(b.tone + b.block.tone, 0, (hash(b.id) - 0.5) * 0.14)
      const hot = selected === b.id
      const opacity = highlight(b) ? 1 : 0.19
      if (hot) c.setRGB(1, 0.96, 0.65)
      const h = b.height
      const i = towers.add(
        b.x,
        h / 2,
        b.z,
        b.w,
        h,
        b.d,
        c,
        Math.max(2, Math.round(h * 2.32)),
        b.id,
        opacity,
        (layers.debt && b.debt) || (b.last === frame.index ? -1 : 0),
      )
      towerIds.push(b.id)
      const prior = old?.buildings.get(b.id)
      if (!immediate && prior?.height !== h) growth.push({ b, i, prev: prior?.height || 0.03, now, duration })
      if (opacity < 1 || length > 5000) continue
      const cap = hash(b.id * 4 + 13)
      if (h > 4.4 && cap > 0.22) {
        pins.add(b.x, h + 0.15, b.z, b.w * 0.59, 0.3, b.d * 0.56, c.multiplyScalar(0.63))
        if (h > 10 || cap > 0.78) {
          const rod = Math.min(2.7, h * 0.108)
          pins.add(b.x, h + 0.21 + rod / 2, b.z, 0.066, rod, 0.066, c)
          pins.add(b.x, h + 0.26 + rod * 0.23, b.z, 0.17, rod * 0.46, 0.17, c)
          lights.put(b.x, h + 0.24 + rod, b.z, rgb(cap > 0.68 ? '#ff5072' : b.color).multiplyScalar(1.75))
        }
      }
      if (h > 3.4) haze.put(b.x, h + 0.46, b.z, rgb(b.color).multiplyScalar(hot ? 0.68 : 0.21))
      if (hot || h > 8) {
        lights.put(
          b.x + b.w * 0.5,
          h + 0.06,
          b.z + b.d * 0.5,
          rgb(hot ? '#ffffbe' : b.color).multiplyScalar(0.78),
        )
      }
    }
    citizens = cubes(
      city,
      shade(
        boxVertex,
        `
      varying vec3 side,hue;
      void main(){gl_FragColor=vec4(hue*(.86+.12*side.z+.16*side.y-.2*side.x),1.);}
    `,
      ),
      Math.min(frame.residents.length, 120) * 9,
    )
    flames = dots(city, length * 5, 3650, true)
    if (layers.people)
      for (const [i, [author]] of frame.residents.slice(0, 120).entries()) {
        let home
        for (const b of frame.buildings.values()) if (config.authors[b.last] === author) home = b
        if (!home) home = frame.buildings.values().next().value
        if (home) residents.push({ home: home.block, i, author })
      }
    haze.update()
    lights.update()
    buildLinks(frame, config)
    pointer = null
    hover = -1
    onHover(null)
  }

  function buildLinks(frame, config) {
    clearGroup(roads)
    paths = []
    const coords = [],
      colors = []
    const { district } = config
    const edges = new Map()
    for (const [a, b, kind] of frame.links) {
      if (!layers[kind]) continue
      const s = frame.buildings.get(a),
        t = frame.buildings.get(b)
      if (selected != null && a !== selected && b !== selected) continue
      if (district && s.district !== district && t.district !== district) continue
      const key = selected != null ? [a, b, kind].join(':') : [s.district, t.district, kind].join(':')
      if (!edges.has(key)) edges.set(key, [])
      edges.get(key).push({ s, t, kind, len: Math.hypot(s.x - t.x, s.z - t.z) })
    }
    for (const group of edges.values()) {
      group.sort((a, b) => b.len - a.len)
      const count = selected != null ? group.length : Math.min(group.length, group[0].kind === 'call' ? 8 : 1)
      for (const { s, t, kind, len } of group.slice(0, count)) {
        if (paths.length >= 90) break
        const col = rgb(s.color).lerp(rgb(t.color), 0.48)
        let path
        if (kind === 'import') {
          const a = new V(s.x, s.height * 0.76, s.z)
          const b = new V(t.x, t.height * 0.76, t.z)
          const mid = a.clone().lerp(b, 0.5)
          mid.y = Math.max(a.y, b.y) + Math.min(len * 0.26, 9)
          const side = new V((b.z - a.z) / len, 0, (a.x - b.x) / len)
          mid.addScaledVector(side, Math.min(5, len * 0.18))
          path = new T.CatmullRomCurve3([
            a,
            a
              .clone()
              .lerp(mid, 0.62)
              .setY(mid.y * 0.94),
            mid,
            b
              .clone()
              .lerp(mid, 0.62)
              .setY(mid.y * 0.94),
            b,
          ])
          const deck = new T.Mesh(
            new T.TubeGeometry(path, 40, 0.107, 5, false),
            new T.MeshBasicMaterial({ color: 0x182954 }),
          )
          roads.add(deck)
          const points = path.getPoints(40)
          for (let i = 1; i < points.length; i++)
            for (const sign of [-1, 1]) {
              for (const p of [points[i - 1], points[i]]) {
                const k = 0.105 * sign
                coords.push(p.x + side.x * k, p.y + 0.095, p.z + side.z * k)
                colors.push(...col.clone().multiplyScalar(0.92).toArray())
              }
            }
        } else {
          const y = 0.045
          const x = s.block.x + (t.x > s.x ? 1 : -1) * (street / 2 - 0.19)
          const z = t.block.z + (s.z > t.z ? 1 : -1) * (street / 2 - 0.19)
          const v = [
            new V(s.x, y, s.z),
            new V(x, y, s.z),
            new V(x, y, z),
            new V(t.x, y, z),
            new V(t.x, y, t.z),
          ]
          for (let i = 1; i < v.length; i++) {
            coords.push(...v[i - 1].toArray(), ...v[i].toArray())
            colors.push(...col.toArray(), ...col.toArray())
          }
          path = new T.CatmullRomCurve3(v, false, 'catmullrom', 0)
        }
        paths.push({ path, col })
      }
    }
    if (coords.length) lineBatch(roads, coords, colors, 0.82)
  }

  function moveTo(at, offset, instant, duration = 620) {
    if (instant) {
      fly = null
      controls.target.copy(at)
      camera.position.copy(at).add(offset)
      controls.update()
    } else {
      fly = {
        from: controls.target.clone(),
        pos: camera.position.clone(),
        end: at.clone().add(offset),
        at,
        time: performance.now(),
        duration,
      }
    }
  }
  function home(instant = false, duration) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const mobile = w < 760
    const left = mobile ? 8 : w <= 1150 ? 226 : 260,
      rightPad = mobile ? 8 : 84
    const top = mobile ? 56 : 48,
      bottom = mobile ? 145 : innerHeight <= 840 ? 154 : 181
    camera.setViewOffset(w, h, (rightPad - left) / 2, (bottom - top) / 2, w, h)
    const dir = new V(0.6, mobile ? 1.07 : 0.695, 0.8).normalize()
    const right = new V(0.8, 0, -0.6)
    const up = dir.clone().cross(right)
    // Fit the projected rooflines and street corners inside the unobstructed viewport.
    const scale = Math.tan((camera.fov * Math.PI) / 360) / h
    const sx = scale * Math.max(120, w - left - rightPad),
      sy = scale * Math.max(100, h - top - bottom)
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0
    function fit(p) {
      const u = p.dot(right),
        v = p.dot(up),
        depth = p.dot(dir)
      x1 = Math.min(x1, u - sx * depth)
      x2 = Math.max(x2, u + sx * depth)
      y1 = Math.min(y1, v - sy * depth)
      y2 = Math.max(y2, v + sy * depth)
    }
    for (const b of state.buildings.values()) fit(new V(b.x, b.height + 1.45, b.z))
    for (const b of state.blocks)
      for (const i of [-4.4, 4.4]) for (const j of [-4.4, 4.4]) fit(new V(b.x + i, -0.32, b.z + j))
    const at = right
      .clone()
      .multiplyScalar((x1 + x2) * 0.5)
      .addScaledVector(up, (y1 + y2) * 0.5)
    const distance = Math.max(22, ((x2 - x1) * 0.5) / sx, ((y2 - y1) * 0.5) / sy)
    controls.maxDistance = Math.max(250, distance * 2.1)
    camera.far = Math.max(1700, distance * 3)
    camera.updateProjectionMatrix()
    moveTo(at, dir.multiplyScalar(distance), instant, duration)
  }
  function focusOn(b, distance) {
    const at = new V(b.x, (b.height || 8) * 0.45, b.z)
    const dir = camera.position.clone().sub(controls.target).normalize()
    moveTo(at, dir.multiplyScalar(distance || Math.max(15, b.height * 2.25 + 6)))
  }
  function zoom(f) {
    const offset = camera.position.clone().sub(controls.target)
    moveTo(controls.target.clone(), offset.multiplyScalar(f))
  }
  function project(x, y, z) {
    const p = new V(x, y, z).project(camera)
    return {
      x: ((1 + p.x) * canvas.clientWidth) / 2,
      y: ((1 - p.y) * canvas.clientHeight) / 2,
      inFrame: Math.abs(p.z) < 1,
    }
  }
  function pick(e) {
    if (!state || !state.buildings.size) return null
    const rect = canvas.getBoundingClientRect()
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    ray.setFromCamera(mouse, camera)
    const hit = ray.intersectObject(towers.mesh, false)[0]
    return hit ? state.buildings.get(towerIds[hit.instanceId]) : null
  }
  canvas.addEventListener('pointerdown', (e) => {
    start = e
    pointer = null
    onHover(null)
  })
  canvas.addEventListener('pointerup', (e) => {
    if (start && e.button === 0 && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < 5)
      onPick(pick(e))
    start = null
  })
  canvas.addEventListener('pointerleave', () => {
    pointer = null
    onHover(null)
    hover = -1
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!e.buttons && e.pointerType !== 'touch') pointer = e
  })
  controls.addEventListener('start', () => {
    fly = null
    hover = -1
    pointer = null
    onHover(null)
  })
  function movePeople(t) {
    citizens.mesh.count = 0
    for (const { home, i } of residents) {
      const u = (t * 0.094 + hash(i)) * 4
      const side = Math.floor(u) % 4,
        step = ((u % 1) - 0.5) * 7.78
      const x = home.x + [step, 3.89, -step, -3.89][side]
      const z = home.z + [-3.89, step, 3.89, -step][side]
      const lift = 0.025 * Math.abs(Math.sin(9 * t + i))
      const shirt = rgb(['#ff9342', '#fd76ac', '#9c8aff', '#85ffc3'][i % 4])
      const skin = rgb('#ffdbb5'),
        dark = rgb('#202647')
      const dx = [1, 0, -1, 0][side],
        dz = [0, 1, 0, -1][side]
      const box = (f, r, y, w, h, c) =>
        citizens.add(x + dx * f + dz * r, y + lift, z + dz * f - dx * r, w, h, w, c)
      box(0, 0, 0.38, 0.23, 0.33, shirt)
      box(0, 0, 0.66, 0.24, 0.24, skin)
      box(-0.02, 0, 0.78, 0.27, 0.1, dark)
      box(0.125, 0, 0.68, 0.064, 0.05, dark)
      for (const sign of [-1, 1]) {
        const swing = 0.083 * sign * Math.sin(9 * t + i)
        box(swing, sign * 0.064, 0.12, 0.091, 0.24, dark)
        box(-swing, sign * 0.157, 0.36, 0.075, 0.21, skin)
      }
    }
    citizens.mesh.instanceMatrix.needsUpdate = true
    citizens.mesh.instanceColor.needsUpdate = true
  }
  function animate(now) {
    if (!state) return
    const t = now * 0.001
    if (fly) {
      const f = Math.max(0, Math.min(1, (now - fly.time) / fly.duration)),
        u = f * f * (3 - 2 * f)
      controls.target.lerpVectors(fly.from, fly.at, u)
      camera.position.lerpVectors(fly.pos, fly.end, u)
      if (f >= 1) fly = null
    }
    const moved = controls.update()
    if (!moved && !fly && !growth.length && !pointer && now - lastDynamic <= 33) return
    if (pointer) {
      const b = pick(pointer)
      hover = b?.id ?? -1
      onHover(b, pointer)
      pointer = null
    }
    towers.mesh.material.uniforms.hover.value = hover
    towers.mesh.material.uniforms.pulse.value = elapsed ? Math.max(0, (now - stamp) / elapsed) : 1
    if (growth.length) {
      let done = true
      for (const { b, i, prev, now: startTime, duration } of growth) {
        const f = Math.max(0, Math.min(1, (now - startTime) / duration))
        if (f < 1) done = false
        const h = prev + (b.height - prev) * (1 - (1 - f) ** 3)
        const m = towers.mesh.instanceMatrix
        m.array[i * 16 + 5] = h
        m.array[i * 16 + 13] = h / 2
      }
      towers.mesh.instanceMatrix.needsUpdate = true
      towers.mesh.boundingSphere = null
      if (done) growth = []
    }
    if (now - lastDynamic > 33) {
      for (const { x, z, axis, offset, speed, color } of cars) {
        const p = (((offset + t * speed) % 1) - 0.5) * street
        const sign = offset > 0.5 ? 1 : -1
        const a = axis ? p * sign : street * 0.5 + 0.22 * sign
        const b = axis ? street * 0.5 + 0.22 * sign : p * sign
        traffic.put(x + a, -0.19, z + b, color)
      }
      for (const [i, { path, col }] of paths.entries()) {
        const p = path.getPoint((t * 0.18 + hash(i)) % 1)
        traffic.put(p.x, p.y + 0.22, p.z, col)
      }
      if (layers.fire)
        for (const b of state.buildings.values()) {
          if (!b.fire) continue
          for (let i = 0; i < 5; i++) {
            const v = (hash(i) + t * 0.94) % 1
            flames.put(
              b.x + 0.39 * Math.sin(i * 4.4 + t),
              b.height + 0.18 + v * 1.5,
              b.z + 0.46 * Math.cos(i + t * 3),
              new T.Color(2.65, 0.88 - 0.77 * v, 0.015).multiplyScalar(1.3 - v),
            )
          }
          for (let i = 0; i < 9; i++) {
            const v = (hash(i) + t * 0.77) % 1
            traffic.put(
              b.x + (hash(i + 45) - 0.5) * 0.88,
              b.height + 0.06 + 2.55 * v,
              b.z + Math.sin(t * 2 + i) * 0.39,
              new T.Color(2.3, 1 - v, 0.08).multiplyScalar(1.2 - v),
            )
          }
        }
      movePeople(t)
      flames.update()
      traffic.update()
      lastDynamic = now
    }
    renderer.render(scene, camera)
    onMove(project, controls.getAzimuthalAngle(), controls.getDistance())
  }
  renderer.setAnimationLoop(animate)
  return { draw, home, zoom, focusOn }
}
