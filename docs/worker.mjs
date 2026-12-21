import { sha256 } from './vendor/sha.mjs'
import { dependencies, sensitive, utf8, hash, bytes } from './core/plan.mjs'
import { convert, validate } from './core/convert.mjs'
let index
self.onmessage = async ({ data }) => {
  try {
    if (data.index) {
      index = new Map(data.index.map((f) => [f.path, f]))
      self.postMessage({ ready: true })
      return
    }
    const { item, blob, action, code } = data
    if (action === 'edit') {
      const check = await validate(item, code)
      self.postMessage({ result: { check, code, edited: true, outputHash: await hash(bytes(code)) } })
      return
    }
    const info = {}
    if (item.mode === 'copy' && action !== 'inspect') {
      const stream = blob.stream().getReader()
      const sha = sha256.create()
      let last = ''
      for (;;) {
        const { value, done } = await stream.read()
        if (done) break
        sha.update(value)
        const part = last + new TextDecoder('latin1').decode(value)
        if (sensitive(part)) {
          await stream.cancel()
          self.postMessage({ skip: 'Possible credential' })
          return
        }
        last = part.slice(-1024)
      }
      info.sha = info.outputHash = Array.from(sha.digest(), (x) => x.toString(16).padStart(2, '0')).join('')
      self.postMessage(info)
      return
    }
    const dataBytes = await blob.arrayBuffer()
    const source = utf8(dataBytes)
    if (sensitive(source)) {
      self.postMessage({ skip: 'Possible credential' })
      return
    }
    Object.assign(info, await dependencies(item, source, index))
    if (action === 'inspect') {
      self.postMessage(info)
      return
    }
    if (item.mode !== 'local') throw Error('Use the CLI with an AI provider for this route')
    info.sha = await hash(dataBytes)
    const result = await convert(item, source, index)
    info.result = { ...result, outputHash: await hash(bytes(result.code)) }
    self.postMessage(info)
  } catch (e) {
    self.postMessage({ error: (e.message || 'Conversion failed').slice(0, 300) })
  }
}
