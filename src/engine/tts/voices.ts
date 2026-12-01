import type { character } from '../../domain/character'
import type { VoicevoxVoiceInfo } from '../contracts/tts'
import type { TtsContext } from './types'

// 원본: reference/src/ts/process/tts.ts:427-429
export const oaiVoices = [
    'alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'
]

// 원본: reference/src/ts/process/tts.ts:441-445 (getWebSpeechTTSVoices). 음성 목록이 브라우저에 있어 비동기다.
export async function getWebSpeechTTSVoices(ctx: Pick<TtsContext, 'player'>): Promise<string[]> {
    return await ctx.player.getBrowserVoiceNames()
}

// 원본: reference/src/ts/process/tts.ts:447-459
export async function getElevenTTSVoices(ctx: Pick<TtsContext, 'db' | 'plainFetch' | 'logger'>): Promise<any> {
    const data = await ctx.plainFetch('https://api.elevenlabs.io/v1/voices', {
        headers: {
            'xi-api-key': ctx.db.elevenLabKey || undefined
        }
    })
    const res = await data.json()

    ctx.logger?.debug(res)
    return res.voices
}

// 원본: reference/src/ts/process/tts.ts:461-473
export async function getVOICEVOXVoices(ctx: Pick<TtsContext, 'db' | 'plainFetch'>): Promise<VoicevoxVoiceInfo[]> {
    const speakerData = await ctx.plainFetch(`${ctx.db.voicevoxUrl}/speakers`)
    const speakerList = await speakerData.json()
    const speakersInfo = speakerList.map((speaker: any) => {
      const styles = speaker.styles.map((style: any) => {
        return {name: style.name, id: `${style.id}`}
      })
      return {name: speaker.name, list: JSON.stringify(styles)}
    })
    speakersInfo.unshift({ name: "None", list: null})
    return speakersInfo;
}

// 원본: reference/src/lib/SideBars/CharConfig.svelte:198-223 (getFishSpeechModels). 원본은 브라우저 fetch 를 쓰고, 서버판은 바깥 요청을 HttpClient 로 한다.
// 원본처럼 실패(네트워크, JSON 아님, items 가 배열 아님)는 던지지 않고 빈 목록을 돌려준다(원본 catch 의 fishSpeechModels = []).
export interface FishSpeechModelItem {
    _id: string
    title: string
    description: string
}

export async function getFishSpeechModels(ctx: Pick<TtsContext, 'db' | 'http' | 'logger'>): Promise<FishSpeechModelItem[]> {
    try {
        const res = await ctx.http.globalFetch('https://api.fish.audio/model?self=true', {
            headers: { 'Authorization': `Bearer ${ctx.db.fishSpeechKey}` }
        })
        const data = res.data
        if (!Array.isArray(data?.items)) {
            ctx.logger?.error('Expected an array of items, but received:', data?.items)
            return []
        }
        return data.items.map((item: any) => ({
            _id: item._id || '',
            title: item.title || '',
            description: item.description || '',
        }))
    } catch (error) {
        ctx.logger?.error('Error fetching fish speech models:', error)
        return []
    }
}

// 원본: reference/src/ts/process/tts.ts:475-490
export function getNovelAIVoices(){
    return [
        {
            gender: "UNISEX",
            voices: ['Anananan']
        },
        {
            gender: "FEMALE",
            voices: ['Aini', 'Orea', 'Claea', 'Lim', 'Aurae', 'Naia']
        },
        {
            gender: "MALE",
            voices: ['Aulon', 'Elei', 'Ogma', 'Raid', 'Pega', 'Lam']
        }
    ];
}

// 원본: reference/src/ts/process/tts.ts:492-506
export function FixNAITTS(data:character){
    if (data.naittsConfig === undefined){
        // 원본 주석: CharConfig.svelte 의 $effect.pre 초기화와 같은 기본값. NovelAI 요청 주소에
        // 들어가는 version 이 글자 "undefined" 가 되지 않게 한다.
        data.naittsConfig = {
            customvoice: false,
            voice: 'Anananan',
            version: 'v2',
        }
    }

    return data
}
