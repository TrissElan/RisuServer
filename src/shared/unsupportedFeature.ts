// 원본에 없음. AGENTS.md '원본과 다르게 가는 것 > 제외하는 기능'의 기능을 부르면 던지는 오류.
// feature 는 어떤 기능인지 나타내는 짧은 이름이다(예: 'bergamot', 'vits', 'imageCaption').
export class UnsupportedFeatureError extends Error {
    readonly feature: string
    constructor(feature: string, message: string) {
        super(message)
        this.name = 'UnsupportedFeatureError'
        this.feature = feature
    }
}
