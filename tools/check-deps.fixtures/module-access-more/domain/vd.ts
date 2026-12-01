declare const module: any
declare const cond: boolean
export const a = (cond ? module.require : null)('fs')
