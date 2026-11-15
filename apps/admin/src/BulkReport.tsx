import { bulkFailure, bulkSummary, BulkResult } from "./api";
export function BulkReport({result,labels}:{result:BulkResult|null;labels:Record<string,string>}){
  if(!result)return null;
  const failed=result.results.filter(item=>!item.success);
  return <div className={"notice "+(result.failed?"error":"success")} role={result.failed?"alert":"status"}>
    <p>{bulkSummary(result)}</p>
    {failed.length>0&&<><p>ქვემოთ ჩამოთვლილი მანქანები არ შეცვლილა. გადაამოწმეთ და ხელახლა მონიშნეთ.</p><ul>{failed.map(item=><li key={item.id}>{labels[item.id]??"არჩეული მანქანა"}: {bulkFailure(item.code)}</li>)}</ul></>}
  </div>;
}
