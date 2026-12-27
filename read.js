// Reads what a name publishes: record -> root -> catalog and index -> proof. No server and no library.
// A block counts only if it has the hash that its CID names, so it does not matter who sends it.
import { LIMIT, Link, isCid, base32, unbase32, decode, open, openPage, listed } from './document.js'
export { LIMIT, isCid, base32, unbase32 }

export const KEY = 'eth.ethotype'
/** What this name says about models and programs counts for everybody. */
export const HOME = 'ethotype.eth'
const UNIVERSAL = '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe'
export const RPCS = ['https://ethereum-rpc.publicnode.com', 'https://mainnet.gateway.tenderly.co', 'https://eth.drpc.org']
export const GATEWAYS = ['https://ipfs.filebase.io', 'https://gateway.pinata.cloud', 'https://ipfs.winterlock.app']
const DNS = ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve']

export const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
export const unhex = s => Uint8Array.from(s.replace(/^0x/, '').match(/../g) || [], x => parseInt(x, 16))
export const sha256 = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b))
const utf8 = b => new TextDecoder('utf-8', { fatal: true }).decode(b)
const bytes = s => new TextEncoder().encode(s)
export const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

/** DAG-CBOR, with each link as text. */
export const cbor = data => plain(decode(data))
const plain = v => v instanceof Link ? v.cid : Array.isArray(v) ? v.map(plain)
  : v && typeof v === 'object' && !(v instanceof Uint8Array) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v

const soon = ms => AbortSignal.timeout(ms)
const first = async (tries, what) => {
  try { return await Promise.any(tries) } catch { throw Error(what) }
}

// Blocks: the ones that are here already, then every gateway at once. A server can keep them in files instead.
export const files = { get: () => null, put: () => {} }
const kept = new Map()
export const keep = blocks => { for (const [cid, data] of Object.entries(blocks)) kept.set(cid, Uint8Array.from(atob(data), c => c.charCodeAt(0))) }
async function sound(cid, data) {
  if (hex(await sha256(data)) !== hex(unbase32(cid.slice(1)).subarray(4))) throw Error('Another block came')
  return data
}
/** The bytes of an answer, but never more than a block can have. */
export async function body(answer) {
  const parts = [], reader = answer.body.getReader()
  for (let size = 0; ;) {
    const { value, done } = await reader.read()
    if (done) return join(...parts)
    size += value.length
    if (size > LIMIT) { reader.cancel().catch(() => {}); throw Error('The answer is too large') }
    parts.push(value)
  }
}
export async function block(cid) {
  if (!isCid(cid)) throw Error('This is not a CID that Ethotype uses')
  const here = kept.get(cid) || files.get(cid)
  if (here) return sound(cid, here)
  const data = await first(GATEWAYS.map(async g => {
    const answer = await fetch(`${g}/ipfs/${cid}?format=raw`, { signal: soon(12000), credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!answer.ok) throw Error()
    return sound(cid, await body(answer))
  }), 'No IPFS gateway sent this block')
  files.put(cid, data) || kept.set(cid, data)
  return data
}
const json = async cid => JSON.parse(utf8(await block(cid)))

// Ethereum
let id = 0
export async function rpc(method, params, urls = RPCS, fits = v => typeof v === 'string') {
  const one = async url => {
    const answer = await fetch(url, { method: 'POST', signal: soon(10000), credentials: 'omit', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })
    const { result, error } = await answer.json()
    if (!fits(result)) throw Object.assign(Error(), { reverted: error?.code === 3 || /revert/i.test(error?.message || ''), data: String(error?.data || '') })
    return result
  }
  return urls.length === 1 ? one(urls[0]) : first(urls.map(one), 'Ethereum could not be reached')
}
export const code = async address => unhex(await rpc('eth_getCode', [address, 'latest']))

const M = (1n << 64n) - 1n
const turn = (x, n) => n ? (x << BigInt(n) | x >> BigInt(64 - n)) & M : x
export function keccak256(input) {
  const RATE = 136, a = Array(25).fill(0n), data = new Uint8Array((Math.floor(input.length / RATE) + 1) * RATE)
  data.set(input); data[input.length] = 1; data[data.length - 1] |= 128
  for (let o = 0; o < data.length; o += RATE) {
    for (let i = 0; i < 17; i++) a[i] ^= new DataView(data.buffer).getBigUint64(o + i * 8, true)
    let r = 1
    for (let round = 0; round < 24; round++) {
      const c = [0, 1, 2, 3, 4].map(x => a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20])
      for (let i = 0; i < 25; i++) a[i] ^= c[(i + 4) % 5] ^ turn(c[(i + 1) % 5], 1)
      const b = a.slice()
      for (let t = 0, x = 1, y = 0; t < 24; t++) { const z = (2 * x + 3 * y) % 5; b[y + 5 * z] = turn(a[x + 5 * y], (t + 1) * (t + 2) / 2 % 64); [x, y] = [y, z] }
      for (let i = 0; i < 25; i++) { const row = i - i % 5; a[i] = b[i] ^ ~b[row + (i + 1) % 5] & M & b[row + (i + 2) % 5] }
      for (let j = 0; j < 7; j++) { if (r & 1) a[0] ^= 1n << BigInt((1 << j) - 1); r = r & 128 ? r << 1 & 255 ^ 0x71 : r << 1 }
    }
  }
  const out = new DataView(new ArrayBuffer(32))
  for (let i = 0; i < 4; i++) out.setBigUint64(i * 8, a[i], true)
  return new Uint8Array(out.buffer)
}
export const namehash = name => name.split('.').reverse().reduce((node, label) => keccak256(join(node, keccak256(bytes(label)))), new Uint8Array(32))

const word = n => { const w = new Uint8Array(32); new DataView(w.buffer).setUint32(28, n); return w }
const packed = b => join(word(b.length), b, new Uint8Array(-b.length & 31))
const unpacked = (b, at) => {
  const number = i => { if (i + 32 > b.length) throw Error('Unexpected answer from ENS'); return Number(BigInt('0x' + hex(b.subarray(i, i + 32)))) }
  const start = number(at)
  return b.subarray(start + 32, start + 32 + number(start))
}
export async function text(name, key = KEY) {
  const wire = join(...name.split('.').map(l => join([l.length], bytes(l))), [0])
  const ask = join(unhex('59d1d43c'), namehash(name), word(64), packed(bytes(key)))
  const head = packed(wire)
  const data = '0x' + hex(join(unhex('9061b923'), word(64), word(64 + head.length), head, packed(ask)))
  // No signature covers this answer, so two services have to give the same one
  const seen = new Set()
  return first(RPCS.map(async url => {
    let value = ''
    try { value = utf8(unpacked(unpacked(unhex(await rpc('eth_call', [{ to: UNIVERSAL, data }, 'latest'], [url])), 0), 0)) } catch (e) {
      // ENS refuses a name that nobody has. 0x556f1830 is something else: the name is kept outside of Ethereum.
      if (!e.reverted || e.data.startsWith('0x556f1830')) throw e
    }
    if (RPCS.length > 1 && !seen.has(value)) { seen.add(value); throw Error() }
    return value
  }), 'No two Ethereum services gave the same answer')
}

export async function txt(name) {
  const { AD, Answer = [] } = await first(DNS.map(async url => {
    const answer = await fetch(`${url}?name=${name}&type=TXT`, { signal: soon(8000), credentials: 'omit', headers: { accept: 'application/dns-json' } })
    if (!answer.ok) throw Error()
    return answer.json()
  }), 'DNS could not be reached')
  const found = Answer.filter(a => a.type === 16).map(a => a.data.replaceAll('"', '')).filter(t => t.startsWith('dnslink='))
  if (found.length && !AD) throw Error('This DNS record is not signed with DNSSEC')
  return found.length === 1 ? found[0] : ''
}

export const isName = s => s.length < 254 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(s)
export const place = name => name.endsWith('.eth')
  ? { kind: 'ENS text record', key: KEY, on: name, value: root => 'ipfs://' + root }
  : { kind: 'DNS TXT record', key: '_dnslink.etho.' + name, on: name, value: root => 'dnslink=/ipfs/' + root }

export async function rootOf(name) {
  const found = name.endsWith('.eth') ? await text(name) : await txt('_dnslink.etho.' + name)
  if (!found) throw Error(`${name} publishes no rules or proofs yet`)
  const cid = found.replace(name.endsWith('.eth') ? 'ipfs://' : 'dnslink=/ipfs/', '')
  if (!isCid(cid)) throw Error(`The record of ${name} names no root`)
  return cid
}

// A list of proofs can have a name that changes. It needs no proof of its own, because every proof in it is checked.
async function indexCid(entry) {
  if (isCid(entry)) return entry
  return first(GATEWAYS.map(async g => {
    const answer = await fetch(`${g}/ipns/${entry}?format=raw`, { signal: soon(12000), credentials: 'omit' })
    if (!answer.ok) throw Error()
    const data = await body(answer), cid = base32(join([1, 0x71, 0x12, 32], await sha256(data)))
    files.put(cid, data) || kept.set(cid, data)
    return cid
  }), 'The list of proofs could not be found')
}

// The blocks that a document brings along. Each one counts if something links its hash.
async function unpack(doc) {
  const inside = new Map(), todo = [doc], seen = new Set()
  for (const b of doc.blocks || []) inside.set(hex(await sha256(b)), b)
  while (todo.length) {
    const v = todo.pop()
    if (v instanceof Link) {
      const data = inside.get(hex(unbase32(v.cid.slice(1)).subarray(4)))
      if (!data || !isCid(v.cid) || seen.has(v.cid)) continue
      seen.add(v.cid)
      files.put(v.cid, data) || kept.set(v.cid, data.slice())
      if (v.cid.startsWith('bafy')) try { todo.push(decode(data)) } catch {}
    } else if (v && typeof v === 'object' && !(v instanceof Uint8Array)) todo.push(...Object.values(v).filter(x => typeof x === 'object'))
  }
}

/** A document, with its pages until there are enough proofs. */
export async function whole(name, root, data, most = Infinity) {
  const doc = open(data)
  await unpack(doc)
  // The model of a rule is a copy, and a false copy ends its row
  const rules = (doc.rules || []).filter(r => {
    const here = kept.get(r.rule.cid) || files.get(r.rule.cid)
    try { return !here || cbor(here).model === r.model.cid } catch { return false }
  }).map(r => ({ cid: r.rule.cid, label: r.name, model: r.model.cid, summary: r.summary || '', fail: r.fail || '', details: r.details || '' }))
  const replaced = (doc.replaced || []).map(r => ({ old: r.old, by: r.by?.cid || '', kind: r.kind === 'outdated' ? 'outdated' : 'wrong', reason: r.reason }))
  let proofs = listed(doc), missing = 0
  for (const { cid } of doc.older || []) {
    if (proofs.length >= most) break
    try { proofs = proofs.concat(listed(openPage(await block(cid)))) } catch { missing++ }
  }
  return { name, root, top: { format: doc.format, checks: doc.checks instanceof Link ? doc.checks.cid : undefined }, rules, replaced, proofs, missing }
}

/** What a name publishes. The ID says which format it is: a root of 0.3 is a raw block. */
export async function publisher(name, root, most) {
  root ||= isCid(name) ? name : await rootOf(name)
  if (root.startsWith('bafy')) return whole(name, root, await block(root), most)
  const top = await json(root)
  if (top.format !== 'pcc-root-v1') throw Error('This block is not the root of a publisher')
  const catalog = top.rules ? await json(top.rules) : { properties: {} }
  const line = v => typeof v === 'string' ? v.slice(0, 2000) : ''
  const rules = Object.entries(catalog.properties || {}).filter(([label, rule]) => /^[a-z0-9][a-z0-9-]{0,99}$/.test(label) && isCid(rule?.cid))
    .map(([label, rule]) => ({ ...rule, label, summary: line(rule.summary), fail: line(rule.fail) }))
  const lists = await Promise.allSettled((Array.isArray(top.proofs) ? top.proofs : []).slice(0, 4).map(async entry => cbor(await block(await indexCid(entry)))))
  const proofs = lists.flatMap(l => l.status === 'fulfilled' && l.value.format === 'pcc-index-v1' ? Object.entries(l.value.proofs) : [])
    .flatMap(([rule, found]) => Object.entries(found).map(([contract, cid]) => ({ rule, contract, cid })))
    .filter(x => isCid(x.rule) && isCid(x.cid) && /^[0-9a-f]{64}$/.test(x.contract))
  return { name, root, top, rules, replaced: [], proofs, missing: lists.filter(l => l.status === 'rejected').length }
}

// Only the first line is unpacked. It says what the proof is about.
export async function proof(cid) {
  const data = await block(cid)
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  let line = ''
  while (!line.includes('\n') && line.length < 1000) {
    const { value, done } = await reader.read()
    if (done) break
    line += new TextDecoder().decode(value.subarray(0, 1000))
  }
  reader.cancel().catch(() => {})
  line = line.split('\n')[0]
  const [format, claim, rule, size, contract, library, , ...premises] = line.split(' ')
  if (format !== 'pcc-proof-v1' || !['PASS', 'FAIL', 'IFF', 'IF'].includes(claim)) throw Error('This block is not a proof')
  return { cid, line, claim, rule, size: +size, contract, library: library === '-' ? '' : library, premises, packed: data.length }
}

/** The list has to say the same as the proof. A list of 0.3 has no claim and no library. */
export const agrees = (proof, x) => proof.rule === x.rule && proof.contract === x.contract && (x.claim === undefined || x.claim === proof.claim && x.library === proof.library)

// What a rule asks for beside the code of the contract, such as "wallet:signer"
export async function inputs(cid) {
  const { predicate } = cbor(await block(cid))
  return utf8(await block(predicate)).split('\n')[0].split(' ').slice(1)
}
