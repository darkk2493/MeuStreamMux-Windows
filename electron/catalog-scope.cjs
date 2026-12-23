// Serialize catalog filters without silently dropping invalid or multi-ID scopes.
function applyCatalogScope(params,item){
 const groups=[['providerIds','with_watch_providers'],['companyIds','with_companies']];
 for(const [field,key] of groups){
  if(item[field]===undefined)continue;
  const ids=item[field];
  if(!Array.isArray(ids)||!ids.length||ids.length>12||!ids.every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Invalid catalog scope: '+field);
  params.set(key,[...new Set(ids)].join('|'));
 }
 if(item.catalogScoped&&item.provider&&!params.has('with_watch_providers'))throw Error('Missing provider scope');
 if(item.catalogScoped&&item.company&&!params.has('with_companies'))throw Error('Missing company scope');
 if(item.catalogScoped&&params.has('with_watch_providers'))params.set('watch_region','BR');
}
module.exports={applyCatalogScope};
