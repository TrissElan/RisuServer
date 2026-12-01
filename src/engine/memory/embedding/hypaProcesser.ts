// 임베딩을 받아 벡터를 쌓고 유사도로 찾는 처리기(원본 HypaProcesser).
import type { HypaModel } from '../../../domain/memory'
import type { memoryVector, VectorArray } from '../../contracts/embedding'
import { appendLastPath } from '../../../shared/text'
import { similarity } from './similarity'
import type { EmbeddingEnvironment } from './types'
import { createVectorCache, type VectorCache } from './vectorCache'

// 원본: reference/src/ts/process/memory/hypamemory.ts:38-230
export class HypaProcesser{
    vectors:memoryVector[]
    forage:VectorCache
    // AGENTS.md 바꾸는 기능: 임베딩 모델은 custom 만. 설정의 hypaModel 이 무엇이든 custom 으로 다룬다.
    readonly model:'custom' = 'custom'
    customEmbeddingUrl:string
    // 원본은 전역 DB·globalFetch·localforage 를 직접 썼다. 바깥에서 받은 것을 여기 둔다.
    readonly env:EmbeddingEnvironment

    // model 인자는 원본의 호출 모양을 맞추려고 받을 뿐 쓰지 않는다(언제나 custom).
    constructor(env:EmbeddingEnvironment, _model:HypaModel|'auto' = 'auto', customEmbeddingUrl?:string){
        this.env = env
        this.forage = createVectorCache(env.blobStore)
        this.vectors = []
        const db = env.getSettings()
        this.customEmbeddingUrl = customEmbeddingUrl?.trim() || db.hypaCustomSettings?.url?.trim() || ""
    }

    async embedDocuments(texts: string[]): Promise<VectorArray[]> {
        const subPrompts = chunkArray(texts,50);

        const embeddings: VectorArray[] = [];

        for (let i = 0; i < subPrompts.length; i += 1) {
          const input = subPrompts[i];

          const data = await this.getEmbeds(input)

          embeddings.push(...data);
        }

        return embeddings;
    }


    async getEmbeds(input:string[]|string):Promise<VectorArray[]> {
        if(!this.customEmbeddingUrl){
            throw new Error('Custom model requires a Custom Server URL')
        }
        const {customEmbeddingUrl} = this
        const db = this.env.getSettings()
        const replaceUrl = db.useFullUrl
            ? customEmbeddingUrl
            : (customEmbeddingUrl.endsWith('/embeddings') ? customEmbeddingUrl : appendLastPath(customEmbeddingUrl, 'embeddings'))
        const fetchArgs = {
            headers: {
                ...(db.hypaCustomSettings?.key?.trim() ? {"Authorization": "Bearer " + db.hypaCustomSettings.key.trim()} : {})
            },
            body: {
                "input": input,
                ...(db.hypaCustomSettings?.model?.trim() ? {"model": db.hypaCustomSettings.model.trim()} : {})
            }
        };

        const gf = await this.env.http.globalFetch(replaceUrl.toString(), fetchArgs)
        const data = gf.data


        if(!gf.ok){
            throw JSON.stringify(gf.data)
        }

        const result:number[][] = []
        for(let i=0;i<data.data.length;i++){
            result.push(data.data[i].embedding)
        }

        return result
    }

    async testText(text:string){
        const forageResult:number[]|null = await this.forage.getItem(text)
        if(forageResult){
            return forageResult
        }
        const vec = (await this.embedDocuments([text]))[0]
        await this.forage.setItem(text, vec)
        return vec
    }

    async addText(texts:string[]) {
        const db = this.env.getSettings()
        const suffix = db.hypaCustomSettings?.model?.trim() ? `-${db.hypaCustomSettings.model.trim()}` : ""

        for(let i=0;i<texts.length;i++){
            const itm:memoryVector|null = await this.forage.getItem(texts[i] + '|' + this.model + suffix)
            if(itm){
                itm.alreadySaved = true
                this.vectors.push(itm)
            }
        }

        texts = texts.filter((v) => {
            for(let i=0;i<this.vectors.length;i++){
                if(this.vectors[i].content === v){
                    return false
                }
            }
            return true
        })

        if(texts.length === 0){
            return
        }
        const vectors = await this.embedDocuments(texts)

        const memoryVectors:memoryVector[] = vectors.map((embedding, idx) => ({
            content: texts[idx],
            embedding
        }));

        for(let i=0;i<memoryVectors.length;i++){
            const vec = memoryVectors[i]
            if(!vec.alreadySaved){
                await this.forage.setItem(texts[i] + '|' + this.model + suffix, vec)
            }
        }

        this.vectors = memoryVectors.concat(this.vectors)
    }

    async similaritySearch(query: string) {
        const results = await this.similaritySearchVectorWithScore((await this.getEmbeds(query))[0],);
        return results.map((result) => result[0]);
    }

    async similaritySearchScored(query: string) {
        return await this.similaritySearchVectorWithScore((await this.getEmbeds(query))[0],);
    }

    private similaritySearchVectorWithScore(
        query: VectorArray,
      ): [string, number][] {
          const memoryVectors = this.vectors
          const sim = similarity
          const searches = memoryVectors
                .map((vector, index) => ({
                    similarity: sim(query, vector.embedding),
                    index,
                }))
                // 원본의 비교 함수 그대로(같거나 작으면 0). 정렬 결과가 원본과 같아야 한다.
                .sort((a, b) => (a.similarity > b.similarity ? -1 : 0))

          const result: [string, number][] = searches.map((search) => [
              memoryVectors[search.index].content,
              search.similarity,
          ]);

          return result;
    }

    similarityCheck(query1:number[],query2: number[]) {
        return similarity(query1, query2)
    }
}

// 원본: reference/src/ts/process/memory/hypamemory.ts:270-276
const chunkArray = <T>(arr: T[], chunkSize: number) =>
    arr.reduce((chunks, elem, index) => {
        const chunkIndex = Math.floor(index / chunkSize);
        const chunk = chunks[chunkIndex] || [];
        chunks[chunkIndex] = chunk.concat([elem]);
        return chunks;
}, [] as T[][]);
