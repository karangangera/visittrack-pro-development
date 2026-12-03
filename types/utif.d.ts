declare module 'utif' {
  export function decode(buffer: ArrayBuffer | Uint8Array): Array<Record<string, unknown> & { width: number; height: number }>
  export function decodeImage(buffer: ArrayBuffer | Uint8Array, ifd: Record<string, unknown>): void
  export function toRGBA8(ifd: Record<string, unknown>): Uint8Array
}
