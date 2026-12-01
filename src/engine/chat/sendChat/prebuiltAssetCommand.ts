// 이미지 안내 문구. 캐릭터의 prebuiltAssetCommand 가 켜져 있으면 전역 노트 뒤에 붙는다.
// 원본: reference/src/ts/util.ts:1202-1210 (prebuiltAssetCommand). 채팅 보내기의 다른 단계(조립)도 같은 글을 쓴다.
export const prebuiltAssetCommand = `
<Image Tag Instruction>Insert HTML image tags between paragraphs based on context.
Set src as keywords from the list below that matches current character, outfit, situation sentiment and etc.
print as many different images as possible. Use only available keywords.
if there are no matching keywords, try to put clostest matching image src.
try to put at least 1 image per output.
<keywords>{{join::{{chardisplayasset}}::,}}</keywords>
Example: <img src="{{ele::{{chardisplayasset}}::0}}">
<Image Tag Instruction>
`
