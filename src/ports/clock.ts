// 현재 시각을 주는 곳. 원본이 Date.now() 를 직접 부르던 자리에 쓴다.
export interface Clock {
    // Date.now() 와 같은 값(1970-01-01 UTC 부터의 밀리초)
    now(): number
}
