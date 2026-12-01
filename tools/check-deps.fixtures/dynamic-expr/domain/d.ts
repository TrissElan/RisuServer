const name = './u.ts'
export const a = () => import(('./u.ts'))
export const b = () => import('./u.ts' as string)
export const c = () => import('./' + 'u.ts')
export const d = () => import(String.raw`./u.ts`)
export const e = () => import(name)
export const f = () => import(`./u.ts`)
export const g = () => import('./u.ts')
