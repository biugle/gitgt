import type { SyntaxInput } from './syntax'
import { syntaxTokens } from './syntaxTokens'

// Install our one-shot protocol before loading Prism, which otherwise installs its own listener.
Object.assign(self, { Prism: { manual: true, disableWorkerMessageHandler: true } })
self.onmessage = ({ data }: MessageEvent<SyntaxInput>) => {
  void syntaxTokens(data)
    .then((result) => self.postMessage(result))
    .catch(() => self.postMessage({}))
}
