import test from 'node:test';
import assert from 'node:assert/strict';
import {realizeCreationText} from '../src/creation-text.mjs';
const span=(start,length,quote)=>({objectId:'doc',revisionId:'revision',start,length,quote});
const context={materials:[{status:'included',source:{documentId:'doc',revisionId:'revision',documentName:'第二集',contentHash:'h'},representation:{type:'full'},text:'甲😀知道了秘密。\n甲不知道秘密。\n尾声保持。'}]};
const finding={source:span(9,8,'甲不知道秘密。\n'),kind:'人物知情',description:'重复使用了已过时的知情状态',blocking:true,evidence:[span(0,9,'甲😀知道了秘密。\n')]};
const operation=kind=>({schema:'creation-text/v1',kind,sourceId:'script',...(kind==='repair'?{checkId:'check'}:{})});
const environment={source:()=>({objectId:'doc',revisionId:'revision'}),result:()=>({schema:'creation-check/v1',findings:[finding]})};
test('local repair applies exact Unicode patch while preserving every unselected code point',()=>{
 const raw={schema:'text/v1',text:JSON.stringify({schema:'creation-repair/v1',patches:[{...finding.source,replacement:'甲已知道秘密，选择暂时保密。\n'}]})};
 const r=realizeCreationText(operation('repair'),raw,context,environment);assert.equal(r.output.text,'甲😀知道了秘密。\n甲已知道秘密，选择暂时保密。\n尾声保持。');assert.equal(r.result.patches[0].start,9);
 assert.throws(()=>realizeCreationText(operation('repair'),{schema:'text/v1',text:JSON.stringify({schema:'creation-repair/v1',patches:[{...finding.source,start:0,replacement:'越界'}]})},context,environment),/CREATION_PATCH_SCOPE/);
});
test('checks and continuity facts retain exact evidence; invented or omitted-body quotes reject',()=>{
 const result=realizeCreationText(operation('check'),{schema:'text/v1',text:JSON.stringify({schema:'creation-check/v1',findings:[finding]})},context,environment);assert.match(result.output.text,/人物知情/);assert.match(result.output.text,/甲不知道秘密/);
 assert.throws(()=>realizeCreationText(operation('check'),{schema:'text/v1',text:JSON.stringify({schema:'creation-check/v1',findings:[{...finding,source:{...finding.source,quote:'伪造引文'}}]})},context,environment),/CREATION_SPAN_MISMATCH/);
 const facts={schema:'creation-continuity/v1',facts:[{category:'knowledge',subjectKey:'character-1',subject:'甲',statement:'已经知道秘密',certainty:'stated',evidence:[finding.evidence[0]]},{category:'clue',subjectKey:'letter-1',subject:'来信',statement:'迟到原因未定',certainty:'unresolved',evidence:[finding.evidence[0]]}]};const f=realizeCreationText(operation('continuity'),{schema:'text/v1',text:JSON.stringify(facts)},context,environment);assert.match(f.output.text,/未定/);assert.equal(f.result.facts[0].subjectKey,'character-1');
 const excerpt={materials:[{...context.materials[0],representation:{type:'excerpt',start:9,length:8},text:'甲不知道秘密。\n'}]};assert.throws(()=>realizeCreationText(operation('check'),{schema:'text/v1',text:JSON.stringify({schema:'creation-check/v1',findings:[finding]})},excerpt,environment),/CREATION_SPAN_MISMATCH/);
});
