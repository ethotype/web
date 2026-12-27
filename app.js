import * as read from './read.js'

const $ = id => document.getElementById(id)
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v != null && e.setAttribute(k, v)
  e.append(...kids.flat().filter(k => k != null))
  return e
}
const short = s => s.length > 20 ? s.slice(0, 10) + '…' + s.slice(-6) : s
const bytes = n => n.toLocaleString('en') + ' bytes'

let data = { start: [], names: {}, checked: {}, contracts: {}, lean: {}, blocks: {} }
const publishers = new Map()  // name -> what it publishes, or an Error
const STORE = 'ethotype.names'

const added = () => { try { return JSON.parse(localStorage.getItem(STORE)) || [] } catch { return [] } }
const remember = name => { try { localStorage.setItem(STORE, JSON.stringify([...new Set([...added(), name])].slice(-12))) } catch {} }

async function load(name) {
  if (publishers.has(name)) return publishers.get(name)
  const p = await read.publisher(name, data.names[name])
  await Promise.all([
    ...p.proofs.map(async x => { try { Object.assign(x, await read.proof(x.cid), { fits: true }) } catch { x.claim = '' } }),
    ...p.rules.map(async r => { r.inputs = await read.inputs(r.cid).catch(() => []) })
  ])
  // The first line of a proof has to say the same as the list that names it
  p.proofs = p.proofs.filter(x => x.claim)
  publishers.set(name, p)
  return p
}

// What is known, over all publishers that are loaded
const known = () => [...publishers.values()]
const ruleOf = cid => { for (const p of known()) { const r = p.rules.find(r => r.cid === cid); if (r) return { p, r } } }
const proofsOf = test => [...new Map(known().flatMap(p => p.proofs).filter(test).map(x => [x.cid, x])).values()]
const contract = hash => data.contracts[hash]?.name || short(hash)
const wallet = r => (r?.inputs || []).filter(i => i.startsWith('wallet:')).map(i => i.slice(7))

function verdict(x) {
  const sure = data.checked[x.cid], needs = wallet(ruleOf(x.rule)?.r)
  if (x.claim === 'IFF' || x.claim === 'IF') return h('span', { class: sure ? 'v dep' : 'v said' }, (sure ? 'Depends on ' : 'Claims to depend on ') + (needs.join(' and ') || 'live values'))
  return sure === x.claim ? h('span', { class: 'v ' + x.claim.toLowerCase() }, x.claim) : h('span', { class: 'v said' }, 'Claims ' + x.claim)
}
const chip = x => h('a', { class: 'chip', href: '#' + x.cid }, h('span', {}, contract(x.contract)), verdict(x))
const line = (p, r) => {
  const proofs = proofsOf(x => x.rule === r.cid)
  return h('div', { class: 'rule' },
    h('div', {}, h('a', { class: 'q', href: '#' + r.cid }, r.summary || r.label), h('small', {}, p.name.length < 40 ? p.name + '/' + r.label : r.label)),
    h('div', { class: 'chips' }, proofs.length ? proofs.map(chip) : h('span', { class: 'none' }, 'No proof yet')))
}
const section = p => h('section', { class: 'pub' }, h('h2', {}, h('a', { href: '#' + p.name }, p.name.length < 40 ? p.name : short(p.name))), p.rules.map(r => line(p, r)))
const copy = (button, text) => navigator.clipboard.writeText(text).then(() => { const was = button.textContent; button.textContent = 'Copied'; setTimeout(() => { button.textContent = was }, 1400) }, () => {})
const run = text => h('div', { class: 'box run' }, h('pre', {}, text), h('button', { onclick: e => copy(e.currentTarget, text) }, 'Copy'))
const facts = rows => h('dl', {}, rows.filter(r => r[1]).flatMap(([k, v]) => [h('dt', {}, k), h('dd', { class: typeof v === 'string' && v.length > 30 ? 'id' : null }, v)]))
const command = (cid, target = '0x…') => {
  const found = ruleOf(cid), inputs = wallet(found?.r).map(n => ` \\\n  --input ${n}=0x…`).join('')
  return `ethotype check ${found ? found.p.name + '/' + found.r.label : cid} \\\n  ${target}${inputs}`
}

const pages = {
  publisher(p) {
    const at = read.isName(p.name) && read.place(p.name)
    return [h('h1', {}, at ? p.name : 'A root of rules and proofs'),
      facts([['Root', p.root], at && ['Record', at.kind + ' ' + at.key], ['Rules', String(p.rules.length)], ['Proofs', String(p.proofs.length)]].filter(Boolean)),
      p.missing ? h('p', { class: 'none' }, 'One list of proofs could not be read.') : null,
      h('h2', {}, 'Rules'), h('div', { class: 'pub' }, p.rules.map(r => line(p, r))),
      h('h2', {}, 'On your machine'), run('ethotype list ' + p.name)]
  },
  rule(cid, found) {
    const r = found?.r || { label: 'A rule', cid }, proofs = proofsOf(x => x.rule === cid)
    return [h('h1', {}, r.summary || r.label), h('p', { class: 'id' }, found ? found.p.name + '/' + r.label : cid),
      r.fail ? h('p', { class: 'text' }, h('b', {}, 'FAIL means: '), r.fail) : null,
      h('h2', {}, 'Proofs'), h('div', { class: 'chips', style: 'max-width:520px' }, proofs.length ? proofs.map(chip) : h('p', { class: 'none' }, 'No proof yet')),
      h('h2', {}, 'Check a contract'), run(command(cid)),
      data.lean[cid] ? [h('h2', {}, 'The rule in Lean'), h('div', { class: 'box' }, h('pre', {}, data.lean[cid]))] : null,
      facts([['ID', cid]])].flat()
  },
  proof(x) {
    const found = ruleOf(x.rule), at = data.contracts[x.contract]?.address, needs = x.claim[0] === 'I', v = verdict(x)
    v.className = v.className.replace('v ', 'verdict v ')
    return [h('p', {}, v), h('h1', {}, h('a', { href: '#' + x.contract, style: 'color:inherit' }, contract(x.contract))),
      h('p', { class: 'text' }, h('a', { href: '#' + x.rule }, found?.r.summary || short(x.rule))),
      needs ? h('p', { class: 'text' }, `You name the ${wallet(found?.r).join(' and the ') || 'values'}, and the check decides with this one proof.`) : null,
      facts([['Proof', x.cid], ['Contract', bytes(x.size) + ', SHA-256 ' + x.contract], ['Address', at],
        ['Size', bytes(x.packed)], ['Checked', data.checked[x.cid] && 'with ethotype on ' + data.day]]),
      h('h2', {}, 'Check it yourself'), run(command(x.rule, at || (needs ? '0x…' : 'runtime.hex')))]
  },
  contract(hash, address) {
    const proofs = proofsOf(x => x.contract === hash)
    const at = address || data.contracts[hash]?.address
    return [h('h1', {}, data.contracts[hash]?.name || 'Contract ' + short(address || hash)),
      facts([['Address', at], ['Code', 'SHA-256 ' + hash]]),
      h('h2', {}, 'Proven rules'),
      proofs.length ? h('div', { class: 'pub' }, proofs.map(x => { const f = ruleOf(x.rule); return h('div', { class: 'rule' }, h('a', { href: '#' + x.rule }, f?.r.summary || short(x.rule)), h('div', { class: 'chips' }, h('a', { class: 'chip', href: '#' + x.cid }, h('span', {}, 'Open the proof'), verdict(x)))) })) : h('p', { class: 'none' }, 'No proof yet'),
      h('h2', {}, 'Prove another rule'), run('ethotype init johba37.eth/sole-exit-permission-48h')]
  },
  all() {
    return known().map(section)
  }
}

// Decide what somebody looks for, and answer with a page
async function answer(q) {
  if (!q) return pages.all()
  if (read.isName(q)) { const p = await load(q); if (!data.names[q]) { remember(q); tries() } return pages.publisher(p) }
  if (/^0x[0-9a-f]{40}$/.test(q)) {
    const kept = Object.entries(data.contracts).find(([, c]) => c.address?.toLowerCase() === q)
    let code
    try { code = await read.code(q) } catch (e) { if (kept) return pages.contract(kept[0], kept[1].address); throw e }
    if (!code.length) throw Error('There is no contract at this address on Ethereum')
    return pages.contract(read.hex(await read.sha256(code)), kept?.[1].address || q)
  }
  if (/^[0-9a-f]{64}$/.test(q)) return pages.contract(q)
  if (/^(0x)?([0-9a-f]{2})+$/.test(q)) return pages.contract(read.hex(await read.sha256(read.unhex(q))))
  if (!read.isCid(q)) throw Error('Enter a name such as johba37.eth, a contract address, or an ID that starts with baf')
  const found = ruleOf(q)
  if (found) return pages.rule(q, found)
  const x = proofsOf(x => x.cid === q)[0]
  if (x) return pages.proof(x)
  if (q.startsWith('bafy')) { const b = read.cbor(await read.block(q)); if (!b.predicate) throw Error('This ID is no rule, proof or root'); return pages.rule(q) }
  return (await read.block(q))[0] === 123 ? pages.publisher(await load(q)) : pages.proof(await read.proof(q))
}

const tries = () => $('tries').replaceChildren(...[...new Set([...Object.keys(data.names), ...data.start, ...added()])].map(n => h('a', { class: 'tag', href: '#' + n }, n)),
  ...Object.values(data.contracts).filter(c => c.address).map(c => h('a', { class: 'tag', href: '#' + c.address.toLowerCase() }, c.name)))

// The walk from a name to a proof, with the real blocks
const marked = (text, link) => { const i = link ? text.indexOf(link) : -1; return i < 0 ? [text] : [text.slice(0, i), h('mark', {}, link), text.slice(i + link.length)] }
function chain(name) {
  const p = publishers.get(name)
  $('which').replaceChildren(...known().filter(p => read.isName(p.name)).map(o => h('button', { class: 'tag', 'aria-pressed': String(o === p), onclick: () => chain(o.name) }, o.name)))
  if (!p?.proofs.length) return
  const x = p.proofs.find(x => x.claim === 'PASS') || p.proofs[0], r = p.rules.find(r => r.cid === x.rule) || p.rules[0], at = read.place(name), index = p.top.proofs[0]
  const step = (title, about, text, link) => h('li', {}, h('div', {}, h('h3', {}, title), h('p', {}, about)), h('pre', {}, marked(text, link)))
  const entry = JSON.stringify({ format: 'pcc-catalog-v1', properties: { [r.label]: { cid: r.cid, summary: r.summary } } }, null, 2)
  $('chain').replaceChildren(
    step('The name', `One ${at.kind}. Whoever owns the name decides what it publishes.`, `${at.on}\n${at.key}\n${at.value(p.root)}`, p.root),
    step('The root', 'Says where the rules and the proofs are.', JSON.stringify(p.top, null, 2), p.top.rules),
    step('The rules', `Each rule has a short name and an ID. This is one of ${p.rules.length}.`, entry, r.cid),
    step('The list of proofs', `From a rule and a contract to a proof. This is one of ${p.proofs.length}. The list needs no trust, because every proof is checked.`,
      `pcc-index-v1  ${index}\n\n${x.rule}\n  ${x.contract}\n    ${x.cid}`, x.cid),
    step('The proof', `Its first line says what it proves: this rule, for these ${bytes(x.size)} of code. Lean checks the rest.`, x.line, 'PASS'))
}

let turn = 0
async function show() {
  const q = decodeURIComponent(location.hash.slice(1)).trim(), page = !q || q === 'home' ? 'home' : q === 'formats' ? 'formats' : 'explore', mine = ++turn
  for (const id of ['home', 'explore', 'formats']) $('page-' + id).hidden = id !== page
  for (const a of document.querySelectorAll('nav a')) a.toggleAttribute('aria-current', a.hash === '#' + page)
  scrollTo(0, 0)
  await ready
  if (mine !== turn || page !== 'explore') return
  const ask = q === 'explore' ? '' : /^0x/i.test(q) ? q.toLowerCase() : q
  if (document.activeElement !== $('q')) $('q').value = ask
  $('title').hidden = !!ask
  const wait = setTimeout(() => $('out').replaceChildren(h('p', { class: 'none' }, 'Reading…')), 150)
  let result
  try { result = await answer(ask) } catch (e) { result = [h('h1', {}, 'Nothing found'), h('p', { class: 'text' }, e.message + '.')] }
  clearTimeout(wait)
  if (mine === turn) $('out').replaceChildren(...result.filter(Boolean))
}

const ready = (async () => {
  try { data = { ...data, ...await (await fetch('data.json')).json() } } catch {}
  read.keep(data.blocks)
  tries()
  await Promise.allSettled([...Object.keys(data.names), ...data.start].map(load))
  // Contracts that are in use come first
  const weight = r => proofsOf(x => x.rule === r.cid).reduce((n, x) => n + (data.contracts[x.contract]?.address && x.claim === 'PASS' ? 3 : 1), 0)
  const best = known().flatMap(p => p.rules.filter(r => p.proofs.some(x => x.rule === r.cid)).map(r => [p, r])).sort((a, b) => weight(b[1]) - weight(a[1])).slice(0, 4)
  $('latest').replaceChildren(h('div', { class: 'pub', style: 'margin-bottom:24px' }, best.map(([p, r]) => line(p, r))))
  chain(known().find(p => p.proofs.length)?.name)
})()

$('find').addEventListener('submit', e => {
  e.preventDefault()
  const q = $('q').value.trim().toLowerCase()
  $('q').blur()
  if (location.hash.slice(1) === q) show(); else location.hash = q || 'explore'
})
document.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (b) copy(b.firstElementChild, b.dataset.copy) })
addEventListener('hashchange', show)
show()
