// 원본이 브라우저 canvas·Image 로 하던 그림 처리.
// 그릴 수 없는 입력이면 reject 한다. 원본은 자리마다 다르다(아래 메서드별). 원본이 끝나지 않는 자리도 서버판은 오류로 끝낸다. AGENTS.md "고치는 원본 결함": 그릴 수 없는 그림(깨진 파일 등)을 받으면 원본은 여러 자리에서 영원히 끝나지 않는다. 그림이 읽히기만 기다리고 실패를 받지 않기 때문이다. 서버판은 오류로 끝내고 알리도록 고친다.
// reencodeImage·reencodeJpeg 는 src/formats/card/common/interfaces.ts 의 CardImageProcessor 에 그대로 넘길 수 있다.
// CardImageProcessor.compressImage 는 이 포트에 없다.
// 원본 compressImage(reference/src/ts/media/compressImage/compressImage.ts:5-16)는
// `db.imageCompression` 이 거짓이면 입력 그대로, 켜져 있으면 src/shared/imageType.ts 의 getImageType 이
// 'Unknown'·'WEBP'·'AVIF' 가 아닐 때만 lossyCompress 를 부르고 아니면 입력 그대로 돌려준다.
// 이 설정 판단은 부르는 쪽이 하고, 포트는 lossyCompress(실제 변환)만 한다.

export interface ImageSize {
    width: number
    height: number
}

export interface RgbColor {
    r: number
    g: number
    b: number
}

// 인레이 그림. png 가 null 이면 원본 canvas.toBlob 이 null 을 주던 경우(가로나 세로가 0).
export interface InlayImage {
    png: Uint8Array | null
    width: number
    height: number
}

// quality 는 0~100 정수(원본 toBlob 의 0.7 은 70).
export interface JpegEncodeOptions {
    quality: number
    width?: number
    height?: number
}

export interface ImageProcessor {
    // 원본 new Image() 의 width/height(EXIF 방향 적용 뒤).
    // 원본: reference/src/ts/process/files/inlays.ts:92-93, reference/src/lib/Playground/PlaygroundImageTrans.svelte:39-41
    // 그릴 수 없는 입력일 때 원본: inlays.ts:89-110(writeInlayImage, onload 만 기다림 → 끝나지 않음), lib/Playground/PlaygroundImageTrans.svelte:40-41(img.decode() → reject).
    getSize(data: Uint8Array): Promise<ImageSize>
    // PNG 이면 받은 배열 그대로, 아니면 같은 크기 PNG.
    // 원본: reference/src/ts/process/files/inlays.ts:264-281
    // 그릴 수 없는 입력일 때 원본: inlays.ts:270-271 decode() → reject.
    reencodeImage(img: Uint8Array): Promise<Uint8Array>
    // 같은 크기 JPEG, 품질 92, 투명은 검은 바탕.
    // 원본: reference/src/ts/process/processzip.ts:68-87 (원본은 2d 컨텍스트가 없을 때만 아무것도 쓰지 않았다. 서버에서는 그 경우가 없어 null 을 돌려주지 않는다.)
    // 그릴 수 없는 입력일 때 원본: processzip.ts:77-78 decode() → reject.
    reencodeJpeg(img: Uint8Array): Promise<Uint8Array>
    // 원본: reference/src/ts/media/compressImage/lossyCompression.ts:1-42
    // 그릴 수 없는 입력일 때 원본: lossyCompression.ts:4-41 onload 만, onerror 없음 → 끝나지 않음.
    lossyCompress(data: Uint8Array): Promise<Uint8Array>
    // 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:813-826 (48x48, 품질 0.7), reference/src/lib/ChatScreens/Chat.svelte:696-712 (같은 크기, 0.6), 734-749·786-801 (같은 크기, 0.9)
    // 그릴 수 없는 입력일 때 원본: BotSettings.svelte:820-821 decode() → reject. Chat.svelte:696-712 onload 만 → 끝나지 않음. Chat.svelte:734-749·786-801 onerror 에서 resolve(false) → 그림 없이 계속.
    encodeJpeg(data: Uint8Array, opts: JpegEncodeOptions): Promise<Uint8Array>
    // 원본: reference/src/ts/process/files/inlays.ts:84-121 (writeInlayImage)
    // 쓰는 자리: inlays.ts:41-49, 129-160, process/inlayScreen.ts:26-28, process/request/google.ts:735-740,
    // process/scriptings.ts:427-431·450-455·477-482, process/triggers.ts:1551-1553·1889-1891
    // 그릴 수 없는 입력일 때 원본: writeInlayImage(inlays.ts:83-125)를 바로 부르는 자리(postInlayAsset 41-49, inlayScreen.ts:26-28, request/google.ts:735-740, scriptings·triggers)는 끝나지 않음.
    // createInlayFromData(inlays.ts:127-146) → writeInlayImageFromSrc(148-159)는 onerror 로 reject('Failed to decode inlay image data').
    // 서버판 어댑터(src/adapters/image/sharpImageProcessor.ts)는 SVG 를 거절한다. 원본 reference/src/ts/process/request/google.ts:734-741 은 AI 가 준 그림을 mimeType 그대로 data URL 로 Image 에 넣으므로 image/svg+xml 이면 브라우저가 그렸을 수 있다(확인하지 못한 추정). 이번에는 고치지 않았다.
    toInlayImage(data: Uint8Array): Promise<InlayImage>
    // 원본: reference/src/ts/process/stableDiff.ts:272-304 (size 1472)
    // 그릴 수 없는 입력일 때 원본: stableDiff.ts:276-279 onload 만 → 끝나지 않음(둘러싼 try/catch 가 잡지 못함).
    fitSquareOnBlack(data: Uint8Array, size: number): Promise<Uint8Array>
    // 원본: reference/src/ts/characters.ts:741-789 (size 256, 그룹 대표 그림)
    // 그릴 수 없는 입력일 때 원본: characters.ts:750-761 onload 만 → 끝나지 않음.
    gridPng(images: Uint8Array[], size: number): Promise<Uint8Array>
    // 원본: reference/src/ts/persona.ts:62-71 (256x256, rgb(100,116,139))
    // 입력 그림 없음.
    solidColorPng(width: number, height: number, color: RgbColor): Promise<Uint8Array>
    // 지정 품질(1~100)로 WebP 변환(서버 내장 삽화 저장용).
    encodeWebp?(data: Uint8Array, quality: number): Promise<Uint8Array>
    // 지정 크기에 맞춰 중앙 크롭(cover) 후 PNG 변환(NovelAI V5 참고 사진 준비용).
    prepareReferencePng?(data: Uint8Array, width: number, height: number): Promise<Uint8Array>
}
