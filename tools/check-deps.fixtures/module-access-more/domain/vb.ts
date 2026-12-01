declare const module: any
export const a = Reflect.apply(module.require, null, ['fs'])
