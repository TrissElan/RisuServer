import type { PromptItem } from '../../domain/prompt'
import type { AccurateTokenCounter } from '../contracts/tokenizer'

// 원본: reference/src/ts/process/prompt.ts:68-91 (tokenizeAccurate 는 인자로 받는다)
export async function tokenizePreset(tokenizeAccurate:AccurateTokenCounter, prompts:PromptItem[], consti:boolean = false){
    let total = 0
    for(const prompt of prompts){
        switch(prompt.type){
            case 'plain':
            case 'jailbreak':{
                total += await tokenizeAccurate(prompt.text, consti)
                break
            }
            case 'persona':
            case 'description':
            case 'lorebook':
            case 'postEverything':
            case 'authornote':
            case 'memory':{
                if(prompt.innerFormat){
                    total += await tokenizeAccurate(prompt.innerFormat, consti)
                }
                break
            }
        }
    }
    return total
}
