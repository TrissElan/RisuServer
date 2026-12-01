import type { character } from '../../../domain/character'
import { UnsupportedFeatureError } from '../../../shared/unsupportedFeature'

// 원본: reference/src/ts/process/tts.ts:289-292 (ttsMode 'vits' 는 runVITS 로 브라우저 안에서 모델을 돌려 소리를 냈다)
// AGENTS.md '제외하는 기능'(브라우저 안에서 모델을 실행하는 기능 전부 중 VITS 음성). 분기는 남기고 지원하지 않는 기능이라는 오류를 낸다.
export function sayVits(_character: character, _text: string): never {
    throw new UnsupportedFeatureError('vits', '지원하지 않는 기능: 브라우저 안에서 실행하는 VITS 음성 합성은 서버에서 쓸 수 없습니다. 다른 음성 합성 방식을 고르세요.')
}
