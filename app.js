import * as read from './read.js'
import { table, page, fair, owner } from './feed.js'

const $ = id => document.getElementById(id)
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v != null && e.setAttribute(k, v)
  e.append(...kids.flat().filter(k => k != null))
  return e
}
const short = s => s.length > 20 ? s.slice(0, 10) + '…' + s.slice(-6) : s
const bytes = n => n.toLocaleString('en') + ' bytes'
const plural = (n, word) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`
const counts = ({ proofs, rules }) => [proofs && plural(proofs, 'proof'), rules && plural(rules, 'rule')].filter(Boolean).join(', ')
const host = url => url.replace(/^https?:\/\//, '')

let data = { day: '', indexers: [], names: {}, checked: {}, contracts: {}, lean: {}, blocks: {} }
const publishers = new Map()   // names that this page has read by itself

/** live: what the name says now. Until that is there, or if nobody answers, the state that came with the page counts. */
async function load(name, live) {
  const old = publishers.get(name)
  if (old && (old.live || !live)) return old
  let p
  try { p = await read.publisher(name, live ? undefined : data.names[name], 60) } catch (e) { if (old) return old; throw e }
  p.live = live
  // The first line of a proof has to say the same as the list that names it
  p.proofs = (await Promise.all(p.proofs.slice(0, 60).map(async x => {
    const proof = await read.proof(x.cid).catch(() => ({}))
    return proof.cid && read.agrees(proof, x) && { ...x, ...proof }
  }))).filter(Boolean)
  publishers.set(name, p)
  return p
}

// ---- What is new, from this page and from the indexes ----

let own
function local(ask) {
  if (!own) {
    const mine = new Map([...publishers].filter(([name]) => data.names[name])), seen = { proofs: {}, rules: {} }, day = Date.parse(data.day) / 1000 || 0
    for (const [by, p] of mine) {
      for (const r of p.rules) seen.rules[r.cid] ??= { by, seen: day, label: r.label, summary: r.summary, model: r.model }
      for (const x of p.proofs) seen.proofs[x.cid] ??= { by, seen: day, claim: x.claim, size: x.size }
    }
    own = table({ publishers: mine, seen, accepted: new Set(Object.keys(data.checked)), refused: new Set(), home: mine.get(read.HOME)?.replaced })
  }
  const found = page(own, data.contracts, ask)
  found.proofs.forEach(x => { x.on = data.day })
  return found
}

/** wide: ask the indexes too. Several of them are put together: the first one that saw a proof says when. */
async function feed(ask, wide) {
  const query = new URLSearchParams(Object.entries(ask).filter(([, v]) => v))
  const answers = wide ? await Promise.allSettled(data.indexers.map(async at => {
    const answer = await fetch(`${at}/feed?${query}`, { signal: AbortSignal.timeout(8000), credentials: 'omit' })
    if (!answer.ok) throw Error()
    const found = await answer.json()
    found.proofs.forEach(x => { x.checks = x.checked ? [host(at)] : [] })
    return found
  })) : []
  const all = [local(ask), ...answers.filter(a => a.status === 'fulfilled').map(a => a.value)]
  const rows = new Map(), rules = {}, models = {}, writers = new Map(), contracts = Object.assign({}, ...all.map(f => f.contracts), data.contracts)
  for (const f of all) {
    for (const x of f.proofs) {
      const key = x.rule + x.contract, old = rows.get(key)
      rows.set(key, old ? { ...x.seen < old.seen ? x : old, checked: x.checked || old.checked, checks: [...old.checks || [], ...x.checks || []], on: old.on || x.on } : x)
    }
    // Only the author of a rule can replace it, so this never comes from somebody else
    for (const [cid, r] of Object.entries(f.rules)) rules[cid] = { ...r, model: r.model || rules[cid]?.model || '', replaced: r.replaced || (rules[cid]?.by === r.by ? rules[cid].replaced : undefined), proofs: Math.max(r.proofs, rules[cid]?.proofs || 0) }
    // An index of before knows no models. What several say about one is put together
    for (const [cid, m] of Object.entries(f.models || {})) {
      const old = models[cid] || { rules: 0, by: [], chains: {} }, chains = { ...old.chains }
      for (const [chain, starts] of Object.entries(m.chains)) chains[chain] = [...new Set([...chains[chain] || [], ...starts])].sort((a, b) => a - b)
      // What a publisher says about a model: the first answer that has its words counts, and this page's own reading comes first
      const said = old.said || m.said ? [...old.said || [], ...(Array.isArray(m.said) ? m.said : []).filter(s => !(old.said || []).some(o => o.by === s.by))] : null
      models[cid] = { rules: Math.max(old.rules, m.rules), by: [...new Set([...old.by, ...m.by])].sort(), chains, ...(said ? { said } : {}) }
    }
    for (const w of f.writers) { const old = writers.get(w.name); writers.set(w.name, old ? { ...w, rules: Math.max(w.rules, old.rules), proofs: Math.max(w.proofs, old.proofs) } : w) }
  }
  Object.assign(known.contracts, contracts); Object.assign(known.rules, rules); Object.assign(known.models, models)
  return {
    proofs: [...rows.values()].sort((a, b) => b.seen - a.seen), rules, contracts, models, writers: [...writers.values()].sort((a, b) => b.seen - a.seen),
    open: [...new Set(all.flatMap(f => f.open))].filter(cid => rules[cid] && !rules[cid].proofs && !rules[cid].replaced),
    // An index that does not list rules yet still names those without a proof
    shown: fair(all.flatMap(f => [...f.shown || [], ...f.open]), cid => rules[cid]),
    next: Math.max(...all.map(f => f.next || 0)), heard: all.length - 1, listed: all.slice(1).some(f => f.writers.some(w => w.name === ask.by))
  }
}
const known = { contracts: {}, rules: {}, models: {} }

/** Ask the indexes to read a name now. */
async function add(name, contracts = []) {
  const answers = await Promise.all(data.indexers.map(at => fetch(at + '/add', { method: 'POST', signal: AbortSignal.timeout(60000), credentials: 'omit', body: JSON.stringify({ name, contracts }) }).then(r => r.json()).catch(() => null)))
  const said = answers.find(a => a && !a.error) || answers.find(Boolean)
  if (!said) throw Error('No index answered. Try again in a few minutes')
  if (said.error) throw Error(said.error)
  return said
}

// ---- Pieces of a page ----

const COLORS = ['#2949ed', '#8ea2ff', '#10153a', '#a7c02a', '#e4ff57', '#08a06c', '#ff8a5c', '#c9a2ff']
function mark(name) {
  let n = 7
  for (const c of name) n = (n * 31 + c.charCodeAt(0)) >>> 0
  n = Math.imul(n ^ n >>> 15, 0x85ebca6b); n = Math.imul(n ^ n >>> 13, 0xc2b2ae35); n = (n ^ n >>> 16) >>> 0
  const box = h('span', { class: 'mark', 'aria-hidden': 'true' }), ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 36 38')
  const paths = ['m1 28 17-9 17 9-17 9z', 'm1 19 17-9 17 9-17 9z', 'M1 10 18 1l17 9-17 9z']
  let last = -1
  paths.forEach((d, i) => {
    let c = (n >>> i * 5) % 8
    if (c === last) c = (c + 3) % 8
    last = c
    const e = document.createElementNS(ns, 'path')
    e.setAttribute('d', d); e.setAttribute('fill', COLORS[c]); svg.append(e)
  })
  box.append(svg)
  return box
}
function ago(x) {
  const day = new Date(x.seen * 1000).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })
  if (x.on) return day
  const m = Math.max(0, Math.floor(Date.now() / 60000 - x.seen / 60))
  return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 120 ? 'an hour ago' : m < 1440 ? `${Math.floor(m / 60)} hours ago` : m < 2880 ? 'yesterday' : m < 20160 ? `${Math.floor(m / 1440)} days ago` : day
}
const title = hash => known.contracts[hash]?.name || short(known.contracts[hash]?.address || hash)
const says = x => x.claim[0] === 'I' ? (x.checked ? 'depends on values' : 'claims to depend on values') : (x.checked ? '' : 'claims ') + x.claim
const question = cid => known.rules[cid]?.summary || known.rules[cid]?.label || short(cid)
// What a command can use. The name of an old rule leads to the new one, so only its ID still means the old one
const label = cid => { const r = known.rules[cid]; return r?.label && !r.replaced && read.isName(r.by) ? r.by + '/' + r.label : cid }
const titled = cid => { const r = known.rules[cid]; return r?.label ? (read.isName(r.by) ? r.by + '/' : '') + r.label + (!r.replaced ? '' : r.replaced.kind === 'wrong' ? ', withdrawn' : ', older version') : cid }
// The sign of each kind is its layer of the mark: a rule on top, a proof in the middle, the code at the bottom.
// An environment is the box that they are in.
const LAYERS = ['M1 10 18 1l17 9-17 9z', 'm1 19 5.6-3 11.4 6 11.4-6 5.6 3-17 9z', 'm1 28 5.6-3 11.4 6 11.4-6 5.6 3-17 9z']
function sign(kind) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg')
  const add = (d, name) => { const path = document.createElementNS(ns, 'path'); path.setAttribute('d', d); if (name) path.setAttribute('class', name); svg.append(path) }
  svg.setAttribute('viewBox', '0 0 36 38')
  if (kind === 'env') { add('M1 10 18 1l17 9v18l-17 9-17-9z', 'box'); add('m1 10 17 9 17-9M18 19v18', 'box') }
  else LAYERS.forEach((d, i) => add(d, i === ['rule', 'proof', 'code'].indexOf(kind) ? 'on' : ''))
  return h('span', { class: 'sign ' + kind, 'aria-hidden': 'true' }, svg)
}
/** The heading of a list, and the line over the title of a page: the sign and the word for the kind. */
const kind = (tag, which, word) => h(tag, { class: 'kind' }, sign(which), word)
const who = name => h('a', { class: 'who', href: '#' + name }, mark(name), h('span', {}, read.isName(name) ? name : 'Without a name'))

/** What a proof says, as its mark. One that no index has checked is only a claim. */
const tone = x => 'pill ' + (!x.checked ? 'claim' : x.claim[0] === 'I' ? 'dep' : x.claim.toLowerCase())
const verdict = x => h('a', { class: tone(x), href: '#' + x.cid }, says(x))
/** One proof in one line. A page about a writer, a rule or a contract leaves out what its title says already. */
const row = (x, without = '') => h('li', { class: 'proved' },
  verdict(x),
  without === 'contract' ? null : h('a', { class: 'q', href: '#' + x.contract }, title(x.contract)),
  without === 'rule' ? null : h('a', { class: 'id', href: '#' + x.rule, title: question(x.rule) }, known.rules[x.rule]?.label || short(x.rule)),
  without === 'who' ? null : who(x.by),
  h('small', {}, ago(x)))
/** Who has more than the list shows */
const rest = names => names.length ? h('p', { class: 'more' }, 'More by ', names.flatMap((name, i) => [i ? ', ' : '', h('a', { href: '#' + name }, name)])) : null
const rows = (list, without) => list.length ? [h('ol', { class: 'proofs' + (without ? ' less' : '') }, list.map(x => row(x, without))), rest([...new Set(list.filter(x => x.more && read.isName(x.by)).map(x => x.by))])]
  : h('p', { class: 'none' }, 'No proof yet')
/** One rule as a card: its name, its question, and how many proofs it has. */
const rule = (cid, by = true) => { const r = known.rules[cid] || {}; return h('li', { class: 'card rule' },
  h('a', { class: 'name', href: '#' + cid }, sign('rule'), h('span', {}, (r.label || short(cid)) + (!r.replaced ? '' : r.replaced.kind === 'wrong' ? ', withdrawn' : ', older version'))),
  r.summary ? h('p', { class: 'q' }, r.summary) : null,
  h('div', { class: 'foot' }, by && r.by ? who(r.by) : h('span', {}), h('a', { class: 'pill' + (r.proofs ? ' pass' : ''), href: '#' + cid }, r.proofs ? plural(r.proofs, 'proof') : 'Prove it'))) }
const listing = f => {
  const here = new Map(), by = cid => known.rules[cid].by
  for (const cid of f.shown) here.set(by(cid), (here.get(by(cid)) || 0) + 1)
  // The name that has rules which are not in the list, for each owner
  const more = new Map(f.writers.filter(w => read.isName(w.name) && w.rules > (here.get(w.name) || 0)).map(w => [owner(w.name), w.name]))
  return [h('ol', { class: 'cards' }, f.shown.map(cid => rule(cid))), rest([...new Set(f.shown.map(cid => more.get(owner(by(cid)))).filter(Boolean))])]
}
// ---- Environments: the models that rules are written for, and the chains that publishers say they describe ----

// A place is where code runs: a chain today, and any other machine with a name of its own later
const PLACES = { 'eip155:1': 'Ethereum' }
const month = at => new Date(at * 1000).toLocaleDateString('en', { month: 'short', year: 'numeric' })
const placed = m => Object.keys(m.chains).length > 0
// A model without parts describes no machine. Its rules read the code alone
const bare = new Set()
const weigh = models => Promise.all(Object.entries(models).filter(([cid, m]) => !placed(m) && !bare.has(cid)).map(async ([cid]) => {
  try { if (!read.cbor(await read.block(cid)).parts?.length) bare.add(cid) } catch {}
}))
const where = (cid, m) => Object.keys(m.chains).map(c => PLACES[c] || c).join(', ') || (bare.has(cid) ? 'The code alone' : 'An environment')
const since = (cid, m) => bare.has(cid) ? 'no machine behind it' : Object.values(m.chains).map(at => at.length < 2 ? 'the version of ' + month(at[0]) : `${at.length} versions, ${month(at[0])} to ${month(at.at(-1))}`).join(', ')
const BARE = 'code-alone'   // what every reader calls a model without parts; no document gives it to a model
/** What the publishers that this page has read say about a model. Each one speaks for itself, so each word comes with its name. */
const said = cid => {
  const own = [...publishers].filter(([name]) => read.isName(name)).flatMap(([name, p]) => (p.models || []).filter(m => m.cid === cid).map(m => ({ ...m, by: name })))
  // An index can pass on the words of publishers that this page has not read. A feed without them leaves it to the documents
  const line = (x, most) => typeof x === 'string' ? x.slice(0, most) : ''
  const passed = (known.models[cid]?.said || []).filter(s => s && read.isName(s.by) && line(s.name, 64) && s.name !== BARE && !own.some(o => o.by === s.by))
    .map(s => ({ cid, by: s.by, name: line(s.name, 64), summary: line(s.summary, 160), gaps: line(s.gaps, 160), details: '' }))
  return [...own, ...passed].sort((a, b) => a.by < b.by ? -1 : 1)
}
/** Every name of a model, with those who use it. */
const called = cid => { const all = new Map(); for (const s of said(cid)) all.set(s.name, [...all.get(s.name) || [], s.by]); return [...all] }
/** The names of its rules say what a model is for, as long as it has no name of its own. */
const written = (cid, m) => {
  const names = Object.values(known.rules).filter(r => r.model === cid && !r.replaced && r.label).map(r => r.label).sort(), rest = m.rules - names.length
  return names.length ? names.join(', ') + (rest > 0 ? ` and ${rest} more` : '') : plural(m.rules, 'rule')
}
const ordered = models => Object.entries(models).sort(([a, x], [b, y]) => y.rules - x.rules || (a < b ? -1 : 1))
const model = ([cid, m]) => {
  const names = called(cid), gaps = said(cid).filter(s => s.gaps).length
  return h('li', { class: 'card env' },
    h('a', { class: 'name', href: '#' + cid }, sign('env'), h('span', {}, where(cid, m))),
    h('p', { class: 'q' }, since(cid, m)),
    names.length ? h('p', { class: 'id' }, names.map(([name]) => name).join(' · ')) : null,
    h('div', { class: 'foot' }, h('span', {}, plural(m.rules, 'rule')), gaps ? h('span', {}, plural(gaps, 'gap') + ' stated') : null))
}
const OWN = 'https://github.com/ethotype/cli/blob/main/docs/authoring.md#bring-your-own-definitions'

const more = (ask, f) => {
  if (!f.next) return null
  const button = h('button', { class: 'tag', onclick: async () => {
    button.disabled = true
    const g = await feed({ ...ask, skip: f.next }, true), list = button.parentElement.querySelector('.proofs:has(~ .tag)') || button.previousElementSibling
    list.append(...g.proofs.map(x => row(x, ask.by ? 'who' : ask.rule ? 'rule' : ask.contract ? 'contract' : '')))
    f = g; button.disabled = false; button.hidden = !g.next
  } }, 'Show more')
  return button
}
const copy = (button, text) => navigator.clipboard.writeText(text).then(() => { const was = button.textContent; button.textContent = 'Copied'; setTimeout(() => { button.textContent = was }, 1400) }, () => {})
const run = text => h('div', { class: 'box run' }, h('pre', {}, text), h('button', { onclick: e => copy(e.currentTarget, text) }, 'Copy'))
// A chat reads no script, so a link to this page shows the same preview for everything. The first index has a page for
// each name, rule, proof and contract, which carries its own preview and leads back here.
const share = q => h('p', { class: 'after' }, h('button', { class: 'tag', onclick: e => copy(e.currentTarget, data.indexers[0].replace(/\/+$/, '') + '/link/' + q) }, 'Copy link'))
const linked = q => data.indexers[0] && (read.isName(q) || read.isCid(q) || /^(0x[0-9a-f]{40}|[0-9a-f]{64})$/.test(q))
const facts = list => h('dl', {}, list.filter(r => r && r[1]).flatMap(([k, v]) => [h('dt', {}, k), h('dd', { class: typeof v === 'string' && v.length > 30 ? 'id' : null }, v)]))
const command = (cid, inputs, target = '0x…') => `ethotype check ${label(cid)} \\\n  ${target}${inputs.filter(i => i.startsWith('wallet:')).map(i => ` \\\n  --input ${i.slice(7)}=0x…`).join('')}`

const pages = {
  all(f, ask) {
    if (ask.q && !f.proofs.length && !f.shown.length && !f.writers.length) throw Error(`Nothing has “${ask.q}” in it`)
    return [
      f.shown.length ? [kind('h2', 'rule', 'Rules'), listing(f)] : null,
      Object.keys(f.models).length ? [kind('h2', 'env', 'Environments'), h('ol', { class: 'cards' }, ordered(f.models).slice(0, 12).map(model)), h('p', { class: 'more' }, h('a', { href: OWN }, 'Bring your own environment'))] : null,
      f.proofs.length ? [kind('h2', 'proof', ask.q ? 'Proofs' : 'New proofs'), rows(f.proofs), more(ask, f)] : null,
      f.writers.length ? [h('h2', {}, 'Publishers'), h('ul', { class: 'writers' }, f.writers.map(w => h('li', {}, who(w.name), h('small', {}, counts(w)))))] : null
    ].flat()
  },
  model(cid, m) {
    const rules = Object.keys(known.rules).filter(r => known.rules[r].model === cid && !known.rules[r].replaced)
    return [kind('p', 'env', 'Environment'), h('h1', {}, placed(m) ? 'An environment for ' + where(cid, m) : bare.has(cid) ? 'The code alone' : 'An environment'),
      h('p', { class: 'text' }, bare.has(cid) ? 'These rules read the bytes of the code themselves. No description of a machine stands behind them.'
        : 'The exact description of the machine that a rule is written for. A proof holds for this machine.'),
      said(cid).length ? [h('h2', {}, 'What publishers call it'), h('ol', { class: 'feed' }, said(cid).map(s => h('li', { class: 'entry' },
        h('div', {}, who(s.by)), h('div', {}, h('b', {}, s.name), s.summary ? h('small', {}, s.summary) : null, s.details ? h('small', {}, s.details) : null), h('div', {}))))] : null,
      said(cid).some(s => s.gaps) ? [h('h2', {}, 'What it leaves out'), h('ol', { class: 'feed' }, said(cid).filter(s => s.gaps).map(s => h('li', { class: 'entry' },
        h('div', {}, who(s.by)), h('div', {}, s.gaps), h('div', {})))), h('p', { class: 'text' }, 'Every gap that a publisher states is here, with who said it.')] : null,
      rules.length ? [kind('h2', 'rule', 'Rules written for it'), h('ol', { class: 'cards' }, rules.map(cid => rule(cid)))] : null,
      h('h2', {}, 'Write a rule for it'), run('model = "' + cid + '"'), h('p', { class: 'text' }, 'This line goes into the ethotype.toml of your rules. ', h('a', { href: OWN.replace(/#.*/, '#use-a-model-that-somebody-has-published') }, 'How to write a rule')),
      facts([['Name', bare.has(cid) ? BARE : ''], ['Describes', placed(m) ? h('span', {}, where(cid, m) + ', ' + since(cid, m)) : ''], ['Used by', h('span', {}, ...m.by.flatMap((name, i) => [i ? ', ' : '', h('a', { href: '#' + name }, name)]))], ['ID', cid]])].flat(2)
  },
  name(name, p, f, wide) {
    const at = read.isName(name), list = f.proofs.length ? f.proofs : (p?.proofs || []).map(x => ({ ...x, by: name, seen: Date.now() / 1000, checked: !!data.checked[x.cid] }))
    for (const r of p?.rules || []) known.rules[r.cid] ??= { ...r, by: name, proofs: list.filter(x => x.rule === r.cid).length }
    for (const { old, by, kind, reason } of p?.replaced || []) {
      const next = known.rules[by]
      if (next && at) known.rules[old] ??= { label: next.label, summary: next.summary, by: name, proofs: list.filter(x => x.rule === old).length, replaced: { by, kind, reason } }
    }
    const rules = p ? p.rules.map(r => r.cid) : Object.keys(f.rules).filter(cid => f.rules[cid].by === name)
    const button = p?.live && at && f.heard && !f.listed && p.rules.length + p.proofs.length ? h('p', {}, h('button', { class: 'btn', onclick: async () => {
      button.replaceChildren('Reading…')
      try { await add(name); await show() } catch (e) { button.replaceChildren(e.message + '.') }
    } }, 'List this name')) : null
    return [h('h1', { class: 'name' }, mark(name), at ? name : 'Published without a name'), button,
      h('p', { class: 'text none' }, counts({ proofs: Math.max(list.length, f.writers[0]?.proofs || 0), rules: rules.length })),
      rules.length ? [kind('h2', 'rule', 'Rules'), h('ol', { class: 'cards' }, rules.map(cid => rule(cid, false))), run('ethotype list ' + name)] : null,
      list.length ? [kind('h2', 'proof', 'Proofs'), rows(list, 'who'), more({ by: name }, f)] : null,
      p ? facts([['Document', p.root]]) : null].flat()
  },
  rule(cid, f, inputs) {
    const r = known.rules[cid], gone = r?.replaced, next = gone?.by && h('p', {}, h('a', { class: 'btn', href: '#' + gone.by }, 'Go to the new version'))
    return [kind('p', 'rule', 'Rule'), h('h1', {}, question(cid)), h('p', { class: 'by' }, r ? [who(r.by), h('span', { class: 'id' }, titled(cid))] : h('span', { class: 'id' }, cid)),
      gone ? h('div', { class: 'gone' }, h('p', {}, h('b', {}, gone.kind === 'wrong' ? 'This rule is withdrawn. ' : 'There is a newer version of this rule. '), gone.reason), next) : null,
      f.proofs.length || !gone ? [kind('h2', 'proof', 'Proven for'), rows(f.proofs, 'rule'), more({ rule: cid }, f)] : null,
      gone ? null : [h('h2', {}, 'Prove it for your contract'), run('ethotype init ' + label(cid))],
      gone?.kind === 'wrong' ? null : [h('h2', {}, 'Check a contract'), run(command(cid, inputs))],
      r?.fail ? h('p', { class: 'text' }, h('b', {}, 'FAIL means: '), r.fail) : null,
      data.lean[cid] ? [h('h2', {}, 'The rule in Lean'), h('div', { class: 'box' }, h('pre', {}, data.lean[cid]))] : null,
      // A rule shows the words of the document that it came from
      facts([['Environment', r?.model && h('a', { href: '#' + r.model }, (m => [bare.has(r.model) ? BARE : said(r.model).find(s => s.by === r.by)?.name,
        m && (placed(m) || bare.has(r.model)) ? where(r.model, m) : ''].filter(Boolean).join(', ') || short(r.model))(known.models[r.model]))],
        ['Leaves out', r?.model && (all => all.length && h('span', {}, (all.find(s => s.by === r.by) || all[0]).gaps, all.length > 1 ? [' ', h('a', { href: '#' + r.model }, `and ${all.length - 1} more`)] : ''))(said(r.model).filter(s => s.gaps))],
        ['ID', cid]])].flat(2)
  },
  proof(x, inputs) {
    const at = known.contracts[x.contract]?.address, live = x.claim[0] === 'I', needs = inputs.filter(i => i.startsWith('wallet:')).map(i => i.slice(7))
    return [kind('p', 'proof', 'Proof'), h('h1', {}, h('a', { href: '#' + x.contract, style: 'color:inherit' }, title(x.contract))),
      h('p', { class: 'by' }, h('span', { class: tone(x) }, says(x)), x.by ? who(x.by) : null, h('small', {}, ago(x))),
      h('p', { class: 'ruled' }, h('a', { class: 'id', href: '#' + x.rule }, sign('rule'), h('span', {}, known.rules[x.rule]?.label || short(x.rule))), h('span', {}, question(x.rule))),
      live ? h('p', { class: 'text' }, `You name the ${needs.join(' and the ') || 'values'}, and the check decides with this one proof.`) : null,
      h('h2', {}, 'Check it'), run(command(x.rule, inputs, at || (live ? '0x…' : 'runtime.hex'))),
      facts([['Checked', x.checks?.length ? 'by ' + x.checks.join(', ') : data.checked[x.cid] && 'with ethotype on ' + data.day],
        ['Proof', x.cid], ['Contract', bytes(x.size) + ', SHA-256 ' + x.contract], ['Address', at]])]
  },
  contract(hash, address, f) {
    const at = address || known.contracts[hash]?.address
    return [kind('p', 'code', 'Code'), h('h1', {}, known.contracts[hash]?.name || 'Contract ' + short(address || hash)), facts([['Address', at], ['Code', 'SHA-256 ' + hash]]),
      kind('h2', 'proof', 'Proofs'), rows(f.proofs, 'contract'), more({ contract: hash }, f),
      h('h2', {}, 'Prove a rule for it'), run('ethotype init ' + (Object.entries(known.rules).filter(([, r]) => read.isName(r.by) && !r.replaced).map(([cid]) => label(cid))[0] || 'DOMAIN/RULE'))]
  }
}

// Decide what somebody looks for, and answer with a page
async function answer(q, wide) {
  // The first page of the feed says which models there are, and the page of a publisher names all of its rules
  if (read.isCid(q)) {
    const m = (await feed({}, wide)).models[q] || known.models[q]
    if (wide) await weigh(known.models)
    if (m) { await Promise.all(m.by.map(name => feed({ by: name }, wide))); return pages.model(q, m) }
  }
  const inputs = cid => read.inputs(cid).catch(() => [])
  if (read.isName(q)) {
    const [p, f] = await Promise.allSettled([wide || data.names[q] ? load(q, wide) : Promise.reject(), feed({ by: q }, wide)])
    if (p.status === 'rejected' && !f.value?.proofs.length && !f.value?.writers.length) throw p.reason
    return pages.name(q, p.value, f.value, wide)
  }
  if (/^0x[0-9a-f]{40}$/.test(q)) {
    const kept = Object.entries(data.contracts).find(([, c]) => c.address?.toLowerCase() === q)
    if (!wide) return kept && pages.contract(kept[0], kept[1].address, await feed({ contract: kept[0] }))
    let code
    try { code = await read.code(q) } catch (e) { if (kept) return pages.contract(kept[0], kept[1].address, await feed({ contract: kept[0] }, wide)); throw e }
    if (!code.length) throw Error('There is no contract at this address on Ethereum')
    const hash = read.hex(await read.sha256(code))
    return pages.contract(hash, kept?.[1].address || q, await feed({ contract: hash }, wide))
  }
  if (/^[0-9a-f]{64}$/.test(q)) return pages.contract(q, '', await feed({ contract: q }, wide))
  if (/^(0x)?([0-9a-f]{2}){20,}$/.test(q)) { const hash = read.hex(await read.sha256(read.unhex(q))); return pages.contract(hash, '', await feed({ contract: hash }, wide)) }
  if (!read.isCid(q)) { const f = await feed({ q }, wide); if (wide) await weigh(f.models); return pages.all(f, { q }) }
  const about = await feed({ rule: q }, wide)
  // A withdrawn rule has no command, so nobody has to wait for its block
  if (about.rules[q]) return pages.rule(q, about, about.rules[q].replaced?.kind === 'wrong' ? [] : await inputs(q))
  const x = (await feed({ q }, wide)).proofs.find(x => x.cid === q)
  if (x) return pages.proof(x, await inputs(x.rule))
  if (!wide) return null
  if (q.startsWith('bafy')) { const b = read.cbor(await read.block(q)); if (b.format === 'ethotype-document-v1') return pages.name(q, await load(q, true), about, wide); if (!b.predicate) throw Error('This ID is no rule, no proof and no document'); return pages.rule(q, about, await inputs(q)) }
  const proof = await read.proof(q)
  return pages.proof(proof, await inputs(proof.rule))
}

// The walk from a name to a proof, with the real blocks
const marked = (text, link) => { const i = link ? text.indexOf(link) : -1; return i < 0 ? [text] : [text.slice(0, i), h('mark', {}, link), text.slice(i + link.length)] }
function chain(name) {
  const p = publishers.get(name)
  $('which').replaceChildren(...Object.keys(data.names).filter(n => publishers.has(n)).map(n => h('button', { class: 'tag', 'aria-pressed': String(n === name), onclick: () => chain(n) }, n)))
  if (!p?.proofs.length) return
  const x = p.proofs.find(x => x.claim === 'PASS') || p.proofs[0], r = p.rules.find(r => r.cid === x.rule) || p.rules[0], at = read.place(name)
  const step = (title, about, text, link) => h('li', {}, h('div', {}, h('h3', {}, title), h('p', {}, about)), h('pre', {}, marked(text, link)))
  const last = step('The proof', `Its first line says what it proves: this rule, for these ${bytes(x.size)} of code. Lean checks the rest.`, x.line, x.claim)
  const show = o => JSON.stringify(o, (_, v) => v || undefined, 2)
  const others = p.replaced.length ? `, ${plural(p.replaced.length, 'older version')}` : ''
  $('chain').replaceChildren(...[
    step('The name', `One ${at.kind}. Whoever owns the name decides what it publishes.`, `${at.on}\n${at.key}\n${at.value(p.root)}`, p.root),
    step('The document', `One block with everything: ${plural(p.rules.length, 'rule')}, ${plural(p.proofs.length, 'proof')}${others}. The next two steps are rows of it.`, `${p.top.format}\n\n${p.root}`),
    r && step('A rule', 'It has a short name and an ID. The ID never changes, and the name can go on to a better version.', show({ name: r.label, rule: r.cid, model: r.model, summary: r.summary }), r.cid),
    step('A proof in the list', 'From a rule and a contract to a proof. The list needs no trust, because every proof is checked.', show({ rule: x.rule, contract: x.contract, claim: x.claim, proof: x.cid }), x.cid),
    last].filter(Boolean))
}

let turn = 0
async function show() {
  const q = decodeURIComponent(location.hash.slice(1)).trim(), at = !q || q === 'home' ? 'home' : q === 'protocol' || q === 'formats' ? 'protocol' : 'explore', mine = ++turn
  for (const id of ['home', 'explore', 'protocol']) $('page-' + id).hidden = id !== at
  for (const a of document.querySelectorAll('nav a')) a.toggleAttribute('aria-current', a.hash === '#' + at)
  scrollTo(0, 0)
  await ready
  if (mine !== turn || at === 'protocol') return
  if (at === 'home') return
  const ask = q === 'explore' ? '' : /^(0x|baf)/i.test(q) || read.isName(q.toLowerCase()) ? q.toLowerCase() : q
  if (document.activeElement !== $('q')) $('q').value = ask
  $('title').hidden = !!ask
  $('mine').hidden = !!ask
  $('out').replaceChildren(h('p', { class: 'none' }, 'Reading…'))
  // First what this page has, then what the indexes and the network add
  let shown = false
  for (const wide of [false, true]) {
    let result, found = true
    try { result = await answer(ask, wide) } catch (e) { found = false; result = !wide || shown ? null : [h('h1', {}, 'Nothing found'), h('p', { class: 'text' }, (e?.message || 'Try another word') + '.')] }
    if (mine !== turn) return
    if (result) { shown = true; $('out').replaceChildren(...result.flat().filter(Boolean), ...found && linked(ask) ? [share(ask)] : []) }
  }
}

const ready = (async () => {
  try { data = { ...data, ...await (await fetch('data.json')).json() } } catch {}
  read.keep(data.blocks)
  read.GATEWAYS.unshift(...data.indexers)
  Object.assign(known.contracts, data.contracts)
  $('tries').replaceChildren(...[...Object.keys(data.names), ...Object.values(data.contracts).filter(c => c.address).map(c => c.name)].map(n => h('a', { class: 'tag', href: '#' + n }, n)))
  await Promise.allSettled(Object.keys(data.names).map(name => load(name)))
  chain(Object.keys(data.names).find(n => publishers.get(n)?.proofs.length))
})()

$('find').addEventListener('submit', e => {
  e.preventDefault()
  const q = $('q').value.trim()
  $('q').blur()
  if (decodeURIComponent(location.hash.slice(1)) === q) show(); else location.hash = q || 'explore'
})
$('mine').addEventListener('submit', async e => {
  e.preventDefault()
  const name = $('name').value.trim().toLowerCase(), address = $('address').value.trim(), said = $('said')
  if (!read.isName(name)) { said.textContent = 'Enter a name such as you.eth or example.org.'; return }
  if (address && !/^0x[0-9a-fA-F]{40}$/.test(address)) { said.textContent = 'The address of a contract starts with 0x and has 40 more digits.'; return }
  said.textContent = 'Reading…'
  try {
    const { rules, proofs } = await add(name, address ? [address] : [])
    said.replaceChildren(h('a', { href: '#' + name }, name), ` is listed with ${plural(rules, 'rule')} and ${plural(proofs, 'proof')}.`)
  } catch (e) { said.textContent = e.message + '.' }
})
document.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (b) copy(b.firstElementChild, b.dataset.copy) })
addEventListener('hashchange', show)
show()
