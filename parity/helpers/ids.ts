// 식별자 고정. 원본(uuid v4)과 이 프로젝트(IdGenerator)가 같은 순서로 부르면 같은 식별자가 나온다.
export const parityIds = {
  counter: 0,
  next(): string {
    this.counter += 1
    return '00000000-0000-4000-8000-' + this.counter.toString(16).padStart(12, '0')
  },
  reset(): void {
    this.counter = 0
  },
}
