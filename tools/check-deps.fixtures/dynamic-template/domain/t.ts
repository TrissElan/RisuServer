export const same = () => import(`./u.ts`)
export const up = () => import(`../engine/contracts/e.ts`)
export const alias = () => import(`#alias/z`)
export const dyn = (n: string) => import(`./${n}.ts`)
