import { existsSync } from 'node:fs'
import { basename } from 'node:path'

/** Requires Name.test.tsx beside every Name.tsx. No published plugin checks this. */
export const requireTest = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { missing: 'Add {{test}} next to this file: every component needs its own tests.' },
  },
  create(context) {
    return {
      Program(node) {
        const test = context.filename.replace(/\.tsx$/, '.test.tsx')
        if (!existsSync(test)) context.report({ node, messageId: 'missing', data: { test: basename(test) } })
      },
    }
  },
}
