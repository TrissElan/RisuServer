// 원본: reference/src/lib/Playground/PlaygroundImageTrans.svelte
//
// 원본 핸들러 → 동작: mode·selLang·prompt·fontFamily·fontSize·output 의 bind → setMode, setSelLang, setPrompt, setFontFamily, setFontSize, setOutput.
// Image 단추 → selectFile, Image Translation 단추 → imageTranslate.
// canvas 그리기·수동 영역 자르기·글자 합성·포인터 선택은 현재 브라우저 규약에 없어 이 파일에 두지 않는다(보고의 남은 것).
import type { RequestChatData } from '../../../engine/contracts/llmRequest'
import type { ImageSize, ImageProcessor } from '../../../ports/image'
import { BrowserBuffer } from '../../../shared/browserBuffer'
import { jsonOutputTrimmer } from '../../../shared/text'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import type { PickedFile } from '../../shared/fileTransfer'
import { parseNone, parseNullableNumber, parseText } from '../core/args'

export const PLAYGROUND_IMAGE_TRANS = 'lib/Playground/PlaygroundImageTrans.svelte'
export const PLAYGROUND_IMAGE_TRANS_ACTION = {
    setMode: `${PLAYGROUND_IMAGE_TRANS}#setMode`,
    setSelLang: `${PLAYGROUND_IMAGE_TRANS}#setSelLang`,
    setPrompt: `${PLAYGROUND_IMAGE_TRANS}#setPrompt`,
    setFontFamily: `${PLAYGROUND_IMAGE_TRANS}#setFontFamily`,
    setFontSize: `${PLAYGROUND_IMAGE_TRANS}#setFontSize`,
    setOutput: `${PLAYGROUND_IMAGE_TRANS}#setOutput`,
    selectFile: `${PLAYGROUND_IMAGE_TRANS}#selectFile`,
    imageTranslate: `${PLAYGROUND_IMAGE_TRANS}#imageTranslate`,
} as const

export const PLAYGROUND_IMAGE_TRANS_AUTO_PROMPT = ('extract text chunk from the image, with all the positions and background color, and translate them to {{slot}} in a JSON format.Format of: \n\n [\n  {\n    "bg_hex_color": string\n    "content": string\n    "text_hex_color": string,\n    "x_max": number,\n    "x_min": number,\n    "y_max": number,\n    "y_min": number\n    "translation": string,\n  }\n]\n\n each properties is:\n - x_min, y_min, x_max, y_max: range of 0 (most left/top point of the image) to 1 (most bottom/right point of the image), it is the bounding boxes of the original text chunk.\n - bg_hex_color is the color of the background.\n - text_hex_color is the color of the text.\n - translation is the translated text.\n - content is the original text chunk.').replace(/\n/g, '\\n')
export const PLAYGROUND_IMAGE_TRANS_MANUAL_PROMPT = ('extract text from the image, and translate it to {{slot}} in a JSON format. Format of: \n\n{\n  "content": string,\n  "translation": string\n}\n\n each properties is:\n - content: the original text chunk.\n - translation: the translated text.').replace(/\n/g, '\\n')

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif']

export function playgroundImageTransLocalState(local: LocalStateAccess) {
    return {
        mode: local.store<'auto' | 'manual'>(PLAYGROUND_IMAGE_TRANS, 'mode', () => 'auto'),
        fontSize: local.store<number | null>(PLAYGROUND_IMAGE_TRANS, 'fontSize', () => 0),
        selLang: local.store(PLAYGROUND_IMAGE_TRANS, 'selLang', () => 'en'),
        prompt: local.store(PLAYGROUND_IMAGE_TRANS, 'prompt', () => PLAYGROUND_IMAGE_TRANS_AUTO_PROMPT),
        inputImage: local.store<PickedFile | null>(PLAYGROUND_IMAGE_TRANS, 'inputImage', () => null),
        imageSize: local.store<ImageSize | null>(PLAYGROUND_IMAGE_TRANS, 'imageSize', () => null),
        output: local.store(PLAYGROUND_IMAGE_TRANS, 'output', () => ''),
        loading: local.store(PLAYGROUND_IMAGE_TRANS, 'loading', () => false),
        fontFamily: local.store(PLAYGROUND_IMAGE_TRANS, 'fontFamily', () => 'Arial'),
    }
}

type ImageTransState = ReturnType<typeof playgroundImageTransLocalState>

export interface PlaygroundImageTransActionDeps {
    pickFiles(session: Session, accept: string[]): Promise<PickedFile[]>
    requestChatData: RequestChatData
    image: Pick<ImageProcessor, 'getSize' | 'reencodeImage'>
}

function parseMode(raw: unknown): 'auto' | 'manual' {
    if (raw !== 'auto' && raw !== 'manual') {
        throw new ActionInputError('그림 번역 모드가 틀렸다')
    }
    return raw
}

async function selectImage(session: Session, state: ImageTransState, deps: PlaygroundImageTransActionDeps): Promise<boolean> {
    const file = (await deps.pickFiles(session, IMAGE_EXTENSIONS))[0]
    if (!file) {
        state.loading.set(false)
        return false
    }
    const size = await deps.image.getSize(file.data)
    state.inputImage.set(file)
    state.imageSize.set(size)
    state.output.set('')
    return true
}

const AUTO_SCHEMA = {
    '$schema': 'https://json-schema.org/draft/2020-12/schema',
    'additionalProperties': false,
    'type': 'ARRAY',
    'items': {
        'type': 'object',
        'additionalProperties': false,
        'properties': {
            'y_min': { 'type': 'number' },
            'x_min': { 'type': 'number' },
            'y_max': { 'type': 'number' },
            'x_max': { 'type': 'number' },
            'bg_hex_color': { 'type': 'string' },
            'text_hex_color': { 'type': 'string' },
            'content': { 'type': 'string' },
            'translation': { 'type': 'string' },
        },
        'required': ['y_min', 'x_min', 'y_max', 'x_max', 'content', 'translation', 'bg_hex_color', 'text_hex_color'],
    },
}

export function registerPlaygroundImageTransActions(registry: ActionRegistry, deps: PlaygroundImageTransActionDeps): void {
    registry.register<null, 'auto' | 'manual'>({
        name: PLAYGROUND_IMAGE_TRANS_ACTION.setMode,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseMode,
        run({ session, input }) {
            const state = playgroundImageTransLocalState(session.local)
            state.mode.set(input)
            state.prompt.set(input === 'auto' ? PLAYGROUND_IMAGE_TRANS_AUTO_PROMPT : PLAYGROUND_IMAGE_TRANS_MANUAL_PROMPT)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_IMAGE_TRANS_ACTION.setSelLang,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundImageTransLocalState(session.local).selLang.set(input)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_IMAGE_TRANS_ACTION.setPrompt,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundImageTransLocalState(session.local).prompt.set(input)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_IMAGE_TRANS_ACTION.setFontFamily,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundImageTransLocalState(session.local).fontFamily.set(input)
        },
    })

    registry.register<null, number | null>({
        name: PLAYGROUND_IMAGE_TRANS_ACTION.setFontSize,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: (raw) => parseNullableNumber(raw, 'fontSize'),
        run({ session, input }) {
            playgroundImageTransLocalState(session.local).fontSize.set(input)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_IMAGE_TRANS_ACTION.setOutput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundImageTransLocalState(session.local).output.set(input)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_IMAGE_TRANS_ACTION.selectFile,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            await selectImage(session, playgroundImageTransLocalState(session.local), deps)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_IMAGE_TRANS_ACTION.imageTranslate,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundImageTransLocalState(session.local)
            if (state.loading.get()) {
                return
            }
            state.loading.set(true)
            try {
                if (state.mode.get() === 'auto') {
                    const hadImage = state.inputImage.get() !== null
                    const selected = await selectImage(session, state, deps)
                    // 취소했고 이전 canvas 도 없으면 빈 canvas 를 만들 브라우저 수단이 없다.
                    if (!selected && !hadImage) {
                        return
                    }
                }
                const input = state.inputImage.get()
                if (!input) {
                    session.dialog.alertError('Please select an image first')
                    return
                }
                if (state.mode.get() === 'manual') {
                    session.dialog.alertError('아직 연결되지 않음: PlaygroundImageTrans.svelte canvas selection crop')
                    return
                }
                const png = await deps.image.reencodeImage(input.data)
                const data = `data:image/png;base64,${BrowserBuffer.from(png).toString('base64')}`
                const d = await deps.requestChatData({
                    formated: [{
                        role: 'user',
                        content: state.prompt.get().replace('{{slot}}', state.selLang.get()),
                        multimodals: [{ type: 'image', base64: data }],
                    }],
                    bias: {},
                    schema: JSON.stringify(AUTO_SCHEMA),
                }, 'translate')
                if (d.type === 'streaming' || d.type === 'multiline') {
                    session.dialog.alertError('This model is not supported in the playground')
                    return
                }
                if (d.type !== 'success') {
                    session.dialog.alertError(d.result)
                }
                state.output.set(JSON.stringify(JSON.parse(jsonOutputTrimmer(d.result)), null, 2))
            } catch (error) {
                session.dialog.alertError(JSON.stringify(error))
            } finally {
                state.loading.set(false)
            }
        },
    })
}
