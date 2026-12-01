// 고유 식별자를 만드는 곳. 원본이 uuid 의 v4() 나 crypto.randomUUID() 를 직접 부르던 자리에 쓴다.
// 세션 식별자와 로그인 토큰에도 쓰이므로 구현은 암호학적 난수여야 한다.
export interface IdGenerator {
    // uuid v4 문자열
    uuid(): string
}
