// Synthetic browser adapter for the ORIGINAL SourceInventory and ImportRules UI.
// No network, credentials, customer data, persistence, or background scheduler.
export function createDemoModel() {
  let sequence=30;
  const inventory=[['Toyota','Camry',2022,16800],['Toyota','RAV4',2021,20900],['Toyota','Corolla',2020,12500],['Honda','Accord',2022,18200],['Honda','CR-V',2021,19800],['Ford','Mustang',2019,22900],['Mazda','CX-5',2023,23800],['BMW','330i',2020,25700],['Mercedes-Benz','C 300',2021,27800],['Hyundai','Tucson',2022,18700],['Kia','Sportage',2023,21300],['Lexus','RX 350',2020,29800]].map(([make,model,year,price],i)=>({
    id:`demo-source-${i+1}`,source:'manheim',externalListingId:`SYNTHETIC-${String(i+1).padStart(4,'0')}`,
    title:`${year} ${make} ${model}`,make,model,year,price:String(price),currency:'USD',mileageKm:32000+i*4700,
    fuelType:'Petrol',transmission:'Automatic',location:'Demo inventory',description:'Invented vehicle record for the public browser preview.',
    imageUrl:null,imageUrls:[],driveType:i%2?'AWD':'FWD',videoUrl:null,priceType:'BUY_NOW',
    specifications:{vin:null,features:[]},pricing:null,sourceState:'ACTIVE',revision:1,observedAt:'2026-01-15T12:00:00Z',
    publicListingId:i===0?'demo-public-1':null,publicationStatus:i===0?'PUBLISHED':null,excluded:i===11,managementRevision:1
  }));
  const blankConditions=()=>({priceMin:null,priceMax:null,currency:'',mileageMin:null,mileageMax:null,fuel:'',transmission:'',location:'',vins:[],excludedVins:[],sourceIds:[],excludedSourceIds:[]});
  let rules=[{id:'demo-rule-1',revision:1,name:'Toyota 2020+ · disabled example',enabled:false,filterGroups:[{makes:['Toyota'],models:[],yearMin:2020,yearMax:null}],action:'PUBLISH',conditions:blankConditions(),lastEvaluatedAt:null,publishedCount:0,affectedCount:0,lastAffected:0,lastError:null}];
  const clone=v=>structuredClone(v);
  const lower=v=>String(v??'').toLocaleLowerCase();
  const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code});};
  const get=id=>inventory.find(v=>v.id===id)??fail(404,'NOT_FOUND');
  const groupMatch=(v,groups=[])=>!groups.length||groups.some(g=>(!g.makes?.length||g.makes.some(m=>lower(m)===lower(v.make)))&&(!g.models?.length||g.models.some(m=>lower(m)===lower(v.model)))&&(g.yearMin==null||v.year>=g.yearMin)&&(g.yearMax==null||v.year<=g.yearMax));
  function matches(v,r) {
    const c={...blankConditions(),...r.conditions};const vin=v.specifications?.vin;
    return groupMatch(v,r.filterGroups)&&(c.priceMin==null||Number(v.price)>=c.priceMin)&&(c.priceMax==null||Number(v.price)<=c.priceMax)&&(!c.currency||v.currency===c.currency)&&(c.mileageMin==null||v.mileageKm>=c.mileageMin)&&(c.mileageMax==null||v.mileageKm<=c.mileageMax)&&(!c.fuel||lower(v.fuelType)===lower(c.fuel))&&(!c.transmission||lower(v.transmission)===lower(c.transmission))&&(!c.location||lower(v.location)===lower(c.location))&&(!c.sourceIds.length||c.sourceIds.includes(v.id))&&!c.excludedSourceIds.includes(v.id)&&(!c.vins.length||c.vins.includes(vin))&&!c.excludedVins.includes(vin);
  }
  const blockers=v=>rules.filter(r=>r.enabled&&['EXCLUDE','HIDE'].includes(r.action)&&matches(v,r));
  const eligible=(v,action)=>action==='PUBLISH'?!v.excluded&&v.sourceState==='ACTIVE'&&!v.publicListingId&&!blockers(v).length:action==='HIDE'?v.publicationStatus==='PUBLISHED':action==='EXCLUDE'?!v.excluded:true;
  function publish(v,revision) {
    if(v.revision!==revision)fail(409,'REVISION_CONFLICT');
    if(v.excluded)fail(409,'SOURCE_EXCLUDED');
    if(v.sourceState!=='ACTIVE')fail(409,'INVALID_TRANSITION');
    // A linked hidden/deleted listing is never automatically resurrected.
    if(!v.publicListingId){v.publicListingId=`demo-public-${++sequence}`;v.publicationStatus='PUBLISHED';v.managementRevision++;}
    return {...v,id:v.publicListingId,status:v.publicationStatus};
  }
  function preview(input) {const matched=inventory.filter(v=>matches(v,input)),ready=matched.filter(v=>eligible(v,input.action));return {matched:matched.length,totalEligible:ready.length,sample:clone(ready.slice(0,8)),blocked:matched.filter(v=>blockers(v).length||v.excluded).length,indexing:0};}
  function run(rule) {
    let count=0;
    for(const v of inventory.filter(v=>matches(v,rule)&&eligible(v,rule.action))) {
      if(rule.action==='PUBLISH')publish(v,v.revision);
      if(rule.action==='HIDE'){v.publicationStatus='HIDDEN';v.managementRevision++;}
      if(rule.action==='EXCLUDE'){v.excluded=true;v.managementRevision++;}
      count++;
    }
    rule.lastEvaluatedAt=new Date().toISOString();rule.lastAffected=count;rule.affectedCount+=count;if(rule.action==='PUBLISH')rule.publishedCount+=count;
    return rule;
  }
  function request(path,method='GET',body={}) {
    path=path.split('?')[0];
    if(path==='/api/v1/auth/csrf')return {headerName:'X-DEMO-CSRF',token:'public-synthetic-preview'};
    if(path==='/api/v1/admin/source-listings/filter-options')return {makes:[...new Set(inventory.map(v=>v.make))].sort().map(name=>({name,models:inventory.filter(v=>v.make===name).map(v=>v.model)})),truncated:false};
    if(path==='/api/v1/admin/source-listings/search') {
      const found=inventory.filter(v=>(body.excluded===''||body.excluded==null||String(v.excluded)===body.excluded)&&groupMatch(v,body.filterGroups)&&(!body.q||lower(`${v.title} ${v.externalListingId}`).includes(lower(body.q))));
      const page=body.page??0,size=body.size??100;return {items:clone(found.slice(page*size,(page+1)*size)),total:found.length,page,size};
    }
    if(path==='/api/v1/admin/source-listings/bulk') {
      const results=body.items.map(item=>{try{const v=get(item.id);if(v.revision!==item.revision||v.managementRevision!==item.managementRevision)fail(409,'REVISION_CONFLICT');if(body.action==='PUBLISH')publish(v,item.revision);else if(['EXCLUDE','RESTORE'].includes(body.action)){v.excluded=body.action==='EXCLUDE';v.managementRevision++;}else fail(400,'INVALID_ACTION');return {id:item.id,success:true,code:null,publicListingId:v.publicListingId};}catch(e){return {id:item.id,success:false,code:e.code??'INVALID_ACTION'};}});
      return {results,succeeded:results.filter(r=>r.success).length,failed:results.filter(r=>!r.success).length};
    }
    const source=path.match(/^\/api\/v1\/admin\/source-listings\/([^/]+)(?:\/(publish|automation))?$/);
    if(source){const v=get(decodeURIComponent(source[1]));if(source[2]==='publish')return clone(publish(v,body.revision));if(source[2]==='automation')return {matchingRules:rules.filter(r=>r.enabled&&matches(v,r)).map(({id,name,action})=>({id,name,action})),manuallyExcluded:v.excluded,hiddenOrDeleted:['HIDDEN','DELETED'].includes(v.publicationStatus),lastAction:null,lastRule:null};return clone(v);}
    const base='/api/v1/admin/import-rules';
    if(path===base+'/preview')return preview(body);
    if(path===base&&method==='GET')return {items:clone(rules)};
    if(path===base&&method==='POST'){const r={...clone(body),id:`demo-rule-${++sequence}`,revision:1,lastEvaluatedAt:null,publishedCount:0,affectedCount:0,lastAffected:0,lastError:null};rules.push(r);if(r.enabled)run(r);return clone(r);}
    const route=path.match(/^\/api\/v1\/admin\/import-rules\/([^/]+)(\/run)?$/);
    if(route){const r=rules.find(r=>r.id===route[1])??fail(404,'NOT_FOUND');if(body.revision!==r.revision)fail(409,'REVISION_CONFLICT');if(method==='DELETE'){rules=rules.filter(v=>v!==r);return undefined;}if(route[2]){if(!r.enabled)fail(409,'INVALID_TRANSITION');return clone(run(r));}Object.assign(r,clone(body),{revision:r.revision+1});if(r.enabled)run(r);return clone(r);}
    fail(404,'DEMO_ENDPOINT_NOT_IMPLEMENTED');
  }
  return {request,snapshot:()=>({inventory:clone(inventory),rules:clone(rules)})};
}

export function installDemoApi(model,scope=window) {
  // Deny every fetch not implemented here: there is no fallback to a live API.
  scope.fetch=async(input,init={})=>{
    if(init.signal?.aborted)throw new DOMException('Aborted','AbortError');
    const path=new URL(typeof input==='string'?input:input.url,scope.location.href).pathname;
    try{const result=model.request(path,init.method??'GET',init.body?JSON.parse(String(init.body)):{});return new Response(result===undefined?null:JSON.stringify(result),{status:result===undefined?204:200,headers:{'Content-Type':'application/json'}});}
    catch(error){return new Response(JSON.stringify({code:error.code??'DEMO_ERROR'}),{status:error.status??400,headers:{'Content-Type':'application/json'}});}
  };
}
