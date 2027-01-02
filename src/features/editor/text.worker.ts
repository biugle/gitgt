import { transformText, type TextTask } from './textTransform'

self.onmessage = (event: MessageEvent<TextTask>) => self.postMessage(transformText(event.data))
