// 본문 렌더 교차 확인에서 이 프로젝트 쪽이 쓰는 모듈 모으기. 원본 reference/src/ts/process/modules.ts 의 규칙을 DB 복사본에서 구한다.
// 원본은 선택된 캐릭터(characters[0])와 그 채팅을 읽는다. 캐릭터가 없는 사례(db.characters 가 비어 있음)에서도 던지지 않고 enabledModules, moduleIntergration 만으로 구한다.

// 원본: reference/src/ts/util.ts:110-124
export function bindedPersona(db: any): any {
  try {
    const character = db.characters[0]
    const chat = character.chats[character.chatPage]
    if (!chat.bindedPersona) return null
    return db.personas.find((v: any) => v.id === chat.bindedPersona)
  } catch {
    return null
  }
}

// 원본: reference/src/ts/process/modules.ts:379-398 (getModuleByIds, deduplicateModuleById)
function getModuleByIds(db: any, ids: string[]): any[] {
  const idSet = new Set(ids)
  const modules = (db.modules ?? []).filter((m: any) => idSet.has(m.id) || (m.namespace && idSet.has(m.namespace)))
  const seen: string[] = []
  const out: any[] = []
  for (const m of modules) {
    if (seen.includes(m.id)) continue
    seen.push(m.id)
    out.push(m)
  }
  return out
}

// 원본: reference/src/ts/process/modules.ts:403-432 (getModules). 원본의 같은 id 목록이면 이전 결과를 돌려주는 캐시는 두지 않는다(결과가 같다).
export function projectGetModules(db: any): any[] {
  const character = db.characters?.[0]
  const currentChat = character?.chats?.[character.chatPage]
  const persona = bindedPersona(db)
  let ids: string[] = db.enabledModules ?? []
  if (currentChat) ids = ids.concat(currentChat.modules ?? [])
  if (character && character.modules) ids = ids.concat(character.modules)
  if (persona && persona.embeddedModule) ids = ids.concat([persona.embeddedModule?.id])
  if (db.moduleIntergration) ids = ids.concat(db.moduleIntergration.split(',').map((s: string) => s.trim()))
  return getModuleByIds(db, ids)
}

// 원본: reference/src/ts/process/modules.ts:435-447 (getModuleLorebooks)
export function projectGetModuleLorebooks(db: any): any[] {
  let lorebooks: any[] = []
  for (const m of projectGetModules(db)) {
    if (!m) continue
    if (m.lorebook) lorebooks = lorebooks.concat(m.lorebook)
  }
  return lorebooks
}

// 원본: reference/src/ts/process/modules.ts:449-461 (getModuleAssets)
export function projectGetModuleAssets(db: any): [string, string, string][] {
  let assets: [string, string, string][] = []
  for (const m of projectGetModules(db)) {
    if (!m) continue
    if (m.assets) assets = assets.concat(m.assets)
  }
  return assets
}

// 원본: reference/src/ts/process/modules.ts:464-479 (getModuleTriggers). 각 트리거의 lowLevelAccess 를 모듈의 값으로 덮어쓴다(원본처럼 트리거 객체를 제자리에서 고친다).
export function projectGetModuleTriggers(db: any): any[] {
  let triggers: any[] = []
  for (const m of projectGetModules(db)) {
    if (!m) continue
    if (m.trigger) {
      triggers = triggers.concat(
        m.trigger.map((t: any) => {
          t.lowLevelAccess = m.lowLevelAccess
          return t
        }),
      )
    }
  }
  return triggers
}

// 원본: reference/src/ts/process/modules.ts:481-494 (getModuleRegexScripts)
export function projectGetModuleRegexScripts(db: any): any[] {
  let scripts: any[] = []
  for (const m of projectGetModules(db)) {
    if (!m) continue
    if (m.regex) scripts = scripts.concat(m.regex)
  }
  return scripts
}
