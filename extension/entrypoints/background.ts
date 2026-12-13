import { defineBackground } from 'wxt/utils/define-background'
import { startWorker } from '../src/worker.ts'
export default defineBackground(() => startWorker())
