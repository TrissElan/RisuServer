// import { x } from '../view/nope'
/* import { y } from '../web/nope' */
export const re = /["']/g
export const text = "import { z } from '../web/nope'"
export const tpl = `import { w } from '../web/nope' ${re.source} ${`nested ${text}`}`
export const slash = 4 / 2 / 1
