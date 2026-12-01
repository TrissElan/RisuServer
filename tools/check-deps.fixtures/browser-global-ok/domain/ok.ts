export let el: HTMLElement | undefined
export type D = typeof document
export interface Holder { document: string; window: number }
export function local(dom: { window: { document: string } }) {
  const window = dom.window
  const { document } = window
  return document
}
export const obj = { document: 1, localStorage: 2 }
export const read = (o: { document: number }) => o.document
export const fine = [fetch, URL, TextEncoder, AbortController, setTimeout, console, crypto, structuredClone, atob, Blob, Event, ReadableStream]
