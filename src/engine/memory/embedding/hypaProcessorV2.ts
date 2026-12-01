// 메타데이터와 함께 글을 임베딩하는 처리기 v2(원본 HypaProcessorV2). 요청 횟수 제한을 거친다.
import type { HypaModel } from '../../../domain/memory'
import { TaskCanceledError, TaskRateLimiter } from '../../../shared/taskRateLimiter'
import { appendLastPath } from '../../../shared/text'
import type { EmbeddingEnvironment } from './types'
import { createVectorCache, type VectorCache } from './vectorCache'

// 원본: reference/src/ts/process/memory/hypamemoryv2.ts:11-16
export interface HypaProcessorV2Options {
  // 원본의 옵션 모양을 맞추려고 받을 뿐 쓰지 않는다(언제나 custom).
  model?: HypaModel;
  customEmbeddingUrl?: string;
  rateLimiter?: TaskRateLimiter;
}

// 원본: reference/src/ts/process/memory/hypamemoryv2.ts:18-22
export interface EmbeddingText<TMetadata> {
  id: string;
  content: string;
  metadata?: TMetadata;
}

// 원본: reference/src/ts/process/memory/hypamemoryv2.ts:24-26
export interface EmbeddingResult<TMetadata> extends EmbeddingText<TMetadata> {
  embedding: EmbeddingVector;
}

// 원본: reference/src/ts/process/memory/hypamemoryv2.ts:28-28
export type EmbeddingVector = number[] | Float32Array;

// 원본: reference/src/ts/process/memory/hypamemoryv2.ts:30-504
export class HypaProcessorV2<TMetadata> {
  private static readonly LOG_PREFIX = "[HypaProcessorV2]";
  public readonly options: Required<Omit<HypaProcessorV2Options, 'model'>> & { model: 'custom' };
  public progressCallback: ((queuedCount: number) => void) | null = null;
  public vectors: Map<string, EmbeddingResult<TMetadata>> = new Map();
  private forage: VectorCache;
  // 원본은 전역 DB·globalFetch·localforage 를 직접 썼다. 바깥에서 받은 것을 여기 둔다.
  public readonly env: EmbeddingEnvironment;

  public constructor(env: EmbeddingEnvironment, options?: HypaProcessorV2Options) {
    this.env = env;
    this.forage = createVectorCache(env.blobStore);
    const db = env.getSettings();

    // AGENTS.md 바꾸는 기능: 임베딩 모델은 custom 만. 설정이나 옵션의 model 이 무엇이든 custom 으로 다룬다.
    this.options = {
      customEmbeddingUrl: db.hypaCustomSettings?.url?.trim() || "",
      rateLimiter: new TaskRateLimiter(() => env.clock.now()),
      ...options,
      model: "custom",
    } as Required<Omit<HypaProcessorV2Options, 'model'>> & { model: 'custom' };
  }

  public async addTexts(ebdTexts: EmbeddingText<TMetadata>[]): Promise<void> {
    await this.getEmbeds(ebdTexts, true);
  }

  public async similaritySearchScored(
    query: string
  ): Promise<[EmbeddingResult<TMetadata>, number][]> {
    const results = await this.similaritySearchScoredBatch([query]);
    return results[0];
  }

  public async similaritySearchScoredBatch(
    queries: string[]
  ): Promise<[EmbeddingResult<TMetadata>, number][][]> {
    if (queries.length === 0) {
      return [];
    }

    // Remove duplicate queries
    const uniqueQueries = [...new Set(queries)];

    // Convert queries to EmbeddingText array
    const ebdTexts: EmbeddingText<TMetadata>[] = uniqueQueries.map(
      (query, index) => ({
        id: `query-${index}`,
        content: query,
      })
    );

    // Get query embeddings (don't save to memory)
    const ebdResults = await this.getEmbeds(ebdTexts, false);

    const scoredResultsMap = new Map<
      string,
      [EmbeddingResult<TMetadata>, number][]
    >();

    // Calculate similarity for each unique query
    for (let i = 0; i < uniqueQueries.length; i++) {
      const ebdResult = ebdResults[i];

      const scoredVectors = Array.from(this.vectors.values())
        .map((vector): [EmbeddingResult<TMetadata>, number] => [
          vector,
          this.similarity(ebdResult.embedding, vector.embedding),
        ])
        .sort((a, b) => b[1] - a[1]);

      scoredResultsMap.set(uniqueQueries[i], scoredVectors);
    }

    return queries.map((query) => scoredResultsMap.get(query)!);
  }

  private async getEmbeds(
    ebdTexts: EmbeddingText<TMetadata>[],
    saveToMemory: boolean = true
  ): Promise<EmbeddingResult<TMetadata>[]> {
    if (ebdTexts.length === 0) {
      return [];
    }

    const resultMap: Map<string, EmbeddingResult<TMetadata>> = new Map();
    const toEmbed: EmbeddingText<TMetadata>[] = [];

    // Load cache
    // 원본은 읽기가 끝나는 대로 toEmbed 에 넣고 vectors 에 담는다. 원본의 저장소(localforage)는 읽기가 요청한 순서대로 끝나서
    // 결과가 늘 글의 순서와 같았다. 이 프로젝트의 BlobStore 인터페이스(src/ports/blobStore.ts)는 읽기·쓰기가 끝나는 순서를 약속하지 않으므로 끝나는 순서가 흔들릴 수 있다.
    // 요청 본문의 글 순서와 vectors 의 순서가 매번 같도록, 읽은 결과를 모아 두었다가 글의 순서대로 처리한다.
    const loaded: ({ hit: EmbeddingResult<TMetadata> } | { miss: true } | undefined)[] = new Array(ebdTexts.length);
    const loadPromises = ebdTexts.map(async (item, index) => {
      const { id, content } = item;

      // Use if already in memory
      if (this.vectors.has(id)) {
        resultMap.set(id, this.vectors.get(id)!);
        return;
      }

      try {
        const cached = await this.forage.getItem<EmbeddingResult<TMetadata>>(
          this.getCacheKey(content)
        );

        loaded[index] = cached ? { hit: cached } : { miss: true };
      } catch (error) {
        loaded[index] = { miss: true };
      }
    });

    await Promise.all(loadPromises);

    for (let index = 0; index < ebdTexts.length; index++) {
      const item = ebdTexts[index];
      const { id, metadata } = item;
      const outcome = loaded[index];
      if (!outcome) {
        continue;
      }
      if ('hit' in outcome) {
        const cached = outcome.hit;

        // Debug log for cache hit
        this.env.logger?.debug(
          HypaProcessorV2.LOG_PREFIX,
          `Cache hit for getting embedding ${index} with model ${this.options.model}`
        );

        // Add metadata
        cached.metadata = metadata;

        // Save to memory
        if (saveToMemory) {
          this.vectors.set(id, cached);
        }

        resultMap.set(id, cached);
      } else {
        toEmbed.push(item);
      }
    }

    if (toEmbed.length === 0) {
      return ebdTexts.map((item) => resultMap.get(item.id)!);
    }

    // Chunking array
    const chunkSize = this.getOptimalChunkSize();

    // Debug log for optimal chunk size
    this.env.logger?.debug(
      HypaProcessorV2.LOG_PREFIX,
      `Optimal chunk size for ${this.options.model}: ${chunkSize}`
    );

    const chunks = this.chunkArray(toEmbed, chunkSize);

    // API model: Parallel processing
    const embeddingTasks = chunks.map((chunk) => {
      const contents = chunk.map((item) => item.content);

      return () => this.getAPIEmbeds(contents);
    });

    // Progress callback
    this.options.rateLimiter.taskQueueChangeCallback = this.progressCallback;

    const batchResult = await this.options.rateLimiter.executeBatch<
      EmbeddingVector[]
    >(embeddingTasks);
    const errors: Error[] = [];

    // 원본은 저장을 동시에 시작하지만 원본 저장소(localforage)는 시작한 순서대로 끝나서 vectors 가 글의 순서로 쌓였다.
    // 이 프로젝트의 BlobStore 인터페이스(src/ports/blobStore.ts)는 읽기·쓰기가 끝나는 순서를 약속하지 않으므로, 차례대로 저장해 원본과 같은 순서를 지킨다.
    for (let i = 0; i < batchResult.results.length; i++) {
      const result = batchResult.results[i];
      if (!result.success) {
        errors.push(result.error as Error);
        continue;
      }
      if (!result.data) {
        errors.push(new Error("No embeddings found in the response."));
        continue;
      }
      const chunk = chunks[i];
      for (let j = 0; j < result.data.length; j++) {
        const embedding = result.data[j];
        const { id, content, metadata } = chunk[j];
        const ebdResult: EmbeddingResult<TMetadata> = { id, content, embedding, metadata };
        await this.forage.setItem(this.getCacheKey(content), { content, embedding });
        if (saveToMemory) {
          this.vectors.set(id, ebdResult);
        }
        resultMap.set(id, ebdResult);
      }
    }

    // Throw major error if there are errors
    if (errors.length > 0) {
      const majorError =
        errors.find((error) => !(error instanceof TaskCanceledError)) ||
        errors[0];

      throw majorError;
    }

    return ebdTexts.map((item) => resultMap.get(item.id)!);
  }

  private similarity(a: EmbeddingVector, b: EmbeddingVector): number {
    let dot = 0;
    let magA = 0;
    let magB = 0;

    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      magA += a[i] * a[i];
      magB += b[i] * b[i];
    }

    return dot / (Math.sqrt(magA) * Math.sqrt(magB));
  }

  private getCacheKey(content: string): string {
    const db = this.env.getSettings();
    const suffix = db.hypaCustomSettings?.model?.trim()
      ? `-${db.hypaCustomSettings.model.trim()}`
      : "";

    return `${content}|${this.options.model}${suffix}`;
  }

  // 원본은 API 모델이면 50, 로컬 모델이면 기기에 맞춰 정했다(navigator, isMobile).
  // 로컬 모델은 서버판에 없으므로 언제나 50 이다.
  private getOptimalChunkSize(): number {
    return 50;
  }

  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];

    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }

    return chunks;
  }

  private async getAPIEmbeds(contents: string[]): Promise<EmbeddingVector[]> {
    const db = this.env.getSettings();

    if (!this.options.customEmbeddingUrl) {
      throw new Error("Custom model requires a Custom Server URL");
    }

    const replaceUrl = this.options.customEmbeddingUrl.endsWith("/embeddings")
      ? this.options.customEmbeddingUrl
      : appendLastPath(this.options.customEmbeddingUrl, "embeddings");

    const fetchArgs = {
      headers: {
        ...(db.hypaCustomSettings?.key?.trim()
          ? { Authorization: "Bearer " + db.hypaCustomSettings.key.trim() }
          : {}),
      },
      body: {
        input: contents,
        ...(db.hypaCustomSettings?.model?.trim()
          ? { model: db.hypaCustomSettings.model.trim() }
          : {}),
      },
    };

    const response = await this.env.http.globalFetch(replaceUrl, fetchArgs);

    if (!response.ok || !response.data.data) {
      throw new Error(JSON.stringify(response.data));
    }

    const embeddings: EmbeddingVector[] = response.data.data.map(
      (item: { embedding: EmbeddingVector }) => {
        if (!item.embedding) {
          throw new Error("No embeddings found in the response.");
        }

        return item.embedding;
      }
    );

    return embeddings;
  }
}
