// Isolated task contract, no external calls or implicit acknowledgement.
export function createTask({id,original,interpretation,responsible,now}) {
  if(typeof id!=='string'||!id.trim()||typeof original!=='string'||!original.trim()||typeof interpretation!=='string'||!interpretation.trim()||!['Onicron','Axicron'].includes(responsible)||!Number.isFinite(Date.parse(now))) throw new Error('Invalid task');
  return {id,original,interpretation,responsible,status:'transmission_en_attente',createdAt:now,updatedAt:now,acknowledgedAt:null,result:null};
}
export function acknowledge(task,{actor,now,evidence}) {
  if(actor!==task.responsible||typeof evidence!=='string'||!evidence.trim()||!Number.isFinite(Date.parse(now))) throw new Error('Invalid acknowledgement');
  if(task.acknowledgedAt) return task;
  return {...task,status:'reception',acknowledgedAt:now,updatedAt:now,acknowledgementEvidence:evidence};
}
export function openCount(tasks) {
  return new Set(tasks.filter(t=>t.status!=='termine').map(t=>t.id)).size;
}
