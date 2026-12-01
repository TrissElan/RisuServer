// 원본의 svelte 스토어(writable) 자리에 쓰는 인터페이스.
// 진행 단계, 진행률, 등록된 메뉴 같은 세션 상태가 원본에서는 스토어였다.
// 받는 쪽은 원본 스토어 이름 그대로의 필드로 받는다. 예: stores.doingChat
// 값은 app 이 들고 있고, 구현은 여기에 두지 않는다.
// 원본의 get(store) 은 get(), store.set(v) 는 set(v) 이다.
// 원본의 store.update(fn) 은 받는 쪽이 set(fn(get())) 으로 쓴다.

export interface Store<T> {
  get(): T
  set(value: T): void
}
