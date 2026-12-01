import * as fflate from 'fflate'
import { BrowserBuffer } from '../../shared/browserBuffer'

// 원본: reference/src/ts/process/processzip.ts:19-44 (processZip)
// zip 에서 .jpg/.jpeg/.png 로 끝나는 첫 파일을 찾아 data URL 로 돌려준다. 형식 표시는 파일이 무엇이든 image/png 다(원본 Blob 의 type).
export async function processZip(dataArray: Uint8Array): Promise<string> {
    const unzipped = await new Promise<fflate.Unzipped>((resolve, reject) => {
        fflate.unzip(dataArray, (err, data) => {
            if (err) reject(err)
            else resolve(data)
        })
    })

    const imageFile = Object.keys(unzipped).find(fileName => /\.(jpg|jpeg|png)$/i.test(fileName))
    if (imageFile) {
        const imageData = unzipped[imageFile]
        return 'data:image/png;base64,' + BrowserBuffer.from(imageData).toString('base64')
    } else {
        throw new Error('No image found in ZIP file')
    }
}
