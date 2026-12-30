// What people see: the newest proofs, with the name of whoever published each one first.

import { BARE } from './document.js'
import { isName, LIMIT } from './read.js'

const PAGE = 40, EACH = 3, ALL = 200
const cut = text => text.length > 240 ? text.slice(0, 239) + '…' : text
/** Everything without a name is one owner. */
export const owner = name => name.includes('.') ? name.split('.').slice(-2).join('.') : ''

/** The rules for a first page, newest first. One owner cannot fill it. get: cid -> what is known about the rule. */
export function fair(cids, get) {
  const count = new Map()
  return [...new Set(cids)].filter(cid => get(cid) && !get(cid).replaced)
    .sort((a, b) => get(b).seen - get(a).seen || (get(a).by < get(b).by ? -1 : get(a).by > get(b).by ? 1 : a < b ? -1 : 1))
    .filter(cid => { const o = owner(get(cid).by), n = (count.get(o) || 0) + 1; count.set(o, n); return n <= EACH }).slice(0, PAGE)
}

// A rule counts once, even when several publishers list it. Anyone with a name
// can describe a model, including publishers without a rule of their own.
function environments(publishers, rules) {
  const named = [...publishers].filter(([name, p]) => !p.indexer && !p.unnamed && isName(name))
  const models = new Map()
  for (const [name, p] of named) for (const { cid, model } of p.rules) {
    const r = rules.get(cid)
    if (!model || r?.model !== model || r.replaced) continue
    if (!models.has(model)) models.set(model, { rules: new Set(), by: new Set(), chains: new Map(), said: [] })
    const m = models.get(model)
    m.rules.add(cid)
    m.by.add(name)
  }
  for (const [by, p] of named.sort(([a], [b]) => a < b ? -1 : 1)) {
    for (const { chain, from, model } of p.places || []) {
      const m = models.get(model)
      if (!m) continue
      if (!m.chains.has(chain)) m.chains.set(chain, new Set())
      m.chains.get(chain).add(from)
    }
    for (const { cid, name, summary = '', gaps = '' } of p.models || []) {
      if (name !== BARE) models.get(cid)?.said.push({ by, name, summary, gaps })
    }
  }
  const sorted = [...models].sort(([a, x], [b, y]) => y.rules.size - x.rules.size || (a < b ? -1 : 1))
  return new Map(sorted.map(([cid, m]) => [cid, {
    rules: m.rules.size, by: [...m.by].sort(), said: m.said,
    chains: Object.fromEntries([...m.chains.keys()].sort().map(chain => [chain, [...m.chains.get(chain)].sort((a, b) => a - b)]))
  }]))
}

/**
 * publishers: name -> { rules, replaced, places, models, proofs, indexer, unnamed }, seen: what is known about each proof, rule and contract.
 * home: what the protocol itself has replaced.
 * There is one row for each rule and contract. A copy or a second version does not get to the top again.
 */
export function table({ publishers, seen, accepted, refused, home = [] }) {
  const holds = new Map([...publishers].map(([name, p]) => [name, new Set(p.proofs.map(x => x.cid))]))
  const rows = new Map(), rules = new Map(), writers = new Map()
  for (const [name, p] of publishers) {
    if (p.indexer) continue
    if (!p.unnamed) writers.set(name, { name, rules: 0, proofs: 0, seen: 0 })
    for (const r of p.rules) {
      const by = seen.rules[r.cid]?.by
      if (!rules.has(r.cid) || by === name) rules.set(r.cid, { label: r.label, summary: cut(r.summary), by: name, seen: seen.rules[r.cid]?.seen || 0, proofs: 0, model: r.model })
    }
    for (const x of p.proofs) {
      const known = seen.proofs[x.cid]
      if (!known || refused.has(x.cid)) continue
      const row = { cid: x.cid, rule: x.rule, contract: x.contract, claim: known.claim, size: known.size, seen: known.seen,
        by: holds.get(known.by)?.has(x.cid) ? known.by : name, checked: accepted.has(x.cid) }
      const key = x.rule + x.contract, old = rows.get(key)
      if (!old || (row.checked - old.checked || old.seen - row.seen) > 0) rows.set(key, row)
    }
  }
  // Only the author of a rule can replace it. The old one keeps its label, but its name has gone on to the new one.
  for (const [name, p] of publishers) {
    if (p.indexer || p.unnamed) continue
    for (const { old, by, kind, reason } of p.replaced || []) {
      const known = seen.rules[old], next = p.rules.find(r => r.cid === by), about = known?.label ? known : next
      if (known ? known.by === name : next) rules.set(old, { label: about?.label || '', summary: cut(about?.summary || ''), by: name, seen: known?.seen || 0, proofs: 0, model: known?.model || rules.get(old)?.model || '', replaced: { by, kind, reason } })
    }
  }
  for (const r of rules.values()) {
    const bad = r.model && [...publishers.get(r.by)?.replaced || [], ...home].find(x => x.old === r.model && x.kind === 'wrong')
    if (bad && r.replaced?.kind !== 'wrong') r.replaced = { by: '', kind: 'wrong', reason: bad.reason }
  }
  const proofs = [...rows.values()].sort((a, b) => b.seen - a.seen || (a.cid < b.cid ? -1 : 1))
  for (const x of proofs) {
    const w = writers.get(x.by), r = rules.get(x.rule)
    if (w) { w.proofs++; w.seen = Math.max(w.seen, x.seen) }
    if (r) r.proofs++
  }
  for (const r of rules.values()) { const w = writers.get(r.by); if (w) { w.rules += !r.replaced; w.seen = Math.max(w.seen, r.seen) } }
  return { proofs, rules, models: environments(publishers, rules), writers: [...writers.values()].filter(w => w.rules || w.proofs).sort((a, b) => b.seen - a.seen || (a.name < b.name ? -1 : 1)) }
}

/** ask: q (words), rule, contract, by, skip */
export function page({ proofs, rules, writers, models }, contracts, ask) {
  const words = (ask.q || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)
  const has = (...texts) => { const all = texts.join(' ').toLowerCase(); return words.every(w => all.includes(w)) }
  const old = cid => rules.get(cid)?.replaced
  const about = cid => { const r = rules.get(cid); return r ? [r.label, r.summary, r.by] : [] }
  let found = proofs.filter(x => (!ask.rule || x.rule === ask.rule) && (!ask.contract || x.contract === ask.contract) && (!ask.by || x.by === ask.by)
    && (!words.length || has(x.by, x.contract, x.cid, contracts[x.contract]?.name || '', contracts[x.contract]?.address || '', ...about(x.rule))))
  // A rule that is wrong has its own page, and nothing about it is news
  if (!ask.rule && !ask.contract && !ask.by && !words.length) found = found.filter(x => old(x.rule)?.kind !== 'wrong')
  // One owner cannot fill a page. The last row that is shown says that there are more.
  if (!ask.by) {
    const count = new Map()
    found = found.filter(x => { const n = (count.get(owner(x.by)) || 0) + 1; count.set(owner(x.by), n); return n <= EACH })
    const last = new Map(found.map((x, i) => [owner(x.by), i]))
    found = found.map((x, i) => count.get(owner(x.by)) > EACH && last.get(owner(x.by)) === i ? { ...x, more: true } : x)
  }
  const skip = Math.max(0, Math.floor(+ask.skip) || 0), part = found.slice(skip, skip + PAGE)
  const front = !ask.rule && !ask.contract
  const open = front ? [...rules].filter(([, r]) => !r.proofs && !r.replaced && (!ask.by || r.by === ask.by) && has(r.label, r.summary, r.by)).sort((a, b) => b[1].seen - a[1].seen).slice(0, PAGE) : []
  // The page of a publisher has all of its rules, also those that only others have proved
  const theirs = ask.by ? [...rules.keys()].filter(cid => rules.get(cid).by === ask.by && !old(cid)).slice(0, ALL) : []
  // The first page lists rules too, with or without a proof
  const shown = front && !ask.by ? fair([...rules.keys()].filter(cid => has(rules.get(cid).label, rules.get(cid).summary, rules.get(cid).by)), cid => rules.get(cid)) : []
  const named = new Set([...part.map(x => x.rule), ...open.map(([cid]) => cid), ...shown, ...theirs, ...ask.rule ? [ask.rule] : []])
  const answer = {
    total: found.length, next: skip + PAGE < found.length ? skip + PAGE : null, proofs: part, open: open.map(([cid]) => cid), shown,
    models: {},
    rules: Object.fromEntries([...named].filter(c => rules.has(c)).map(c => [c, rules.get(c)])),
    contracts: Object.fromEntries([...new Set([...part.map(x => x.contract), ...ask.contract ? [ask.contract] : []])].filter(h => contracts[h]).map(h => [h, contracts[h]])),
    writers: front ? writers.filter(w => (!ask.by || w.name === ask.by) && has(w.name)).slice(0, PAGE) : []
  }
  if (front && !ask.by && !words.length && !skip) {
    // Keep a publisher's warning with its attribution. If the full list cannot
    // fit, leave it to the documents rather than showing only some publishers.
    const bytes = x => new TextEncoder().encode(JSON.stringify(x)).length
    let room = LIMIT - bytes(answer), count = 0
    for (const [cid, model] of models) {
      let entry = model
      const key = bytes(cid) + 1 + (count ? 1 : 0)
      let size = key + bytes(entry)
      if (size > room) {
        const { said, ...short } = model
        entry = short
        size = key + bytes(entry)
      }
      if (size > room) break
      answer.models[cid] = entry
      room -= size
      if (++count === PAGE) break
    }
  }
  return answer
}
