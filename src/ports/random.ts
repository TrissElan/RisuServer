// 난수를 주는 곳. 원본이 Math.random() 을 직접 부르던 자리에 쓴다.
export interface RandomSource {
    // Math.random() 과 같은 값(0 이상 1 미만)
    random(): number
}
