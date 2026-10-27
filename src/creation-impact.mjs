export function latestCreationBindings(plan){return new Map(plan.targets.map(t=>[t.id,plan.bindings.filter(b=>b.targetId===t.id&&b.objectId===t.objectId&&b.branchId===t.branchId).at(-1)]));}
export function creationDependencies(plan,target,revisionFor,bindings=latestCreationBindings(plan)){
 const bound=bindings.get(target.id);if(!bound)return target.dependsOn;const revision=revisionFor(bound.revisionId);return target.dependsOn.filter(id=>{const dep=plan.targets.find(t=>t.id===id);return revision.inputs.some(i=>i.objectId===dep?.objectId);});
}
export function creationSuccessors(plan,ids,revisionFor){const selected=new Set(ids),bindings=latestCreationBindings(plan);let changed=true;while(changed){changed=false;for(const t of plan.targets)if(!selected.has(t.id)&&creationDependencies(plan,t,revisionFor,bindings).some(id=>selected.has(id))){selected.add(t.id);changed=true;}}return plan.targets.filter(t=>selected.has(t.id));}
export function creationAffected(plan,revisionFor){
 const bindings=latestCreationBindings(plan),direct=[];for(const t of plan.targets){const b=bindings.get(t.id);if(!b)continue;const r=revisionFor(b.revisionId);if(creationDependencies(plan,t,revisionFor,bindings).some(id=>{const dep=bindings.get(id);return dep&&r.inputs.some(i=>i.objectId===dep.objectId&&i.revisionId!==dep.revisionId);}))direct.push(t.id);}
 return new Set(creationSuccessors(plan,direct,revisionFor).map(t=>t.id));
}

// The display and scheduler share this calculation. Explicit continuation
// expands its declared scope; default continuation resumes missing/affected
// work while retaining explicitly selected manual repair results.
export function creationGeneration(plan,revisionFor,requestedIds){
 const bindings=latestCreationBindings(plan),affected=creationAffected(plan,revisionFor),scope=new Set(requestedIds??plan.targets.filter(t=>t.role!=='basis'&&(!bindings.get(t.id)||affected.has(t.id))).map(t=>t.id));
 if(requestedIds){let changed=true;while(changed){changed=false;for(const t of plan.targets)if(!scope.has(t.id)&&t.dependsOn.some(id=>scope.has(id))){scope.add(t.id);changed=true;}}}
 return {scopeIds:plan.targets.filter(t=>scope.has(t.id)).map(t=>t.id),targetIds:plan.targets.filter(t=>scope.has(t.id)&&!(t.operation?.kind==='repair'&&bindings.get(t.id)?.origin==='human')).map(t=>t.id)};
}
