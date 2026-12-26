import glyphs from './vendor/icons.js'
import { timeline, number } from './model.js'
import { cityScene } from './scene.js'

const $ = (selector) => document.querySelector(selector)
const $$ = (selector) => [...document.querySelectorAll(selector)]
const icon = (name) =>
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
  glyphs[name] +
  '</svg>'
const escape = (str) =>
  String(str).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const date = (c) => c.date.slice(0, 10)
const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
const overview = $('#overview'),
  seek = $('#seek'),
  modal = $('#modal'),
  panel = $('#inspector')
const demo = 'fel1x-chen/shell-agent'
const embedded = window.gitCityData
const layers = { labels: true, import: true, call: true, people: true, fire: true, debt: true }
const config = { district: null, selected: null, layers }
let data,
  frame,
  snapshot,
  source,
  speed = 1,
  playing = false,
  timer,
  noticeTimer,
  labels = [],
  autoFrame = true
let request
$$('[data-i]').forEach((el) => (el.outerHTML = icon(el.dataset.i)))
$$('button[title]').forEach((b) => b.setAttribute('aria-label', b.title))
const compact = window.matchMedia('(max-width:759px), (max-height:550px)')
function fold(small) {
  overview.classList.toggle('folded', small)
  $('#fold').setAttribute('aria-expanded', !small)
}
fold(compact.matches)
compact.addEventListener('change', (e) => fold(e.matches))
$('#fold').onclick = () => fold(!overview.classList.contains('folded'))

function notice(text) {
  const n = $('#notice')
  n.textContent = text
  n.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => (n.hidden = true), 3600)
}
function closePopups(except) {
  for (const p of $$('.popup')) if (p !== except) p.hidden = true
}
function popup(el) {
  closePopups(el)
  el.hidden = !el.hidden
}
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.anchor')) closePopups()
})
function dialog(title, html) {
  pause()
  closePopups()
  $('#modal h2').textContent = title
  $('#contents').innerHTML = html
  modal.showModal()
}
$('#close').onclick = () => modal.close()
modal.onclick = (e) => {
  if (e.target !== modal) return
  const r = modal.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close()
}
modal.addEventListener('close', () => {
  if (request && $('#repoForm')) request.abort()
})

function hover(b, e) {
  const tip = $('#tooltip')
  $('#city').classList.toggle('aim', !!b)
  tip.hidden = !b
  if (!b) return
  tip.style.setProperty('--c', b.color)
  tip.innerHTML =
    '<b>' +
    escape(b.path) +
    '</b><span>' +
    number(b.lines) +
    ' 行 · ' +
    number(b.edits) +
    ' 次变更' +
    (b.debt ? ' · ' + b.debt + ' 个待办标记' : '') +
    (b.fire ? ' · 修复提交' : '') +
    '</span>'
  tip.style.left = Math.min(e.clientX + 15, innerWidth - tip.offsetWidth - 12) + 'px'
  tip.style.top = Math.max(8, e.clientY - $('header').offsetHeight - tip.offsetHeight - 12) + 'px'
}

function makeLabels() {
  const root = $('#labels')
  root.replaceChildren()
  labels = []
  if (!layers.labels || config.selected != null) return
  for (const d of frame.districts.slice(0, compact.matches ? 3 : 6)) {
    if (config.district && config.district !== d.name) continue
    const el = document.createElement('button')
    el.className = 'tag'
    el.style.setProperty('--c', d.color)
    el.innerHTML = '<i class="color"></i><span>' + escape(d.name) + '</span>'
    el.onclick = () => chooseDistrict(d)
    root.append(el)
    const centre = d.files.reduce((best, b) => {
      const score = (f) => f.height - 0.54 * Math.hypot(d.x - f.x, d.z - f.z)
      return score(b) > score(best) ? b : best
    })
    labels.push({ el, b: centre, w: el.offsetWidth })
  }
}

function track(project, angle, distance) {
  $('#needle').setAttribute('transform', 'rotate(' + (-angle * 180) / Math.PI + ' 42 42)')
  const places = []
  for (const { el, b, w } of labels) {
    const p = project(b.x, b.height + 0.55, b.z)
    const x = Math.round(p.x - w / 2),
      y = Math.round(p.y - (compact.matches ? 37 : 48))
    const hide =
      !p.inFrame ||
      y < 8 ||
      y > innerHeight - 270 ||
      x < 10 ||
      x + w > innerWidth - 67 ||
      (x < overview.offsetWidth + 30 && y < overview.offsetHeight + 32) ||
      places.some(([a, c, t]) => Math.abs(y - c) < 42 && x < a + t + 10 && x + w > a - 10) ||
      distance < 15
    el.hidden = hide
    if (!hide) {
      el.style.transform = 'translate(' + x + 'px,' + y + 'px)'
      places.push([x, y, w])
    }
  }
}
const scene = cityScene($('#city'), (b) => (b ? chooseFile(b) : resetSelection()), hover, track)
function refresh(instant = true) {
  scene.draw(frame, config, instant, Math.min(310, 500 / speed))
  makeLabels()
  drawDistricts()
}
function drawDistricts() {
  const list = $('#districtList')
  const scroll = list.scrollTop
  $('#districtCount').textContent = frame.districts.length
  list.innerHTML = frame.districts
    .map(
      (d) =>
        '<button class="district ' +
        (config.district === d.name ? 'on' : '') +
        '" style="--c:' +
        d.color +
        '" title="' +
        escape(d.name) +
        ' · ' +
        number(d.lines) +
        ' 行"><i class="color"></i><span class="cut">' +
        escape(d.name) +
        '</span><span class="num">' +
        number(d.files.length) +
        '</span></button>',
    )
    .join('')
  list.scrollTop = scroll
  $$('.district').forEach((el, i) => (el.onclick = () => chooseDistrict(frame.districts[i])))
}
function resetSelection() {
  const changed = config.district || config.selected != null
  config.selected = null
  config.district = null
  panel.hidden = true
  if (changed) refresh()
}
function reset() {
  resetSelection()
  autoFrame = true
  scene.home()
}
function chooseDistrict(d) {
  pause()
  if (compact.matches) fold(true)
  if (d.name === config.district) return reset()
  panel.hidden = true
  config.selected = null
  config.district = d.name
  refresh()
  autoFrame = false
  scene.focusOn(
    { ...d, height: d.peak.height },
    Math.max(28, d.peak.height * 2.45, Math.sqrt(d.files.length) * 6.4),
  )
}
function fileRow(b, info = '') {
  return (
    '<button class="item file" data-id="' +
    b.id +
    '" title="' +
    escape(b.path) +
    '"><i class="color" style="--c:' +
    b.color +
    '"></i><span class="cut">' +
    escape(b.path) +
    '</span><small>' +
    escape(info || number(b.lines) + ' 行') +
    '</small></button>'
  )
}
function bindRows(parent) {
  for (const el of parent.querySelectorAll('.file'))
    el.onclick = () => {
      modal.close()
      chooseFile(frame.buildings.get(+el.dataset.id))
    }
}
function chooseFile(b) {
  pause()
  if (compact.matches) fold(true)
  closePopups()
  autoFrame = false
  config.selected = b.id
  config.district = null
  refresh()
  scene.focusOn(b)
  const c = data.commits[b.last]
  const links = new Map()
  for (const [a, z, kind] of frame.links)
    if (a === b.id || z === b.id) {
      const other = a === b.id ? z : a
      if (!links.has(other)) links.set(other, new Set())
      links.get(other).add((a === b.id ? '→ ' : '← ') + (kind === 'import' ? '依赖' : '调用'))
    }
  panel.hidden = false
  panel.innerHTML =
    '<div class="row"><i class="color" style="--c:' +
    b.color +
    '"></i><h2>' +
    escape(b.path.split('/').pop()) +
    '</h2><span class="grow"></span><button class="square" id="exitFile" aria-label="退出文件">' +
    icon('x') +
    '</button></div>' +
    '<p class="path">' +
    escape(b.path) +
    '</p><div class="detail"><small>文件行数</small>' +
    number(b.lines) +
    '</div><div class="detail"><small>变更次数</small>' +
    b.edits +
    '</div>' +
    (b.debt ? '<p class="negative">待办标记 · ' + b.debt + ' 处</p>' : '') +
    (b.fire ? '<p>本次修复提交涉及此文件</p>' : '') +
    '<hr><div class="detail"><small>最近变更</small>' +
    date(c) +
    '</div><button class="item" id="jump"><span class="positive">' +
    escape(c.sha) +
    '</span><span class="cut">' +
    escape(c.author) +
    '</span>' +
    icon('history') +
    '</button>' +
    '<p class="message">' +
    escape(c.message) +
    '</p><h3>关联文件 · ' +
    links.size +
    '</h3>' +
    [...links].map(([id, type]) => fileRow(frame.buildings.get(id), [...type].join(' '))).join('')
  $('#exitFile').onclick = reset
  $('#jump').onclick = () => seekTo(b.last)
  bindRows(panel)
}
function statistics() {
  for (const [key, n] of Object.entries({
    files: frame.buildings.size,
    lines: frame.total,
    commits: frame.index + 1,
    contributors: frame.residents.length,
  })) {
    const el = $('#' + key),
      text = number(n)
    el.textContent = text.length > 9 ? Intl.NumberFormat('en', { notation: 'compact' }).format(n) : text
    el.title = text
    el.classList.toggle('long', text.length > 6)
  }
}

function drawWave() {
  if (!data) return
  const canvas = $('#wave')
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    ctx = canvas.getContext('2d')
  canvas.width = 2 * w
  canvas.height = 2 * h
  ctx.scale(2, 2)
  const n = data.commits.length
  const until = frame.index / Math.max(n - 1, 1)
  const limit = Math.min(n, Math.floor(w / 3))
  const bar = Math.min(8, (w / limit) * 0.62)
  const step = (w - bar) / Math.max(1, limit - 1)
  const levels = Array(limit).fill(0)
  for (let i = 0; i < n; i++) {
    const c = data.commits[i],
      bin = Math.floor((i * limit) / n)
    levels[bin] += c.added + c.removed
  }
  const max = Math.log(2 + Math.max(...levels))
  for (let j = 0; j < limit; j++) {
    const value = Math.log(2 + levels[j]) / max
    const size = Math.max(2.5, (h - 6) * value ** 1.65)
    ctx.fillStyle =
      j / (limit - 1 || 1) <= until ? 'rgba(69,222,208,' + (0.37 + value * 0.57) + ')' : '#334364'
    ctx.fillRect(j * step, h - size - 3, bar, size)
  }
  ctx.fillStyle = '#334464'
  ctx.fillRect(0, h - 3, w, 2)
  ctx.fillStyle = '#51e8d1'
  ctx.fillRect(0, h - 3, w * until, 2)
  $('#marker').style.left = until * 100 + '%'
  const ticks = Math.min(n - 1, Math.max(1, Math.floor(w / 146)))
  const dates = Array.from({ length: ticks + 1 }, (_, i) =>
    date(data.commits[Math.round((i * (n - 1)) / (ticks || 1))]),
  )
  $('#dates').innerHTML = dates
    .map((value, i) => {
      const repeat = i > 0 && i < ticks && (dates[i - 1] === value || dates[ticks] === value)
      return '<span>' + (repeat ? '' : value.replaceAll('-', '.')) + '</span>'
    })
    .join('')
}
new ResizeObserver(drawWave).observe($('#wave'))

function showFrame(index, immediate = false) {
  frame = snapshot(index)
  config.selected = null
  config.district = null
  panel.hidden = true
  const c = data.commits[index]
  $('#sha').textContent = c.sha
  $('#subject').textContent = c.message
  $('#date').textContent = date(c).replaceAll('-', '.')
  $('#by').textContent = c.author
  $('#author .avatar').textContent = initials(c.author)
  $('#progress b').textContent = number(index + 1)
  $('#progress span').textContent = '/ ' + number(data.commits.length)
  seek.value = index
  seek.setAttribute('aria-valuetext', date(c) + ' · ' + c.sha)
  $('#prev').disabled = index === 0
  $('#next').disabled = frame.tip
  $('#play').disabled = data.commits.length === 1
  statistics()
  drawWave()
  refresh(immediate)
  if (autoFrame) scene.home(immediate, Math.min(560, 510 / speed))
}
function seekTo(i) {
  pause()
  autoFrame = true
  showFrame(Math.max(0, Math.min(i, data.commits.length - 1)), true)
}
function setPlay(value) {
  playing = value
  const b = $('#play')
  b.innerHTML = icon(value ? 'pause' : 'play')
  b.title = value ? '暂停（空格）' : '播放历史（空格）'
  b.setAttribute('aria-label', b.title)
}
function pause() {
  clearTimeout(timer)
  if (playing) setPlay(false)
}
function schedule() {
  if (frame.tip) return pause()
  timer = setTimeout(() => {
    showFrame(frame.index + 1)
    schedule()
  }, 620 / speed)
}
function play() {
  if (playing) return pause()
  if (data.commits.length < 2) return
  resetSelection()
  autoFrame = true
  if (frame.tip) showFrame(0, true)
  else scene.home()
  setPlay(true)
  schedule()
}
$('#play').onclick = play
$('#prev').onclick = () => seekTo(frame.index - 1)
$('#next').onclick = () => seekTo(frame.index + 1)
$('#speed').onclick = () => popup($('#speeds'))
for (const value of [0.5, 1, 2, 4, 8]) {
  const el = document.createElement('button')
  el.textContent = value + '×'
  el.classList.toggle('chosen', value === speed)
  el.onclick = () => {
    speed = value
    $('#speed span').textContent = el.textContent
    $$('#speeds button').forEach((b) => b.classList.toggle('chosen', b === el))
    closePopups()
    if (playing) {
      clearTimeout(timer)
      schedule()
    }
  }
  $('#speeds').append(el)
}
seek.oninput = () => seekTo(+seek.value)
seek.onpointermove = (e) => {
  const tip = $('#scrubTime'),
    w = seek.clientWidth
  const pos = Math.max(0, Math.min(e.offsetX, w))
  const i = Math.round((pos / w) * (data.commits.length - 1))
  tip.hidden = false
  tip.textContent = date(data.commits[i]) + ' · #' + (i + 1)
  tip.style.left = Math.min(w - tip.offsetWidth, Math.max(0, pos - tip.offsetWidth / 2)) + 'px'
}
seek.onpointerleave = seek.onpointerup = () => ($('#scrubTime').hidden = true)
$('#commit').onclick = () => {
  const c = data.commits[frame.index]
  const ids = c.edited ?? c.changes.map(([id]) => id)
  dialog(
    '提交详情 · ' + c.sha,
    '<div class="row"><span class="avatar">' +
      escape(initials(c.author)) +
      '</span>' +
      escape(c.author) +
      '<span class="grow"></span>' +
      date(c) +
      '</div>' +
      '<p class="message">' +
      escape(c.message) +
      '</p><div class="row"><span class="positive">+' +
      number(c.added) +
      '</span><span class="negative">−' +
      number(c.removed) +
      '</span> 行</div>' +
      '<h3>本次变更 · ' +
      ids.length +
      ' 个文件</h3><div class="list">' +
      ids
        .map((id) =>
          !frame.buildings.has(id)
            ? '<div class="item"><span class="negative">−</span><span class="cut">' +
              escape(data.files[id]) +
              '</span><small>已删除</small></div>'
            : fileRow(frame.buildings.get(id)),
        )
        .join('') +
      '</div>',
  )
  bindRows(modal)
}
$('#author').onclick = $('#people').onclick = () => {
  const authors = [...frame.residents].sort((a, b) => b[1] - a[1])
  dialog(
    '城市居民 · ' + authors.length,
    '<div class="list">' +
      authors
        .map(
          ([name, n]) =>
            '<button class="item"><span class="avatar">' +
            escape(initials(name)) +
            '</span><span class="cut">' +
            escape(name) +
            '</span><small>' +
            n +
            ' 次提交</small>' +
            icon('chevron-right') +
            '</button>',
        )
        .join('') +
      '</div><p>选择贡献者，跳转到此人截至当前画面的最近一次提交。</p>',
  )
  $$('#contents .item').forEach(
    (el, i) =>
      (el.onclick = () => {
        modal.close()
        seekTo(data.commits.findLastIndex((c, k) => k <= frame.index && c.author === authors[i][0]))
      }),
  )
}

function showLayers() {
  const options = [
    ['labels', 'map-pin', '街区名称', frame.districts.length],
    ['call', 'route', '函数调用', frame.links.filter((l) => l[2] === 'call').length],
    ['import', 'waypoints', '模块依赖', frame.links.filter((l) => l[2] === 'import').length],
    ['people', 'users', '城市居民', frame.residents.length],
    ['fire', 'flame', '修复记录', [...frame.buildings.values()].filter((b) => b.fire).length],
    ['debt', 'triangle-alert', '技术债标记', [...frame.buildings.values()].filter((b) => b.debt).length],
  ]
  $('#switches').innerHTML = options
    .map(
      ([id, glyph, label, n]) =>
        '<button role="switch" aria-checked="' +
        layers[id] +
        '" class="' +
        (layers[id] ? 'on' : '') +
        '">' +
        icon(glyph) +
        '<span>' +
        label +
        '</span><small>' +
        n +
        '</small></button>',
    )
    .join('')
  $$('#switches button').forEach(
    (el, i) =>
      (el.onclick = () => {
        const id = options[i][0]
        layers[id] = !layers[id]
        el.setAttribute('aria-checked', layers[id])
        el.classList.toggle('on', layers[id])
        refresh()
      }),
  )
}
$('#layer').onclick = () => {
  pause()
  showLayers()
  popup($('#layerPanel'))
}
$('#search').onclick = () => {
  dialog(
    '搜索文件',
    '<input autofocus id="query" class="field" type="search" placeholder="输入文件名或路径…" autocomplete="off"><h3 id="matches"></h3><div class="list"></div>',
  )
  const input = $('#query')
  const files = [...frame.buildings.values()].sort((a, b) => b.lines - a.lines)
  input.oninput = () => {
    const q = input.value.trim().toLowerCase()
    const results = files.filter((b) => b.path.toLowerCase().includes(q))
    $('#matches').textContent = results.length
      ? '当前提交 · ' + results.length + ' 个文件' + (results.length > 100 ? '，显示前 100 个' : '')
      : '当前提交没有匹配的文件'
    $('#contents .list').innerHTML = results
      .slice(0, 100)
      .map((b) => fileRow(b))
      .join('')
    bindRows(modal)
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      $('#contents .file')?.click()
    }
  }
  input.oninput()
  input.focus()
}
$('#help').onclick = () => {
  dialog(
    '探索 GitCity',
    '<div class="guide"><b>旋转 / 平移</b><span>左键拖动 / 右键拖动，触屏用单指 / 双指拖动</span><b>缩放</b><span>滚轮或双指捏合</span><b>定位</b><span>点击街区或建筑，按 H 回到全景</span><b>历史回放</b><span>空格播放或暂停，← → 逐次查看提交。时间轴按提交排列，柱高反映增删行数。</span><b>快捷键</b><span>/ 搜索文件　F 全屏　Esc 退出选择</span></div><hr>' +
      '<div class="guide"><b>建筑 / 街区</b><span>每个文件对应一栋楼，楼高按文本行数缩放。主色区分顶层目录，子目录用相近色，根目录标为 /。</span><b>道路 / 高架桥</b><span>静态推断 Python 与 JS / TS 的跨文件调用和导入。全景展示代表性连接，点击建筑查看关联文件。</span><b>居民</b><span>按提交作者姓名统计。点击贡献者可跳转至其最近提交。</span><b>火灾</b><span>提交标题含 fix、bug、修复等词时，标亮这次改动的建筑，供回顾修复记录。</span><b>技术债</b><span>带 TODO、FIXME 或 HACK 标记的文件呈锈色。二进制和超过 1 MiB 的文件不分析标记与依赖。</span></div>',
  )
}
function fileName(branch) {
  if (!branch || branch === 'main') return 'shell-agent.json'
  return 'shell-agent-' + branch + '.json'
}
async function load(repo, branch, local = false) {
  pause()
  closePopups()
  request?.abort()
  const controller = new AbortController()
  request = controller
  const url = local
    ? fileName(branch)
    : '/api/city?' + new URLSearchParams({ repo, ...(branch ? { branch } : {}) })
  const form = modal.open && $('#repoForm')
  if (form) {
    $('#error').textContent = ''
    $('#submit').disabled = true
    $('#submit').textContent = '生成中…'
  } else $('#busy').hidden = false
  let result
  try {
    if (embedded) result = embedded[url]
    else {
      const res = await fetch(url, { signal: controller.signal })
      if (!res.headers.get('content-type')?.includes('application/json'))
        throw Error('请使用 GitCity 启动器运行仓库导入。')
      result = await res.json()
      if (!res.ok) throw Error(result.error)
    }
  } catch (err) {
    if (controller.signal.aborted) return
    const msg = err.message === 'Failed to fetch' ? '无法连接本地服务，请重新启动 GitCity。' : err.message
    if (form) $('#error').textContent = msg
    else notice(msg)
    return
  } finally {
    if (request === controller) {
      $('#busy').hidden = true
      if (form) {
        $('#submit').disabled = false
        $('#submit').textContent = '生成城市'
      }
      request = null
    }
  }
  modal.close()
  data = result
  source = local
  config.authors = data.commits.map((c) => c.author)
  snapshot = timeline(data)
  $('#owner').textContent = data.name.split('/')[0]
  $('#name').textContent = data.name.split('/')[1]
  $('#branch span').textContent = data.branch
  document.title = data.name + ' · GitCity'
  seek.max = data.commits.length - 1
  seek.disabled = data.commits.length === 1
  autoFrame = true
  showFrame(data.commits.length - 1, true)
}
$('#branch').onclick = () => {
  pause()
  const list = $('#branches')
  list.innerHTML = data.branches
    .map(
      (b) =>
        '<button class="' +
        (b === data.branch ? 'chosen' : '') +
        '">' +
        icon('git-branch') +
        '<span class="cut">' +
        escape(b) +
        '</span>' +
        (b === data.branch ? icon('check') : '') +
        '</button>',
    )
    .join('')
  list.querySelectorAll('button').forEach(
    (el, i) =>
      (el.onclick = () => {
        closePopups()
        if (data.branches[i] !== data.branch) load(data.name, data.branches[i], source)
      }),
  )
  popup(list)
}
$('#repo').onclick = $('#import').onclick = () => {
  dialog(
    '切换仓库',
    (embedded
      ? '<p>离线版内置 Shell Agent 的三个分支。要导入其他仓库，请打开 <a href="http://127.0.0.1:8765/" target="_blank" rel="noopener">GitCity 本地服务</a>，或在项目目录双击 GitCity.cmd 启动。</p>'
      : '<form id="repoForm"><input autofocus required id="url" class="field" placeholder="https://github.com/owner/repo" autocomplete="off" aria-label="GitHub 仓库地址"><button id="submit" class="primary">生成城市</button></form><p id="error" class="error" role="alert"></p><p>输入 GitHub 公开仓库地址或 owner/repo。将下载 Git 历史并在本机解析，大型仓库需要更多时间。</p>') +
      '<h3>本地示例</h3><button class="item" id="sample">' +
      icon('building-2') +
      '<span class="cut">' +
      demo +
      '</span><small>3 个分支</small>' +
      icon('chevron-right') +
      '</button>',
  )
  $('#sample').onclick = () => load(demo, 'main', true)
  if (!embedded)
    $('#repoForm').onsubmit = (e) => {
      e.preventDefault()
      load($('#url').value.trim())
    }
}
$('#brand').onclick = $('#compass').onclick = $('#reset').onclick = reset
$('#zoomIn').onclick = () => {
  autoFrame = false
  scene.zoom(0.73)
}
$('#zoomOut').onclick = () => {
  autoFrame = false
  scene.zoom(1.36)
}
$('#city').addEventListener('wheel', () => (autoFrame = false), { passive: true })
$('#city').addEventListener('pointerdown', () => (autoFrame = false))
$('#fullscreen').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
document.onfullscreenchange = () =>
  ($('#fullscreen').innerHTML = icon(document.fullscreenElement ? 'minimize' : 'maximize'))
document.addEventListener('keydown', (e) => {
  if (modal.open || !frame) return
  if (e.key === 'Escape') {
    if ($$('.popup:not([hidden])').length) closePopups()
    else reset()
  } else if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
    e.preventDefault()
    $('#search').click()
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault()
    seekTo(frame.index + (e.key === 'ArrowRight' ? 1 : -1))
  } else if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) play()
  } else if (e.key === 'h') reset()
  else if (e.key === 'f') $('#fullscreen').click()
  else if (e.key === '?') $('#help').click()
})

load(demo, 'main', true)
