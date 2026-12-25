export const AI_FIELDS=['topic','summary','q1','a1','q2','a2','comment'];
const AI_PREFIX=/^(?:\s*[「『【(（]?AI\s*(?:整理\s*[/／]\s*)?建議(?:問答|評語)(?:[（(]非逐字發言[）)])?[」』】)）]?\s*[:：]?\s*)+/i;
export function cleanSuggestion(v){return typeof v==='string'?v.replace(AI_PREFIX,'').trim():'';}
export function hasSuggestionPrefix(v){return typeof v==='string'&&AI_PREFIX.test(v);}
